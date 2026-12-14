import { useEffect, useState } from "react";
import { authenticatedFetch } from "../../../infrastructure/auth/session";
import { getApplicationErrorLabel } from "../application-error-labels";

type ApplicationErrorDetail = {
  id: string;
  code: string;
  statusCode: number;
  occurredAt: string;
  diagnosticCode: string | null;
  context: null;
  requestContext: ApplicationErrorRequestContext | null;
};

type ApplicationErrorRequestContext = {
  route: string;
  method: string;
  actorClass: "anonymous" | "account" | "admin";
  clientClass: "crawler" | "monitor" | "browser" | "automation" | "unknown";
  sourceClass: "loopback" | "non_loopback" | "unknown";
  requestId: string | null;
};

type DetailState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; detail: ApplicationErrorDetail };

const ERROR_DETAIL_ERROR = "No se ha podido cargar el detalle de este error.";
const ERROR_EVENT_ID_PATTERN = /^[1-9]\d{0,18}$/u;
const ERROR_CODE_PATTERN = /^[A-Z0-9_]{1,100}$/u;
const DIAGNOSTIC_CODE_PATTERN = /^[a-z][a-z0-9_]{0,99}$/u;
const REQUEST_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const REQUEST_ROUTE_PATTERN = /^\/api\/[-a-zA-Z0-9_{}/]{1,95}$/u;
const REQUEST_METHOD_PATTERN = /^[A-Z]{1,16}$/u;
const ACTOR_CLASSES = ["anonymous", "account", "admin"] as const;
const CLIENT_CLASSES = [
  "crawler",
  "monitor",
  "browser",
  "automation",
  "unknown",
] as const;
const SOURCE_CLASSES = ["loopback", "non_loopback", "unknown"] as const;
const ERROR_DETAIL_ENDPOINT = "/api/admin/application-errors/";
const EUROPEAN_DATE = new Intl.DateTimeFormat("es-ES", {
  dateStyle: "long",
  timeStyle: "short",
  timeZone: "Europe/Madrid",
});
const ACTOR_CLASS_LABELS: Record<
  ApplicationErrorRequestContext["actorClass"],
  string
> = {
  anonymous: "Anónimo",
  account: "Cuenta autenticada",
  admin: "Administrador",
};
const CLIENT_CLASS_LABELS: Record<
  ApplicationErrorRequestContext["clientClass"],
  string
> = {
  crawler: "Crawler o bot",
  monitor: "Monitor conocido",
  browser: "Navegador",
  automation: "Cliente automatizado",
  unknown: "Desconocido",
};
const SOURCE_CLASS_LABELS: Record<
  ApplicationErrorRequestContext["sourceClass"],
  string
