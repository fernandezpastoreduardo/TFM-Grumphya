import { describe, expect, it } from "vitest";
import type { SecurityAlertTransition } from "./security-alert-rules";
import { buildSecurityAlertMailMessage } from "./security-alert-notification";

const ALERT_RECIPIENT = "security@example.test";
const RELEASE_SHA = "a".repeat(40);
const ALERT: SecurityAlertTransition = {
  ruleCode: "DATABASE_NEW_ORIGIN",
  state: "triggered",
  severity: "high",
  timestampUtc: "2026-11-28T12:00:00.000Z",
  windowMinutes: 1,
};
const PRIVATE_CANARY = "PRIVATE-CANARY-SHOULD-NEVER-REACH-EMAIL";

describe("security alert notification", () => {
  it("builds an email containing only the approved alert metadata", () => {
    const message = buildSecurityAlertMailMessage(
      ALERT_RECIPIENT,
      RELEASE_SHA,
      ALERT,
    );

    expect(message.to).toBe(ALERT_RECIPIENT);
    expect(message.subject).toBe("[Grumphya] DATABASE_NEW_ORIGIN triggered");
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

    expect(message.subject).toBe(`[Grumphya] ${ruleCode} triggered`);
    expect(message.text).toContain(`Código: ${ruleCode}`);
    expect(JSON.stringify(message)).not.toContain(PRIVATE_CANARY);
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
