import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

const DEPENDABOT_PATH = ".github/dependabot.yml";
const CADDY_DOCKERFILE_PATH = "docker/Caddy.Dockerfile";
const CADDYFILE_PATH = "docker/Caddyfile";
const ADDITIONAL_SITES_COMPOSE_PATH =
  "docker/additional-sites.compose.yaml.example";
const DEVELOPMENT_SECURITY_SITE_PATH =
  "docker/additional-sites/desarrolloseguro.caddy.example";
const DOCKERFILE_PATH = "Dockerfile";
const COMPOSE_PATH = "compose.production.yaml";
const NGINX_SPA_PATH = "docker/nginx-spa.conf";
const WEB_INDEX_PATH = "apps/web/index.html";
const WEB_PRERENDER_PATH = "apps/web/scripts/prerender-public-routes.mjs";
const WORKFLOW_PATH = ".github/workflows/ci.yml";
const PREFLIGHT_PATH = "scripts/ci/ci-preflight.sh";
const PRODUCTION_COMPOSE_SMOKE_PATH =
  "scripts/release/test-production-compose.sh";
const PUBLIC_CERTIFICATION_SMOKE_PATH =
  "scripts/release/smoke-public-certification.sh";
const VPS_DEPLOY_HELPER_PATH = "docker/vps-deploy.sh";
const INTERNAL_TLS_SCRIPT_PATH = "scripts/security/generate-internal-tls.sh";
const POSTGRES_HBA_PATH = "docker/postgres-pg_hba.conf";
const EGRESS_OBSERVER_UNIT_PATH =
  "deploy/systemd/grumphya-egress-observer.service";
const SECURITY_MONITOR_ENTRYPOINT_PATH =
  "docker/security-monitor-entrypoint.sh";
const MIGRATIONS_DIRECTORY = "apps/api/migrations";
const TYPESCRIPT_7_IGNORE = 'versions: [">=7.0.0"]';
const POLICY_TEST_COMMAND =
  "node scripts/security/test-container-security-policy.mjs";
const CADDY_SOURCE_COMMIT = "72dd0fb067f6d7826c7f79907670ba4a713bfe37";
const CADDY_X_NET_VERSION = "golang.org/x/net@v0.65.0";
const CADDY_GO_JOSE_VERSION = "github.com/go-jose/go-jose/v4@v4.1.6";
const CADDY_COMPRESS_VERSION = "github.com/klauspost/compress@v1.20.2";
const PATCHED_GO_VERSION = "1.27.5";
const DEVELOPMENT_SECURITY_ORIGIN = "https://desarrolloseguro.org";
const CSP_HEADER_PATTERN =
  /^\s*Content-Security-Policy(?:-Report-Only)?\s+"([^"]+)"/gm;

const [
  dependabot,
  caddyDockerfile,
  caddyfile,
  additionalSitesCompose,
  developmentSecuritySite,
  dockerfile,
  compose,
  workflow,
  preflight,
  nginxSpa,
  webIndex,
  webPrerender,
  productionComposeSmoke,
  publicCertificationSmoke,
  migrationFiles,
  internalTlsScript,
  postgresHba,
  vpsDeployHelper,
  egressObserverUnit,
  securityMonitorEntrypoint,
] = await Promise.all([
  readFile(DEPENDABOT_PATH, "utf8"),
  readFile(CADDY_DOCKERFILE_PATH, "utf8"),
  readFile(CADDYFILE_PATH, "utf8"),
  readFile(ADDITIONAL_SITES_COMPOSE_PATH, "utf8"),
  readFile(DEVELOPMENT_SECURITY_SITE_PATH, "utf8"),
  readFile(DOCKERFILE_PATH, "utf8"),
  readFile(COMPOSE_PATH, "utf8"),
  readFile(WORKFLOW_PATH, "utf8"),
  readFile(PREFLIGHT_PATH, "utf8"),
  readFile(NGINX_SPA_PATH, "utf8"),
  readFile(WEB_INDEX_PATH, "utf8"),
  readFile(WEB_PRERENDER_PATH, "utf8"),
  readFile(PRODUCTION_COMPOSE_SMOKE_PATH, "utf8"),
  readFile(PUBLIC_CERTIFICATION_SMOKE_PATH, "utf8"),
  readdir(MIGRATIONS_DIRECTORY),
  readFile(INTERNAL_TLS_SCRIPT_PATH, "utf8"),
  readFile(POSTGRES_HBA_PATH, "utf8"),
  readFile(VPS_DEPLOY_HELPER_PATH, "utf8"),
  readFile(EGRESS_OBSERVER_UNIT_PATH, "utf8"),
  readFile(SECURITY_MONITOR_ENTRYPOINT_PATH, "utf8"),
]);

function readLocationBlock(configuration, location) {
  const locationStart = configuration.indexOf(location);
  assert.ok(locationStart >= 0, `Nginx location must exist: ${location}`);
  const locationLineEnd = configuration.indexOf("\n", locationStart);
  const locationLine = configuration.slice(locationStart, locationLineEnd);
  const blockStart = locationStart + locationLine.lastIndexOf("{");
  assert.ok(blockStart >= 0, `Nginx location must open: ${location}`);
  let depth = 0;
  for (let index = blockStart; index < configuration.length; index += 1) {
    if (configuration[index] === "{") depth += 1;
    if (configuration[index] === "}") depth -= 1;
    if (depth === 0) return configuration.slice(blockStart + 1, index);
  }
  assert.fail(`Nginx location must close: ${location}`);
}

