import { describe, expect, it } from "vitest";
import type { SecurityAlertTransition } from "./security-alert-rules";
import { buildSecurityAlertMailMessage } from "./security-alert-notification";

const ALERT_RECIPIENT = "security@example.test";
const RELEASE_SHA = "a".repeat(40);
const ALERT_ID = "SEC-11AA22BB-33CC-44DD-8EE1-1234567890AB";
const ALERT: SecurityAlertTransition = {
  ruleCode: "DATABASE_NEW_ORIGIN",
  state: "triggered",
  severity: "high",
  timestampUtc: "2026-11-28T12:00:00.000Z",
  windowMinutes: 1,
};
const PRIVATE_CANARY = "PRIVATE-CANARY-SHOULD-NEVER-REACH-EMAIL";
const EGRESS_DESTINATION = {
  project: "grumphya",
  service: "api",
  destinationIp: "203.0.113.8",
  destinationPort: 443,
  protocol: "tcp" as const,
  connectionCount: 3,
  outboundBytes: 1200,
  byteMeasurement: "measured" as const,
  evidenceTruncated: false,
};

describe("security alert notification", () => {
  it("builds an email containing only the approved alert metadata", () => {
    const message = buildSecurityAlertMailMessage(
      ALERT_RECIPIENT,
      RELEASE_SHA,
      ALERT,
      { alertId: ALERT_ID, evidenceAvailable: true },
    );

    expect(message.to).toBe(ALERT_RECIPIENT);
    expect(message.subject).toContain("triggered");
    expect(message.subject).toContain("Grumphya");
    expect(message.text).toContain(`Identificador: ${ALERT_ID}`);
    expect(message.text).toContain("Hora local:");
    expect(message.text).toContain("(Europe/Madrid)");
    expect(message.text).toContain("Evidencia interna: disponible");
    expect(message.text).toContain(
      `docker exec --user node grumphya-security-monitor-1 node apps/api/dist/infrastructure/security-events/security-alert-evidence.cli.js show ${ALERT_ID}`,
    );
    expect(message.text).toContain("Severidad: high");
    expect(message.text).toContain("Ventana: 1 minuto");
    expect(message.text).toContain(`Release SHA: ${RELEASE_SHA}`);
    expect(Object.keys(message).sort()).toEqual(
      ["html", "subject", "text", "to"].sort(),
    );
    expect(JSON.stringify(message)).not.toContain(PRIVATE_CANARY);
  });

  it.each([
    "EGRESS_NEW_DESTINATION",
    "EGRESS_VOLUME_HIGH",
    "EGRESS_OBSERVER_MISSING",
  ] as const)("renders the generic %s alert code", (ruleCode) => {
    const message = buildSecurityAlertMailMessage(
      ALERT_RECIPIENT,
      RELEASE_SHA,
      { ...ALERT, ruleCode },
    );

    expect(message.subject).toContain("triggered");
    expect(message.text).toContain(`Código: ${ruleCode}`);
    expect(JSON.stringify(message)).not.toContain(PRIVATE_CANARY);
  });

  it("includes validated destination details only for a new egress destination", () => {
    const message = buildSecurityAlertMailMessage(
      ALERT_RECIPIENT,
      RELEASE_SHA,
      { ...ALERT, ruleCode: "EGRESS_NEW_DESTINATION" },
      {
        alertId: ALERT_ID,
        evidenceAvailable: true,
        egressDestination: EGRESS_DESTINATION,
      },
    );

    expect(message.text).toContain("Destino observado: 203.0.113.8:443 (TCP)");
    expect(message.text).toContain("Proyecto y servicio: grumphya/api");
    expect(message.text).toContain("Conexiones observadas: 3");
    expect(message.text).toContain("Bytes salientes: 1200 bytes");
    expect(message.text).toContain(
      "Dominio: no determinado por la IP; no se ha inferido mediante DNS inverso.",
    );
    expect(message.text).toContain(
      "no comprueba por sí sola la lista de servicios declarados en la política de privacidad.",
    );
  });

  it.each([
    { ...EGRESS_DESTINATION, destinationIp: "invalid-ip" },
    { ...EGRESS_DESTINATION, extra: "unexpected" },
  ])("rejects malformed egress destination context", (egressDestination) => {
    expect(() =>
      buildSecurityAlertMailMessage(
        ALERT_RECIPIENT,
        RELEASE_SHA,
        { ...ALERT, ruleCode: "EGRESS_NEW_DESTINATION" },
        { alertId: ALERT_ID, evidenceAvailable: true, egressDestination },
      ),
    ).toThrow(TypeError);
  });

  it("does not render a destination for non-egress alerts", () => {
    const message = buildSecurityAlertMailMessage(
      ALERT_RECIPIENT,
      RELEASE_SHA,
      ALERT,
      { alertId: ALERT_ID, evidenceAvailable: true },
    );

    expect(message.text).not.toContain("Destino observado:");
    expect(message.text).not.toContain("203.0.113.8");
  });

  it.each([
    { ...ALERT, requestId: PRIVATE_CANARY },
    { ...ALERT, ruleCode: PRIVATE_CANARY },
    { ...ALERT, timestampUtc: `${ALERT.timestampUtc}\r\n${PRIVATE_CANARY}` },
    { ...ALERT, severity: PRIVATE_CANARY },
  ])(
    "rejects arbitrary alert data without copying it into an error",
    (input) => {
      try {
        buildSecurityAlertMailMessage(ALERT_RECIPIENT, RELEASE_SHA, input);
        throw new Error("Expected invalid alert to be rejected.");
      } catch (error) {
        expect(error).toBeInstanceOf(TypeError);
        expect(String(error)).not.toContain(PRIVATE_CANARY);
      }
    },
  );

  it("rejects invalid recipient and release identity", () => {
    expect(() =>
      buildSecurityAlertMailMessage("invalid", RELEASE_SHA, ALERT),
    ).toThrow(TypeError);
    expect(() =>
      buildSecurityAlertMailMessage(ALERT_RECIPIENT, "local", ALERT),
    ).toThrow(TypeError);
  });

  it("renders an HTML-safe representation", () => {
    const message = buildSecurityAlertMailMessage(
      ALERT_RECIPIENT,
      RELEASE_SHA,
      ALERT,
    );

    expect(message.html).toContain("DATABASE_NEW_ORIGIN");
    expect(message.html).not.toContain("<script>");
  });

  it("does not claim evidence persistence without a confirmed journal result", () => {
    const message = buildSecurityAlertMailMessage(
      ALERT_RECIPIENT,
      RELEASE_SHA,
      ALERT,
      { alertId: ALERT_ID, evidenceAvailable: false },
    );

    expect(message.text).toContain("Evidencia interna: no confirmada");
    expect(message.text).toContain("no hay un registro persistido confirmado");
    expect(message.text).toContain("Estado degradado");
  });

  it("does not mutate the input alert", () => {
    const alert = { ...ALERT };
    const original = { ...alert };
    const message = buildSecurityAlertMailMessage(
      ALERT_RECIPIENT,
      RELEASE_SHA,
      alert,
    );

    expect(alert).toEqual(original);
    expect(message).not.toBe(alert);
  });
});
