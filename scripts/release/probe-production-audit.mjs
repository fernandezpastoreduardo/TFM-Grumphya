// Sonda de producción para los recursos `infrastructure` y `auth`.
//
// No usa credenciales ni tokens: solo observa desde fuera la superficie pública.
// Cada señal es una medida real de hoy; un fallo de red produce `unknown` y nunca
// un `pass` por defecto.

import { connect as tlsConnect } from "node:tls";

export const PROBE_TIMEOUT_MS = 10_000;
export const PUBLIC_HEADER_NAMES = [
  "content-security-policy",
  "strict-transport-security",
  "x-content-type-options",
  "referrer-policy",
];
export const AUDIT_ROUTES = [
  "infrastructure",
  "deployment",
  "dependencies",
  "auth",
  "quality",
  "privacy",
  "ai",
];
const REJECTION_CODES = new Set(["invalid_identity", "insufficient_scope"]);
const REJECTION_STATUSES = new Set([401, 403]);
const INTERNAL_AUDIT_PREFIX = "/api/audit/infrastructure";
const JSON_CONTENT_TYPE = "application/json";
const ALLOWED_TLS_PROTOCOLS = new Set(["TLSv1.2", "TLSv1.3"]);

function booleanSignal(criterionId, observed, reasons) {
  if (observed === null)
    return {
      criterionId,
      status: "unknown",
      reasonCode: reasons.unobserved,
      value: null,
      unit: "boolean",
    };
  return {
    criterionId,
    status: observed ? "pass" : "fail",
    reasonCode: observed ? reasons.pass : reasons.fail,
    value: observed ? 1 : 0,
    unit: "boolean",
  };
}

export function defaultTlsProbe(host) {
  return new Promise((resolve, reject) => {
    const socket = tlsConnect(
      {
        host,
        port: 443,
        servername: host,
        rejectUnauthorized: true,
        timeout: PROBE_TIMEOUT_MS,
      },
      () => {
        const result = {
          authorized: socket.authorized === true,
          protocol: socket.getProtocol(),
        };
        socket.end();
        resolve(result);
      },
    );
    socket.on("timeout", () => socket.destroy(new Error("tls timeout")));
    socket.on("error", reject);
  });
}

async function readJsonBody(response) {
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}

function isJsonResponse(response) {
  return (response.headers.get("content-type") ?? "")
    .toLowerCase()
    .startsWith(JSON_CONTENT_TYPE);
}

// Cada ruta de auditoría sin credenciales debe fallar cerrada con un error JSON
// acotado. Cualquier 200, HTML o código inesperado es una desviación del contrato.
async function auditRouteRejects(fetchImpl, baseUrl, resource) {
  const response = await fetchImpl(`${baseUrl}/audit/${resource}`, {
    method: "GET",
    headers: { Accept: JSON_CONTENT_TYPE },
    redirect: "manual",
    signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
  });
  if (!REJECTION_STATUSES.has(response.status) || !isJsonResponse(response))
    return false;
  const body = await readJsonBody(response);
  return Boolean(
    body && typeof body === "object" && REJECTION_CODES.has(body.code),
  );
}

async function measureAuth(fetchImpl, baseUrl) {
  try {
    const results = await Promise.all(
      AUDIT_ROUTES.map((resource) =>
        auditRouteRejects(fetchImpl, baseUrl, resource),
      ),
    );
    return booleanSignal(
      "authentication.authorization",
      results.every(Boolean),
      {
        pass: "technical_contract_verified",
        fail: "technical_contract_mismatch",
        unobserved: "technical_contract_mismatch",
      },
    );
  } catch {
    return booleanSignal("authentication.authorization", null, {
      pass: "technical_contract_verified",
      fail: "technical_contract_mismatch",
      unobserved: "technical_contract_mismatch",
    });
  }
}

async function measureTransport(tlsProbe, host) {
  try {
    const { authorized, protocol } = await tlsProbe(host);
    return booleanSignal(
      "infrastructure.tls",
      authorized && ALLOWED_TLS_PROTOCOLS.has(protocol),
      {
        pass: "infrastructure_transport_verified",
        fail: "infrastructure_transport_incomplete",
        unobserved: "infrastructure_transport_incomplete",
      },
    );
  } catch {
    return booleanSignal("infrastructure.tls", false, {
      pass: "infrastructure_transport_verified",
      fail: "infrastructure_transport_incomplete",
    });
  }
}

async function measureHeaders(fetchImpl, baseUrl) {
  try {
    const response = await fetchImpl(`${baseUrl}/`, {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    });
    const present = PUBLIC_HEADER_NAMES.every((name) =>
      response.headers.has(name),
    );
    return booleanSignal("infrastructure.headers", present, {
      pass: "security_headers_verified",
      fail: "security_headers_missing",
      unobserved: "security_headers_unobserved",
    });
  } catch {
    return booleanSignal("infrastructure.headers", null, {
      pass: "security_headers_verified",
      fail: "security_headers_missing",
      unobserved: "security_headers_unobserved",
    });
  }
}

// La ruta interna de auditoría no debe ser accesible desde el exterior.
async function measureNetworkSurface(fetchImpl, baseUrl) {
  try {
    const response = await fetchImpl(`${baseUrl}${INTERNAL_AUDIT_PREFIX}`, {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    });
    const blocked = response.status === 404 && isJsonResponse(response);
    return booleanSignal("infrastructure.network", blocked, {
      pass: "network_surface_allowlisted",
      fail: "network_surface_restricted",
      unobserved: "network_surface_unobserved",
    });
  } catch {
    return booleanSignal("infrastructure.network", null, {
      pass: "network_surface_allowlisted",
      fail: "network_surface_restricted",
      unobserved: "network_surface_unobserved",
    });
  }
}

// Devuelve las señales de `infrastructure` y `auth` medidas contra producción.
export async function probeProductionAudit({
  baseUrl,
  fetchImpl = fetch,
  tlsProbe = defaultTlsProbe,
}) {
  const host = new URL(baseUrl).hostname;
  const [tls, headers, network, auth] = await Promise.all([
    measureTransport(tlsProbe, host),
    measureHeaders(fetchImpl, baseUrl),
    measureNetworkSurface(fetchImpl, baseUrl),
    measureAuth(fetchImpl, baseUrl),
  ]);
  return {
    infrastructure: [tls, headers, network],
    auth: [auth],
  };
}