> = {
  loopback: "Local (loopback)",
  non_loopback: "No local (IP no almacenada)",
  unknown: "Desconocido",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isOneOf<Value extends string>(
  value: unknown,
  values: readonly Value[],
): value is Value {
  return typeof value === "string" && values.includes(value as Value);
}

function parseRequestContext(
  value: unknown,
): ApplicationErrorRequestContext | null | undefined {
  if (value === null) return null;
  if (!isRecord(value)) return undefined;
  if (
    Object.keys(value).length !== 6 ||
    typeof value.route !== "string" ||
    !REQUEST_ROUTE_PATTERN.test(value.route) ||
    typeof value.method !== "string" ||
    !REQUEST_METHOD_PATTERN.test(value.method) ||
    !isOneOf(value.actorClass, ACTOR_CLASSES) ||
    !isOneOf(value.clientClass, CLIENT_CLASSES) ||
    !isOneOf(value.sourceClass, SOURCE_CLASSES) ||
    (value.requestId !== null &&
      (typeof value.requestId !== "string" ||
        !REQUEST_ID_PATTERN.test(value.requestId)))
  ) {
    return undefined;
  }
  return {
    route: value.route,
    method: value.method,
    actorClass: value.actorClass,
    clientClass: value.clientClass,
    sourceClass: value.sourceClass,
    requestId: value.requestId,
  };
}

function parseApplicationErrorDetail(
  value: unknown,
  expectedId: string,
): ApplicationErrorDetail | null {
  if (!isRecord(value)) return null;
  const requestContext = parseRequestContext(value.requestContext);
  if (
    value.id !== expectedId ||
    typeof value.code !== "string" ||
    !ERROR_CODE_PATTERN.test(value.code) ||
    typeof value.statusCode !== "number" ||
    !Number.isInteger(value.statusCode) ||
    value.statusCode < 500 ||
    value.statusCode > 599 ||
    typeof value.occurredAt !== "string" ||
    !Number.isFinite(Date.parse(value.occurredAt)) ||
    (value.diagnosticCode !== null &&
      (typeof value.diagnosticCode !== "string" ||
        !DIAGNOSTIC_CODE_PATTERN.test(value.diagnosticCode))) ||
    requestContext === undefined
  ) {
    return null;
  }
  return {
    id: value.id,
    code: value.code,
    statusCode: value.statusCode,
    occurredAt: value.occurredAt,
    diagnosticCode: value.diagnosticCode,
    context: null,
    requestContext,
  };
}

export function AdminErrorDetail({ eventId }: { eventId: string }) {
  const [state, setState] = useState<DetailState>({ status: "loading" });

  useEffect(() => {
    let active = true;
    if (!ERROR_EVENT_ID_PATTERN.test(eventId)) {
      setState({ status: "error" });
      return () => {
        active = false;
      };
    }
    authenticatedFetch(`${ERROR_DETAIL_ENDPOINT}${encodeURIComponent(eventId)}`)
      .then(async (response) => {
        if (!response.ok) throw new Error(ERROR_DETAIL_ERROR);
        const detail = parseApplicationErrorDetail(
          await response.json(),
          eventId,
        );
        if (!detail) throw new Error(ERROR_DETAIL_ERROR);
        if (active) setState({ status: "ready", detail });
      })
      .catch(() => {
        if (active) setState({ status: "error" });
      });
    return () => {
      active = false;
    };
  }, [eventId]);

  if (state.status === "loading") {
    return <p role="status">Cargando el detalle del error…</p>;
  }
  if (state.status === "error") {
    return (
      <section className="admin-dashboard-card" role="alert">
        <h2>Error no disponible</h2>
        <p>{ERROR_DETAIL_ERROR}</p>
        <a href="/panel-control">Volver al panel de control</a>
      </section>
    );
  }

  const { detail } = state;
  return (
    <article className="admin-dashboard-card admin-error-detail">
      <a href="/panel-control">Volver al panel de control</a>
      <h2>{getApplicationErrorLabel(detail.code, detail.diagnosticCode)}</h2>
      <dl>
        <div>
          <dt>Fecha y hora</dt>
          <dd>
            <time dateTime={detail.occurredAt}>
              {EUROPEAN_DATE.format(new Date(detail.occurredAt))}
            </time>
          </dd>
        </div>
        <div>
          <dt>Estado HTTP</dt>
          <dd>{detail.statusCode}</dd>
        </div>
        <div>
          <dt>Caso de uso</dt>
          <dd>No identificado</dd>
        </div>
        {detail.diagnosticCode && (
          <div>
            <dt>Diagnóstico interno</dt>
            <dd>
              <code>{detail.diagnosticCode}</code>
            </dd>
          </div>
        )}
        {detail.requestContext && (
          <>
            <div>
              <dt>Ruta</dt>
              <dd>
                <code>{detail.requestContext.route}</code>
              </dd>
            </div>
            <div>
              <dt>Método</dt>
              <dd>{detail.requestContext.method}</dd>
            </div>
            <div>
              <dt>Actor</dt>
              <dd>{ACTOR_CLASS_LABELS[detail.requestContext.actorClass]}</dd>
            </div>
            <div>
              <dt>Cliente estimado</dt>
              <dd>{CLIENT_CLASS_LABELS[detail.requestContext.clientClass]}</dd>
            </div>
            <div>
              <dt>Origen</dt>
              <dd>{SOURCE_CLASS_LABELS[detail.requestContext.sourceClass]}</dd>
            </div>
            {detail.requestContext.requestId && (
              <div>
                <dt>ID de petición</dt>
                <dd>
                  <code>{detail.requestContext.requestId}</code>
                </dd>
              </div>
            )}
          </>
        )}
      </dl>
      <p>
        El detalle no incluye texto enviado por usuarios, IP ni User-Agent sin
        procesar. La clase de cliente se infiere de la cabecera declarada y
        puede falsificarse.
      </p>
    </article>
  );
}