const npmUpdatesStart = dependabot.indexOf("- package-ecosystem: npm");
const actionsUpdatesStart = dependabot.indexOf(
  "- package-ecosystem: github-actions",
  npmUpdatesStart,
);
assert.ok(npmUpdatesStart >= 0, "Dependabot npm update rule must exist");
const npmUpdates = dependabot.slice(npmUpdatesStart, actionsUpdatesStart);
const typescriptIgnore = npmUpdates.match(
  /- dependency-name: typescript[\s\S]*?versions:\s*\[[^\]]+\]/,
);
assert.ok(typescriptIgnore, "TypeScript compatibility ignore must be present");
assert.ok(
  typescriptIgnore[0].includes(TYPESCRIPT_7_IGNORE),
  "Dependabot must not update TypeScript into major 7 while the parser is incompatible",
);
assert.ok(
  typescriptIgnore[0].includes("dependency-name: typescript"),
  "the TypeScript ignore must be scoped to that package only",
);

assert.match(
  caddyDockerfile,
  new RegExp(
    `^FROM golang:${PATCHED_GO_VERSION.replaceAll(".", "\\.")}-alpine AS caddy-build$`,
    "m",
  ),
);
assert.match(
  dockerfile,
  new RegExp(
    `^FROM golang:${PATCHED_GO_VERSION.replaceAll(".", "\\.")}-alpine AS gosu-build$`,
    "m",
  ),
);
const nodeBaseStage = dockerfile.split("FROM node-base AS pnpm-base")[0];
assert.match(nodeBaseStage, /^FROM node:26\.13\.1-trixie-slim AS node-base$/m);
assert.match(nodeBaseStage, /apt-get update[\s\S]*?apt-get upgrade -y/);
assert.match(nodeBaseStage, /rm -rf \/var\/lib\/apt\/lists\/\*/);
assert.ok(
  caddyDockerfile.includes(
    `test "$(git -C /src rev-parse HEAD)" = ${CADDY_SOURCE_COMMIT}`,
  ),
  "Caddy source must remain pinned to the reviewed commit",
);
assert.ok(
  caddyDockerfile.includes(`go get ${CADDY_X_NET_VERSION}`),
  "the Caddy source build must retain the patched x/net version",
);
assert.ok(
  caddyDockerfile.includes(CADDY_GO_JOSE_VERSION),
  "the Caddy source build must use the patched go-jose version",
);
assert.ok(
  caddyDockerfile.includes(CADDY_COMPRESS_VERSION),
  "the Caddy source build must use the patched compress version",
);
const runtimeStageStart = caddyDockerfile.lastIndexOf("FROM caddy:");
assert.ok(runtimeStageStart >= 0, "a Caddy runtime stage must exist");
const runtimeStage = caddyDockerfile.slice(runtimeStageStart);
assert.match(runtimeStage, /^FROM caddy:2\.11\.7-alpine$/m);
assert.match(runtimeStage, /ARG APK_UPGRADE_CACHE_BUST=local/);
const apkUpgradeIndex = runtimeStage.indexOf(
  'RUN test -n "$APK_UPGRADE_CACHE_BUST" && apk upgrade --no-cache',
);
const caddyCopyIndex = runtimeStage.indexOf(
  "COPY --from=caddy-build /caddy /usr/bin/caddy",
);
assert.ok(
  apkUpgradeIndex >= 0,
  "Caddy runtime packages must receive Alpine security updates",
);
assert.ok(
  caddyCopyIndex > apkUpgradeIndex,
  "the patched Caddy binary must be copied after the runtime image package upgrade",
);
assert.match(
  caddyfile,
  /tls\s*\{\s*protocols tls1\.2 tls1\.3\s*\}/,
  "public TLS must allow TLS 1.2 and 1.3 only",
);
assert.match(
  caddyfile,
  /reverse_proxy https:\/\/api:3000[\s\S]*?tls_trust_pool file \/run\/secrets\/internal_tls_ca\.crt/,
  "Caddy must verify the API upstream certificate against the internal CA",
);
assert.match(
  caddyfile,
  /reverse_proxy https:\/\/web:8443[\s\S]*?tls_trust_pool file \/run\/secrets\/internal_tls_ca\.crt/,
  "Caddy must verify the web upstream certificate against the internal CA",
);
assert.match(
  caddyfile,
  /request_header X-Grumphya-CSP-Nonce \{http\.request\.uuid\}/,
  "Caddy must create a fresh CSP nonce request value",
);
assert.match(
  caddyfile,
  /templates\s*\{\s*mime text\/html\s*\}/,
  "Caddy must inject the per-response nonce into HTML responses",
);
assert.match(
  caddyfile,
  /script-src 'nonce-\{http\.request\.header\.X-Grumphya-CSP-Nonce\}' 'strict-dynamic'/g,
  "CSP must use the generated nonce and strict-dynamic",
);
assert.doesNotMatch(
  caddyfile,
  /script-src 'self'/,
  "CSP must not rely on script-src self",
);
const cspPolicies = [...caddyfile.matchAll(CSP_HEADER_PATTERN)]
  .map(([, policy]) => policy)
  .filter((policy) => !policy.startsWith("default-src 'none'"));
