import assert from "node:assert/strict";
import {
  AUDIT_ROUTES,
  PUBLIC_HEADER_NAMES,
  probeProductionAudit,
} from "./probe-production-audit.mjs";

const BASE_URL = "https://grumphya.com";
const JSON_HEADERS = { "content-type": "application/json" };
const REJECTION = {
  code: "invalid_identity",
  message: "Identidad técnica no válida.",
};
const TLS_OK = { authorized: true, protocol: "TLSv1.3" };

function publicHeaders(omit = []) {
  return Object.fromEntries(
    PUBLIC_HEADER_NAMES.filter((name) => !omit.includes(name)).map((name) => [
      name,
      "x",
    ]),
  );
}

// Simula el comportamiento real de Caddy y la API para la superficie pública.
function fakeFetch(overrides = {}) {
  return async (url) => {
    const path = new URL(url).pathname;
    if (overrides.throwOn?.test(path)) throw new Error("network down");
    if (overrides[path]) return overrides[path]();
    if (path === "/")
      return new Response("", {
        status: 200,
        headers: publicHeaders(overrides.omitHeaders),
      });
    if (path === "/api/audit/infrastructure")
      return new Response(
        JSON.stringify({
          code: "resource_not_allowed",
          message: "Recurso no permitido.",
        }),
        {
          status: 404,
          headers: JSON_HEADERS,
        },
      );
    const resource = path.replace("/audit/", "");
    if (AUDIT_ROUTES.includes(resource))
      return new Response(JSON.stringify(REJECTION), {
        status: 401,
        headers: JSON_HEADERS,
      });
    return new Response("", { status: 404 });
  };
}

function signalsById(result) {
  return Object.fromEntries(
    [...result.infrastructure, ...result.auth].map((signal) => [
      signal.criterionId,
      signal,
    ]),
  );
}

// Camino feliz: todo el contrato observado y firmable.
{
  const result = await probeProductionAudit({
    baseUrl: BASE_URL,
    fetchImpl: fakeFetch(),
    tlsProbe: async () => TLS_OK,
  });
  const byId = signalsById(result);
  assert.equal(byId["infrastructure.tls"].status, "pass");
  assert.equal(byId["infrastructure.headers"].status, "pass");
  assert.equal(byId["infrastructure.network"].status, "pass");
  assert.equal(
    byId["authentication.authorization"].reasonCode,
    "technical_contract_verified",
  );
  assert.equal(result.auth.length, 1);
  assert.equal(result.infrastructure.length, 3);
}

// Un 200 en cualquier ruta de auditoría sin credenciales rompe el contrato de auth.
{
  const result = await probeProductionAudit({
    baseUrl: BASE_URL,
    fetchImpl: fakeFetch({
      "/audit/privacy": () =>
        new Response("{}", { status: 200, headers: JSON_HEADERS }),
    }),
    tlsProbe: async () => TLS_OK,
  });
  assert.equal(result.auth[0].status, "fail");
  assert.equal(result.auth[0].reasonCode, "technical_contract_mismatch");
}

// Una respuesta HTML en vez de JSON también rompe el contrato.
{
  const result = await probeProductionAudit({
    baseUrl: BASE_URL,
    fetchImpl: fakeFetch({
      "/audit/ai": () =>
        new Response("<html></html>", {
          status: 401,
          headers: { "content-type": "text/html" },
        }),
    }),
    tlsProbe: async () => TLS_OK,
  });
  assert.equal(result.auth[0].status, "fail");
}

// Una cabecera de seguridad ausente se mide como fallo, no se ignora.
{
  const result = await probeProductionAudit({
    baseUrl: BASE_URL,
    fetchImpl: fakeFetch({ omitHeaders: ["strict-transport-security"] }),
    tlsProbe: async () => TLS_OK,
  });
  assert.equal(
    signalsById(result)["infrastructure.headers"].reasonCode,
    "security_headers_missing",
  );
}

// Un fallo de red al leer cabeceras produce `unknown` con valor nulo, nunca `pass`.
{
  const result = await probeProductionAudit({
    baseUrl: BASE_URL,
    fetchImpl: fakeFetch({ throwOn: /^\/$/u }),
    tlsProbe: async () => TLS_OK,
  });
  const headers = signalsById(result)["infrastructure.headers"];
  assert.equal(headers.status, "unknown");
  assert.equal(headers.value, null);
  assert.equal(headers.reasonCode, "security_headers_unobserved");
}

// TLS inferior a 1.2 o certificado no autorizado falla.
{
  const weak = await probeProductionAudit({
    baseUrl: BASE_URL,
    fetchImpl: fakeFetch(),
    tlsProbe: async () => ({ authorized: true, protocol: "TLSv1.1" }),
  });
  assert.equal(signalsById(weak)["infrastructure.tls"].status, "fail");
  const untrusted = await probeProductionAudit({
    baseUrl: BASE_URL,
    fetchImpl: fakeFetch(),
    tlsProbe: async () => ({ authorized: false, protocol: "TLSv1.3" }),
  });
  assert.equal(
    signalsById(untrusted)["infrastructure.tls"].reasonCode,
    "infrastructure_transport_incomplete",
  );
}

// Si la ruta interna de auditoría responde 200, la superficie no está restringida.
{
  const result = await probeProductionAudit({
    baseUrl: BASE_URL,
    fetchImpl: fakeFetch({
      "/api/audit/infrastructure": () =>
        new Response("{}", { status: 200, headers: JSON_HEADERS }),
    }),
    tlsProbe: async () => TLS_OK,
  });
  assert.equal(signalsById(result)["infrastructure.network"].status, "fail");
}

// Un fallo del sondeo de auth se declara `unknown` sin afirmar cumplimiento.
{
  const result = await probeProductionAudit({
    baseUrl: BASE_URL,
    fetchImpl: fakeFetch({ throwOn: /^\/audit\// }),
    tlsProbe: async () => TLS_OK,
  });
  assert.notEqual(result.auth[0].status, "pass");
}

console.log("probe-production-audit: todas las pruebas pasan");
