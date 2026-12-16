// The production Caddy policy allows scripts only with the per-response nonce
// (`script-src 'nonce-…' 'strict-dynamic'`, no 'unsafe-inline'). Every script
// emitted into a prerendered document needs the placeholder, including React's
// streamed Suspense reveal scripts, or the browser refuses to run them.
export const CSP_NONCE_PLACEHOLDER =
  "{{placeholder `http.request.header.X-Grumphya-CSP-Nonce`}}";

// Caddy's `templates` directive evaluates every `{{ ... }}` in served HTML, so
// rendered route markup must not carry template openers of its own.
const TEMPLATE_OPENER = /\{\{/g;
const ESCAPED_TEMPLATE_OPENER = "&#123;&#123;";

// A nonce attribute is matched only as a standalone attribute, so `data-nonce`
// does not count as a nonce.
const SCRIPT_OPEN_TAG_WITHOUT_NONCE = /<script(?![^>]*\snonce=)/gi;

export function neutralizeTemplateDelimiters(html) {
  return html.replace(TEMPLATE_OPENER, ESCAPED_TEMPLATE_OPENER);
}

export function addCspNonceToScripts(html) {
  return html.replace(
    SCRIPT_OPEN_TAG_WITHOUT_NONCE,
    () => `<script nonce="${CSP_NONCE_PLACEHOLDER}"`,
  );
}

export function countScriptsWithoutNonce(html) {
  return [...html.matchAll(SCRIPT_OPEN_TAG_WITHOUT_NONCE)].length;
}