assert.equal(
  cspPolicies.length,
  2,
  "Caddy must define blocking and report-only CSPs",
);
for (const policy of cspPolicies) {
  const directives = new Map(
    policy.split(";").map((directive) => {
      const [name, ...sources] = directive.trim().split(/\s+/);
      return [name, sources];
    }),
  );
  assert.ok(
    directives.get("script-src")?.includes("'strict-dynamic'"),
    "both CSP policies must trust nonce-authorized scripts and their descendants",
  );
  assert.ok(
    !directives.get("script-src")?.includes(DEVELOPMENT_SECURITY_ORIGIN),
    "the badge script origin must not be allowlisted in script-src",
  );
  assert.ok(
    directives.get("connect-src")?.includes(DEVELOPMENT_SECURITY_ORIGIN),
    "both CSP policies must allow connections to the development security site",
  );
}
assert.match(
  webIndex,
  /<script nonce="\{\{placeholder `http\.request\.header\.X-Grumphya-CSP-Nonce`\}\}">/,
  "the inline bootstrap script must carry the Caddy nonce placeholder",
);
assert.match(
  webIndex,
  /<script\s+nonce="\{\{placeholder `http\.request\.header\.X-Grumphya-CSP-Nonce`\}\}"\s+type="module"/,
  "the application module script must carry the Caddy nonce placeholder",
);
assert.match(
  webPrerender,
  /addCspNonceToScripts\(\s*neutralizeTemplateDelimiters\(renderedRoot\),?\s*\)/,
  "the production prerender must add the nonce placeholder to every rendered script, after neutralising Caddy template openers in the rendered markup",
);
assert.match(
  webPrerender,
  /countScriptsWithoutNonce\(html\)/,
  "the production prerender must fail the build when a script would be blocked by the CSP",
);
assert.match(caddyfile, /^import \/etc\/caddy\/sites-enabled\/\*\.caddy$/m);
assert.match(developmentSecuritySite, /^desarrolloseguro\.org \{$/m);
assert.match(developmentSecuritySite, /^www\.desarrolloseguro\.org \{$/m);
assert.match(
  developmentSecuritySite,
  /^\s*reverse_proxy development-security-web:8080$/m,
);
assert.match(
  developmentSecuritySite,
  /^\s*redir https:\/\/desarrolloseguro\.org\{uri\} permanent$/m,
);
const redirectHeaders = caddyfile.match(
  /^\(canonical_redirect_headers\) \{([\s\S]*?)^\}/m,
)?.[1];
assert.ok(
  redirectHeaders,
  "Caddy must define shared redirect security headers",
);
assert.match(
  redirectHeaders,
  /Content-Security-Policy "default-src 'none'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'"/,
  "redirect responses must include a restrictive CSP",
);
assert.match(
  redirectHeaders,
  /Cache-Control "no-store"/,
  "redirect responses must not be cached without their current security headers",
);
assert.match(
  caddyfile,
  /^http:\/\/\{\$DOMAIN\} \{[\s\S]*?import canonical_redirect_headers[\s\S]*?redir https:\/\/\{\$DOMAIN\}\{uri\} permanent/m,
  "the HTTP canonical host must add security headers before redirecting to HTTPS",
);
assert.match(
  caddyfile,
  /^http:\/\/www\.\{\$DOMAIN\} \{[\s\S]*?import canonical_redirect_headers[\s\S]*?redir https:\/\/\{\$DOMAIN\}\{uri\} permanent/m,
  "the HTTP www host must add security headers before redirecting to the canonical host",
);
assert.match(
  caddyfile,
  /^https:\/\/www\.\{\$DOMAIN\} \{[\s\S]*?import canonical_redirect_headers[\s\S]*?redir https:\/\/\{\$DOMAIN\}\{uri\} permanent/m,
  "the HTTPS www host must add security headers before redirecting to the canonical host",
);
assert.match(
  productionComposeSmoke,
  /www\.localhost:\$HTTPS_PORT[\s\S]*?content-security-policy:[\s\S]*?cache-control:[\s\S]*?no-store/,
  "the isolated production smoke must inspect CSP and cache headers on the www redirect",
);
assert.match(
  productionComposeSmoke,
  /http:\/\/\$host:\$HTTP_PORT[\s\S]*?content-security-policy:[\s\S]*?cache-control:[\s\S]*?no-store/,
  "the isolated production smoke must inspect CSP and cache headers on the HTTP redirect",
);
assert.match(
  publicCertificationSmoke,
  /assert_header "\$http_headers" 'content-security-policy'[\s\S]*?assert_header "\$http_headers" 'cache-control' 'no-store'/,
  "the public certification smoke must check CSP and no-store on the HTTP redirect",
);
assert.match(developmentSecuritySite, /^\s*encode zstd gzip$/m);
assert.match(developmentSecuritySite, /^\s*protocols tls1\.2 tls1\.3$/m);
assert.match(
  developmentSecuritySite,
  /Strict-Transport-Security "max-age=31536000; includeSubDomains"/,
);
assert.doesNotMatch(
  developmentSecuritySite,
  /development-security-edge|development-security-api|postgres|\blog\s*\{/,
);
assert.match(additionalSitesCompose, /target: \/etc\/caddy\/sites-enabled/);
assert.match(additionalSitesCompose, /read_only: true/);
assert.match(additionalSitesCompose, /create_host_path: false/);
assert.match(
  additionalSitesCompose,
  /development-security-ingress:[\s\S]*external: true/,
);
assert.doesNotMatch(
  additionalSitesCompose,
  /development-security-edge|^  (api|db|web):/m,
);
assert.match(vpsDeployHelper, /readonly HELPER_VERSION=17/);
assert.match(
  vpsDeployHelper,
  /docker network inspect --format '\{\{\.Internal\}\}'/,
);
assert.match(
  workflow,
  /if \[\[ ! "\$helper_version" =~ \^\(4\|5\|6\|7\|8\|9\|10\|11\|12\|13\|14\|15\|16\|17\)\$ \]\]/,
);
assert.match(
  caddyfile,
  /Strict-Transport-Security "max-age=31536000; includeSubDomains"/,
  "the HTTPS site must send HSTS",
);

assert.match(
  workflow,
  /BUILDX_BUILDER: \$\{\{ steps\.buildx\.outputs\.name \}\}[\s\S]*?docker compose --parallel 4[\s\S]*?--file compose\.production\.yaml[\s\S]*?build --pull api web db proxy/,
  "CI must build all production images concurrently through Compose",
);
assert.match(
  workflow,
  /PROXY_IMAGE: grumphya-proxy:\$\{\{ github\.sha \}\}/,
  "the hardened Caddy image must use the current commit tag",
);
assert.ok(
  preflight.includes(POLICY_TEST_COMMAND),
  "CI must execute the container security policy guard",
);
assert.ok(
  preflight.includes("node scripts/ci/test-ci-local.mjs"),
  "CI preflight must test the local CI wrapper before dependency installation",
);
assert.match(
  productionComposeSmoke,
  /assert_container_log_policy[\s\S]*?max-size.*20m[\s\S]*?max-file.*5/,
  "isolated Compose smoke must inspect effective per-container log rotation settings",
);
assert.match(
  productionComposeSmoke,
  /LOG_ROTATION_CANARY[\s\S]*?docker logs[\s\S]*?ROTATION_MAX_BYTES/,
  "isolated Compose smoke must confirm Docker logs remain readable after log rotation",
);
assert.match(
  productionComposeSmoke,
  /ACCESS_LOG_QUERY_CANARY[\s\S]*?ACCESS_LOG_COOKIE_CANARY[\s\S]*?ACCESS_LOG_IDEA_CANARY[\s\S]*?docker logs[\s\S]*?assert\.ok\(!logs\.includes/,
  "isolated web smoke must verify request query, cookie and idea canaries do not reach Nginx logs",
);
assert.match(
  productionComposeSmoke,
  /SECURITY_EVENT_QUERY_CANARY[\s\S]*?SECURITY_EVENT_TOKEN_CANARY[\s\S]*?SECURITY_EVENT_REQUEST_ID_CANARY[\s\S]*?credential_rejected[\s\S]*?assert\.match\(eventLine/,
  "isolated API smoke must verify a safe auth event while excluding request canaries",
);
assert.match(
  productionComposeSmoke,
  /POSTGRES_UNKNOWN_APPLICATION="synthetic-unexpected-app"[\s\S]*?database_unexpected_session[\s\S]*?database_privilege_change[\s\S]*?POSTGRES_ERROR_QUERY_CANARY[\s\S]*?POSTGRES_BAD_PASSWORD_CANARY[\s\S]*?grumphya-migrate[\s\S]*?grumphya_runtime@grumphya_ci app=\\\[unknown\\\][\s\S]*?application_name=grumphya-api[\s\S]*?assert\.ok\(!logs\.includes\(sqlCanary\)/,
  "isolated database smoke must verify known and unexpected connection identities without failed SQL or passwords",
);
assert.match(
  compose,
  /proxy:[\s\S]*?image:\s*\$\{PROXY_IMAGE:-grumphya-proxy:production\}/,
  "the production proxy fallback must select the hardened Caddy image",
);
assert.match(
  compose,
  /proxy:[\s\S]*?build:[\s\S]*?dockerfile:\s*docker\/Caddy\.Dockerfile/,
  "manual Compose builds must also use the hardened Caddy Dockerfile",
);
assert.match(
  compose,
  /^x-grumphya-container-logging: &grumphya-container-logging\n  driver: local\n  options:\n    max-size: "20m"\n    max-file: "5"/m,
  "Grumphya must define an explicit bounded local container log policy",
);
assert.match(
  compose,
  /log_connections=on[\s\S]*?log_disconnections=on[\s\S]*?log_line_prefix=%m \[%p\] %c %u@%d app=%a client=%r[\s\S]*?log_statement=none[\s\S]*?log_min_error_statement=panic[\s\S]*?log_parameter_max_length_on_error=0/,
  "PostgreSQL must log connection metadata without query or failed-query text",
);
for (const [serviceName, appName] of [
  ["api", "grumphya-api"],
  ["migrate", "grumphya-migrate"],
  ["audit-writer", "grumphya-audit-writer"],
  ["admin-provision", "grumphya-admin-provision"],
]) {
  assert.match(
    compose,
    new RegExp(
      `^  ${serviceName}:[\\s\\S]*?PGAPPNAME: ${appName}(?:\\n|$)`,
      "m",
    ),
    `${serviceName} must use a fixed PostgreSQL application name`,
  );
}

for (const serviceName of ["db", "api", "web", "proxy"]) {
  const service = compose.match(
    new RegExp(
      `^  ${serviceName}:\\n([\\s\\S]*?)(?=^  [a-z-]+:|^networks:)`,
      "m",
    ),
  )?.[1];
  assert.ok(service, `production service must exist: ${serviceName}`);
  assert.match(
    service,
    /logging:\s*\*grumphya-container-logging/,
    `${serviceName} container logs must have an explicit bounded local rotation policy`,
  );
}

const securityMonitorService = compose.match(
  /^  security-monitor:\n([\s\S]*?)(?=^  [a-z-]+:|^networks:)/m,
)?.[1];
assert.ok(
  securityMonitorService,
  "the isolated security monitor service must exist",
);
assert.match(securityMonitorService, /profiles:\s*\["security-alerts"\]/);
assert.match(
  securityMonitorService,
  /entrypoint:\s*\["sh",\s*"\/workspace\/docker\/security-monitor-entrypoint\.sh"\]/,
);
assert.match(securityMonitorService, /user:\s*"0:0"/);
assert.match(securityMonitorService, /cap_drop:\s*\[ALL\]/);
assert.match(
  securityMonitorService,
  /cap_add:\s*\[CHOWN, SETGID, SETUID, SETPCAP\]/,
);
assert.match(
  securityMonitorService,
  /security_opt:\s*\[no-new-privileges:true\]/,
);
assert.match(securityMonitorService, /read_only:\s*true/);
assert.match(
  securityMonitorService,
  /tmpfs:\s*\n\s*- \/run\/grumphya-security-secrets:rw,noexec,nosuid,nodev,size=64k,mode=0700/,
);
assert.match(securityMonitorService, /networks:\s*\[security-events, egress\]/);
assert.doesNotMatch(
  securityMonitorService,
  /MAIL_SETTINGS_FILE:|SECURITY_ALERT_SETTINGS_FILE:|SECURITY_HOST_EVENT_HMAC_KEY_FILE:/,
  "runtime secret paths must be set only after root-only files are staged in tmpfs",
);
assert.match(
  securityMonitorService,
  /secrets:[\s\S]*?mail_settings[\s\S]*?security_alert_settings/,
);
assert.match(
  securityMonitorService,
  /secrets:[\s\S]*?host_security_event_key/,
  "the host event HMAC key must be mounted only in the security monitor",
);
assert.match(
  dockerfile,
  /COPY --chown=node:node docker\/security-monitor-entrypoint\.sh \/workspace\/docker\/security-monitor-entrypoint\.sh/,
);
for (const expectedSetup of [
  'REQUIRED_SECRET_FILES="mail_settings security_alert_settings host_security_event_key"',
  "trap 'report_startup_failure \"$?\"' EXIT",
  "SECURITY_MONITOR_ENTRYPOINT_FAILED stage=",
  "EVIDENCE_DIRECTORY=/var/lib/grumphya-security-alerts",
  'chown node:node "$EVIDENCE_DIRECTORY"',
  "--reuid=node",
  "--regid=node",
  "install -m 0400",
  'chown node:node "$RUNTIME_SECRET_DIRECTORY/$secret_name"',
  "RUNTIME_SECRET_DIRECTORY=/run/grumphya-security-secrets",
  "--bounding-set=-all",
  "--inh-caps=-all",
  "--ambient-caps=-all",
  "--reuid=node",
  "--regid=node",
]) {
  assert.ok(
    securityMonitorEntrypoint.includes(expectedSetup),
    `the security monitor entrypoint must ${expectedSetup}`,
  );
}
assert.ok(
  securityMonitorEntrypoint.indexOf('chown node:node "$EVIDENCE_DIRECTORY"') <
    securityMonitorEntrypoint.indexOf('chmod 0700 "$EVIDENCE_DIRECTORY"'),
  "the evidence directory must be node-owned before node sets its mode",
);
assert.match(
  securityMonitorEntrypoint,
  /setpriv --reuid=node --regid=node --init-groups \\\s+chmod 0700 "\$EVIDENCE_DIRECTORY"/,
  "the evidence volume mode must be set as node on restarts",
);
assert.match(
  securityMonitorService,
  /"\$\{SECURITY_HOST_EVENT_PUBLISHED_BINDING:-127\.0\.0\.1:5515:5515\/udp\}"/,
  "the authenticated host event port must bind to loopback by default",
);
assert.doesNotMatch(
  securityMonitorService,
  /grumphya_env|database_settings|postgres_admin_settings|openai_settings|openai_key|audit_release_signing_key|internal_tls_ca|api_tls|backend/,
  "the security monitor must not receive API secrets or database access",
);
assert.match(
  securityMonitorService,
  /volumes:\s*\n\s*- security_alert_evidence:\/var\/lib\/grumphya-security-alerts/,
  "the security monitor may write only to its restricted evidence volume",
);
assert.doesNotMatch(
  securityMonitorEntrypoint,
  /docker\.sock|PGHOST|PGPASSWORD/u,
  "the evidence volume must not grant Docker control or database access",
);
assert.match(egressObserverUnit, /^User=root$/mu);
assert.match(egressObserverUnit, /NoNewPrivileges=true/u);
assert.match(egressObserverUnit, /PrivateTmp=true/u);
assert.match(egressObserverUnit, /ProtectSystem=strict/u);
assert.match(
  egressObserverUnit,
  /ExecStart=\/usr\/bin\/python3 \/opt\/grumphya\/scripts\/security_egress_observer\.py/u,
);
assert.doesNotMatch(
  egressObserverUnit,
  /\/run\/secrets|openai_key|database_settings|mail_settings/u,
);
assert.match(
  compose,
  /security-events:\n    internal:\s*true/m,
  "the API-to-monitor event network must be internal",
);
assert.match(
  compose,
  /SECURITY_EVENT_MONITOR_PORT:\s*"5514"/,
  "the API and monitor must agree on the UDP event port",
);

const webServiceStart = compose.indexOf("\n  web:");
const databaseHealthcheck = compose.match(
  /  db:[\s\S]*?healthcheck:\s*\n\s+test:\s*\[([\s\S]*?)\]/,
)?.[1];
assert.ok(databaseHealthcheck, "production database healthcheck must exist");
assert.match(
  databaseHealthcheck,
  /pg_isready[\s\S]*-h[\s\S]*127\.0\.0\.1/,
  "database health must verify the TCP listener used by application containers",
);
const proxyServiceStart = compose.indexOf("\n  proxy:", webServiceStart);
assert.ok(webServiceStart >= 0 && proxyServiceStart > webServiceStart);
const webService = compose.slice(webServiceStart, proxyServiceStart);
const webHealthcheck = webService.match(
  /healthcheck:([\s\S]*?)\n    networks:/,
)?.[1];
assert.ok(webHealthcheck, "production web healthcheck must exist");
assert.match(
  webHealthcheck,
  /start_period:\s*30s/,
  "the web healthcheck must allow a cold-start grace period",
);
assert.match(
  nginxSpa,
  /server\s*\{[\s\S]*?access_log\s+off\s*;[\s\S]*?location\s*=/,
  "Nginx must disable unnecessary web access logs before its route blocks",
);
assert.match(
  webHealthcheck,
  /retries:\s*6/,
  "the web healthcheck must keep retrying after its warm-up period",
);
assert.match(
  webHealthcheck,
  /openssl s_client -quiet -verify_return_error -verify_hostname web -CAfile \/run\/secrets\/internal_tls_ca\.crt[\s\S]*-connect 127\.0\.0\.1:8443 -servername web/,
  "the static web healthcheck must verify the internal CA and hostname before probing the root route",
);
assert.match(compose, /PGSSL_MODE:\s*verify-full/);
assert.doesNotMatch(compose, /PGSSL_MODE:\s*disable-internal/);
assert.match(
  compose,
  /hba_file=\/etc\/postgresql\/pg_hba\.conf/,
  "PostgreSQL must load the strict TLS host authentication rules",
);
assert.match(postgresHba, /^hostnossl all all all reject$/m);
assert.match(postgresHba, /^hostssl all all all scram-sha-256$/m);
assert.match(
  compose,
  /ssl_min_protocol_version=TLSv1\.2/,
  "PostgreSQL must enforce a modern minimum TLS protocol",
);
assert.match(
  compose,
  /ssl_cert_file=\/run\/postgresql\/grumphya-tls\/server\.crt/,
  "PostgreSQL TLS material must stay outside the persistent data volume",
);
assert.match(
  compose,
  /ssl_key_file=\/run\/postgresql\/grumphya-tls\/server\.key/,
  "PostgreSQL private key must stay outside the persistent data volume",
);
assert.match(
  postgresHba,
  /^local all all trust$/m,
  "PostgreSQL initialization must retain local socket access",
);
assert.match(
  internalTlsScript,
  /Refusing to overwrite existing internal TLS material/,
  "internal certificate generation must avoid silently replacing existing trust roots",
);
assert.match(internalTlsScript, /DNS:api,IP:127\.0\.0\.1/);
assert.match(internalTlsScript, /DNS:web,IP:127\.0\.0\.1/);
assert.match(internalTlsScript, /DNS:db/);
const apiMainPath = "apps/api/src/main.ts";
const postgresPoolPath =
  "apps/api/src/infrastructure/database/postgres-pool.ts";
const postgresEntrypointPath = "docker/postgres-entrypoint.sh";
const [apiMain, postgresPool, postgresEntrypoint] = await Promise.all([
  readFile(apiMainPath, "utf8"),
  readFile(postgresPoolPath, "utf8"),
  readFile(postgresEntrypointPath, "utf8"),
]);
assert.match(
  apiMain,
  /httpsOptions[\s\S]*readRequiredTlsFile\("API_TLS_CERT_FILE"\)/,
);
assert.match(
  apiMain,
  /getHttpAdapter\(\)\.getInstance\(\)\.disable\("x-powered-by"\)/,
  "the API must not disclose its Express framework through x-powered-by",
);
assert.match(
  postgresPool,
  /rejectUnauthorized:\s*true[\s\S]*ca:\s*readFileSync\(caFile\)/,
);
assert.match(postgresEntrypoint, /install -o postgres -g postgres -m 0600/);
assert.match(
  vpsDeployHelper,
  /stat -c '%u' "\$SECRETS_DIR"\) == 0/,
  "the VPS secrets directory must be owned by root outside test mode",
);
assert.match(
  vpsDeployHelper,
  /stat -c '%u' "\$secret_path"\) == 0/,
  "each VPS secret and production environment file must be owned by root outside test mode",
);

const smokeStepStart = workflow.indexOf(
  "- name: Smoke test the scanned production images with isolated Compose resources",
);
const packageStepStart = workflow.indexOf(
  "- name: Save scanned release images",
);
assert.ok(
  smokeStepStart > 0 && packageStepStart > smokeStepStart,
  "CI must smoke test production images after scanning and before packaging",
);
assert.ok(
  workflow
    .slice(smokeStepStart, packageStepStart)
    .includes(
      'bash scripts/release/test-production-compose.sh "${{ github.sha }}"',
    ),
  "the production Compose smoke must use the exact scanned revision",
);
assert.match(
  publicCertificationSmoke,
  /https:\/\/\$DOMAIN\/api\/health/,
  "the public certification smoke must verify the health endpoint",
);
assert.match(
  publicCertificationSmoke,
  /assert_tls_accepted tls1_2[\s\S]*assert_tls_accepted tls1_3[\s\S]*assert_tls_rejected tls1[\s\S]*assert_tls_rejected tls1_1/,
  "the public certification smoke must cover accepted and rejected TLS versions",
);
assert.match(
  publicCertificationSmoke,
  /set-cookie/,
  "the public certification smoke must reject cookies on the initial response",
);
const deployVerificationStart = workflow.indexOf(
  "- name: Deploy and verify, rolling back on failed public health checks",
);
assert.ok(deployVerificationStart >= 0);
const deployVerification = workflow.slice(deployVerificationStart);
assert.ok(
  deployVerification.split("bash scripts/release/smoke-public-certification.sh")
    .length >= 3,
  "deploy verification and rollback verification must run the public certification smoke",
);
const qualityJobStart = workflow.indexOf("  quality-and-e2e:");
const e2eJobStart = workflow.indexOf("\n  e2e:", qualityJobStart);
const qualityJob = workflow.slice(qualityJobStart, e2eJobStart);
const earlyGuardStep = qualityJob.indexOf(
  "- name: Run production source preflight guards",
);
const installStep = qualityJob.indexOf("- run: pnpm install --frozen-lockfile");
assert.ok(
  earlyGuardStep >= 0 && earlyGuardStep < installStep,
  "production source guards must run before dependency installation",
);
assert.ok(
  qualityJob
    .slice(earlyGuardStep, installStep)
    .includes("bash scripts/ci/ci-preflight.sh"),
  "early production source guards must execute the container security policy checks",
);
const webImageStageStart = dockerfile.indexOf(
  "FROM nginx:1.30.7-alpine3.24 AS web-production",
);
const webImageStageEnd = dockerfile.indexOf(
  "FROM pnpm-base AS production-dependencies",
);
assert.ok(webImageStageStart >= 0 && webImageStageEnd > webImageStageStart);
assert.match(
  dockerfile.slice(webImageStageStart, webImageStageEnd),
  /&& nginx -t/,
  "the static web image must validate its Nginx configuration during build",
);
assert.match(
  productionComposeSmoke,
  /up --detach --pull never --no-build --wait --wait-timeout 180/,
  "the Compose smoke must wait for the already-scanned production images without rebuilding or pulling",
);
assert.match(
  productionComposeSmoke,
  /force-recreate --wait --wait-timeout 180[\s\\]*db migrate api web proxy/,
  "the Compose smoke must recreate PostgreSQL and app services before checking persistence",
);
assert.match(
  productionComposeSmoke,
  /com\.grumphya\.ci\.stack/,
  "the smoke must label its private volumes before cleanup",
);
assert.match(
  productionComposeSmoke,
  /EDGE_SUBNET="10\.240\./,
  "the smoke must use a private test subnet instead of production's fixed subnet",
);
assert.match(
  productionComposeSmoke,
  /BACKEND_SUBNET="10\.241\./,
  "the smoke must use a private backend subnet instead of production's fixed subnet",
);
assert.match(
  productionComposeSmoke,
  /HTTP_PORT=\$\(\(18000 \+ NETWORK_SLOT\)\)/,
  "the smoke must bind HTTP on a test-only host port",
);
assert.match(
  productionComposeSmoke,
  /HTTPS_PORT=\$\(\(40000 \+ NETWORK_SLOT\)\)/,
  "the smoke must bind HTTPS on a test-only host port",
);
assert.match(
  productionComposeSmoke,
  /127\.0\.0\.1:\$HTTP_PORT:80/,
  "the smoke must expose its HTTP test port only on the loopback interface",
);
assert.match(
  productionComposeSmoke,
  /127\.0\.0\.1:\$HTTPS_PORT:443/,
  "the smoke must expose its HTTPS test ports only on the loopback interface",
);
assert.match(
  productionComposeSmoke,
  /docker inspect --format '\{\{json \.NetworkSettings\.Ports\}\}'/,
  "the smoke must verify internal services do not publish host ports",
);
assert.match(
  productionComposeSmoke,
  /assert_not_published web/,
  "the static web service must not publish a host port",
);
assert.match(
  productionComposeSmoke,
  /on_error\(\)[\s\S]*?docker inspect --format '\{\{json \.State\.Health\}\}' "\$web_container"[\s\S]*?logs --no-color --tail=100 web/,
  "the smoke failure handler must report web health details and recent logs",
);
assert.match(
  productionComposeSmoke,
  /Database container health details:[\s\S]*?docker inspect --format '\{\{json \.State\.Health\}\}' "\$db_container"[\s\S]*?API container health details:[\s\S]*?docker inspect --format '\{\{json \.State\.Health\}\}' "\$api_container"/,
  "the smoke failure handler must retain database and API health signals",
);
assert.doesNotMatch(
  productionComposeSmoke,
  /logs --no-color --tail=100 (?:db|api)/,
  "the smoke failure handler must not expose raw database or API logs",
);
assert.match(
  productionComposeSmoke,
  /assert_proxy_ports[\s\S]*?const expected = \{[\s\S]*?"80\/tcp"[\s\S]*?"443\/tcp"[\s\S]*?"443\/udp"[\s\S]*?assert\.deepEqual\(publishedPorts, Object\.keys\(expected\)\.sort\(\)\)/,
  "the public proxy must expose only HTTP/HTTPS",
);
assert.match(
  productionComposeSmoke,
  /assert\.deepEqual\(ports\["5515\/udp"\],\s*\[\s*\{ HostIp: "127\.0\.0\.1", HostPort: expectedHostPort \},?\s*\]\)/,
  "the host alert input must be published only on loopback",
);
assert.match(
  productionComposeSmoke,
  /const publishedPorts = Object\.entries\(ports\)[\s\S]*?\.filter\(\(\[, bindings\]\) => Array\.isArray\(bindings\) && bindings\.length > 0\)[\s\S]*?\.map\(\(\[containerPort\]\) => containerPort\)/,
  "the proxy port check must ignore image-exposed ports without host bindings",
);
const publishedPortsLogic = productionComposeSmoke.match(
  /const publishedPorts = Object\.entries\(ports\)[\s\S]*?\.sort\(\);/,
);
assert.ok(
  publishedPortsLogic,
  "the smoke must identify ports bound to the host",
);
const getPublishedPorts = (ports) =>
  Array.from(
    runInNewContext(`${publishedPortsLogic[0]} publishedPorts`, { ports }),
  );
const expectedPublishedPorts = ["443/tcp", "443/udp", "80/tcp"];
assert.deepEqual(
  Array.from(
    getPublishedPorts({
      "80/tcp": [{ HostIp: "127.0.0.1", HostPort: "18001" }],
      "443/tcp": [{ HostIp: "127.0.0.1", HostPort: "40001" }],
      "443/udp": [{ HostIp: "127.0.0.1", HostPort: "40001" }],
      "2019/tcp": null,
    }),
  ),
  expectedPublishedPorts,
  "Caddy's exposed but unpublished admin port must not count as a host binding",
);
assert.deepEqual(
  Array.from(
    getPublishedPorts({
      "80/tcp": [{ HostIp: "127.0.0.1", HostPort: "18001" }],
      "443/tcp": [{ HostIp: "127.0.0.1", HostPort: "40001" }],
      "443/udp": [{ HostIp: "127.0.0.1", HostPort: "40001" }],
      "2019/tcp": [{ HostIp: "0.0.0.0", HostPort: "2019" }],
    }),
  ),
  [...expectedPublishedPorts, "2019/tcp"].sort(),
  "the smoke must detect Caddy's admin port if it is published to the host",
);
assert.match(
  productionComposeSmoke,
  /HostIp,\s*"127\.0\.0\.1"/,
  "the smoke must verify that every test-only proxy binding is loopback-only",
);
assert.match(
  productionComposeSmoke,
  /permissionsPolicy[\s\S]*?microphone=\\\(self\\\)[\s\S]*?on-device-speech-recognition=\\\(self\\\)/,
  "the HTTPS smoke must preserve the voice dictation permissions policy",
);
assert.doesNotMatch(
  productionComposeSmoke,
  /\bdown\s+-v\b|volume\s+prune/,
  "the smoke must not use broad volume deletion commands",
);
assert.match(
  productionComposeSmoke,
  /if \[\[ \$label == "\$STACK_ID" \]\]; then[\s\S]*?docker volume rm "\$volume"/,
  "cleanup must delete a volume only after confirming it belongs to this smoke run",
);
assert.match(
  productionComposeSmoke,
  /for volume in[\s\S]*?"\$STACK_ID-postgres"[\s\S]*?"\$STACK_ID-avatars"[\s\S]*?"\$STACK_ID-caddy-data"[\s\S]*?"\$STACK_ID-caddy-config"/,
  "cleanup must restrict volume deletion to the four explicitly named smoke volumes",
);
assert.match(
  productionComposeSmoke,
  /if \[\[ \$MODE == --validate-only \]\]; then[\s\S]*?config --quiet[\s\S]*?exit 0/,
  "validate-only mode must validate the generated Compose config without starting containers",
);
const validateOnlyBlock = productionComposeSmoke.match(
  /if \[\[ \$MODE == --validate-only \]\]; then([\s\S]*?)\nfi/,
)?.[1];
assert.ok(
  validateOnlyBlock,
  "validate-only mode must have a bounded control-flow block",
);
assert.doesNotMatch(
  validateOnlyBlock,
  /"\$\{compose\[@\]\}"\s+(up|down|start|stop|rm)\b/,
  "validate-only mode must not start or stop Compose services",
);

const htmlEntryLocation = readLocationBlock(nginxSpa, "location = /index.html");
assert.match(
  nginxSpa,
  /\bserver_tokens off;/,
  "Nginx must not disclose its version",
);
const wwwSiteStart = caddyfile.indexOf("www.{$DOMAIN} {");
const additionalSitesStart = caddyfile.indexOf(
  "import /etc/caddy/sites-enabled/*.caddy",
  wwwSiteStart,
);
assert.ok(wwwSiteStart > 0 && additionalSitesStart > wwwSiteStart);
for (const site of [
  caddyfile.slice(0, wwwSiteStart),
  caddyfile.slice(wwwSiteStart, additionalSitesStart),
]) {
  assert.match(
    site,
    /^\s*(?:header\s+)?-Server\s*$/m,
    "both Caddy hosts must remove the Server header",
  );
}
assert.match(
  htmlEntryLocation,
  /add_header Cache-Control "no-cache" always;/,
  "the HTML entry point must revalidate so deployments can update clients",
);
assert.match(htmlEntryLocation, /try_files \$uri =404;/);

const homeLocation = readLocationBlock(nginxSpa, "location = / {");
assert.match(
  homeLocation,
  /add_header Link "<\/assets\/grumphya\/home-grumpy-judge\.webp>; rel=preload; as=image; fetchpriority=high; media=\\"\(min-width: 768px\)\\"" always;/,
  "the Home hero must be preloaded only for desktop from its initial response",
);
assert.match(
  homeLocation,
  /default_type text\/html;/,
  "the root route must retain the HTML content type when serving the extensionless URI",
);
assert.match(
  homeLocation,
  /try_files \/index\.html =404;/,
  "the root route must resolve the HTML entry through the configured document root",
);
assert.doesNotMatch(
  homeLocation,
  /\balias\b/,
  "the root route must not use alias, which can append index.html twice",
);

const spaFallbackLocation = readLocationBlock(nginxSpa, "location / {");
assert.match(
  spaFallbackLocation,
  /try_files \$uri \$uri\.html \/app\.html;/,
  "SPA routes must resolve files or the app shell without directory redirects",
);
assert.doesNotMatch(
  spaFallbackLocation,
  /\$uri\//,
  "SPA routes must not redirect to internal Nginx directory URLs",
);

const newConventionMigrations = migrationFiles
  .filter((file) => /^\d{3}_.+\.sql$/.test(file))
  .filter((file) => Number.parseInt(file.slice(0, 3), 10) >= 29);
const newConventionMigrationSources = await Promise.all(
  newConventionMigrations.map((file) =>
    readFile(`${MIGRATIONS_DIRECTORY}/${file}`, "utf8"),
  ),
);
for (const [
  index,
  migrationSource,
] of newConventionMigrationSources.entries()) {
  assert.match(
    migrationSource,
    /^-- deployment-rollback-compatible: true(?:\r?\n|$)/,
    `migration ${newConventionMigrations[index]} must declare rollback compatibility`,
  );
}
const hashedAssetsLocation = readLocationBlock(
  nginxSpa,
  'location ~* "^/assets/.+[.-][A-Za-z0-9_-]{8,}\\.(?:js|css)$"',
);
assert.match(
  nginxSpa,
  /location ~\* "[^"\n]*\{8,[^"\n]*" \{/,
  "Nginx regex locations with quantifier braces must be quoted",
);
assert.match(
  hashedAssetsLocation,
  /add_header Cache-Control "public, max-age=31536000, immutable";/,
  "fingerprinted JavaScript and CSS assets must receive immutable long-lived caching",
);
assert.match(hashedAssetsLocation, /try_files \$uri =404;/);

const staticAssetsLocation = readLocationBlock(nginxSpa, "location /assets/");
assert.match(
  staticAssetsLocation,
  /add_header Cache-Control "public, max-age=2592000";/,
  "unfingerprinted public assets must receive bounded caching",
);
assert.match(staticAssetsLocation, /try_files \$uri =404;/);

const legacyPrototypeLocation = readLocationBlock(
  nginxSpa,
  "location ^~ /desarrollo-seguro/",
);
const legacyPrototypeRootLocation = readLocationBlock(
  nginxSpa,
  "location = /desarrollo-seguro",
);
const externalRedirect = /return 308 https:\/\/desarrolloseguro\.org\/;/;
for (const location of [legacyPrototypeRootLocation, legacyPrototypeLocation]) {
  assert.match(location, /add_header Allow "GET, HEAD" always;/);
  assert.match(
    location,
    /if \(\$request_method !~ \^\(GET\|HEAD\)\$\) \{ return 405; \}[\s\S]*?return 308 https:\/\/desarrolloseguro\.org\/;/,
    "legacy redirects must reject methods with bodies before returning 308",
  );
  assert.match(location, externalRedirect);
}
assert.doesNotMatch(dockerfile, /COPY --from=web-build \/workspace\/prototype/);
assert.match(
  egressObserverUnit,
  /^RestrictAddressFamilies=.*\bAF_NETLINK\b/m,
  "the egress observer must be allowed to read conntrack over Netlink",
);

process.stdout.write("Container security policy guards passed.\n");
