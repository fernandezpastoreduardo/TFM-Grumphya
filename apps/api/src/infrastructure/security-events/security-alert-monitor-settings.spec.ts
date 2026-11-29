import { describe, expect, it } from "vitest";
import { parseSecurityAlertMonitorSettings } from "./security-alert-monitor-settings";

const ALERT_SETTINGS = "SECURITY_ALERT_RECIPIENT=security@example.test\n";
const SMTP_SETTINGS = [
  "MAIL_SMTP_HOST=smtp.example.test",
  "MAIL_SMTP_PORT=587",
  "MAIL_USERNAME=alert-sender",
  "MAIL_PASSWORD=synthetic-smtp-password",
  "MAIL_FROM_ADDRESS=alerts@example.test",
].join("\n");
const PRIVATE_CANARY = "OPENAI_API_KEY=PRIVATE-API-CANARY";

describe("security alert monitor settings", () => {
  it("loads only the security recipient and SMTP transport settings", () => {
    expect(
      parseSecurityAlertMonitorSettings(ALERT_SETTINGS, SMTP_SETTINGS),
    ).toEqual({
      recipient: "security@example.test",
      smtp: {
        MAIL_SMTP_HOST: "smtp.example.test",
        MAIL_SMTP_PORT: "587",
        MAIL_USERNAME: "alert-sender",
        MAIL_PASSWORD: "synthetic-smtp-password",
        MAIL_FROM_ADDRESS: "alerts@example.test",
      },
    });
  });

  it("rejects API secrets in either monitor configuration file", () => {
    expect(() =>
      parseSecurityAlertMonitorSettings(
        `${ALERT_SETTINGS}${PRIVATE_CANARY}`,
        SMTP_SETTINGS,
      ),
    ).toThrow("Security alert monitor settings are invalid.");
    expect(() =>
      parseSecurityAlertMonitorSettings(
        ALERT_SETTINGS,
        `${SMTP_SETTINGS}\nACCESS_TOKEN_SECRET=${PRIVATE_CANARY}`,
      ),
    ).toThrow("Security alert monitor settings are invalid.");
  });

  it.each([
    ["SECURITY_ALERT_RECIPIENT=not-an-email", SMTP_SETTINGS],
    [
      "SECURITY_ALERT_RECIPIENT=a@example.test\nSECURITY_ALERT_RECIPIENT=b@example.test",
      SMTP_SETTINGS,
    ],
    [
      ALERT_SETTINGS,
      SMTP_SETTINGS.replace("MAIL_SMTP_PORT=587", "MAIL_SMTP_PORT=nope"),
    ],
  ])(
    "rejects malformed or duplicate settings",
    (recipientSettings, mailSettings) => {
      expect(() =>
        parseSecurityAlertMonitorSettings(recipientSettings, mailSettings),
      ).toThrow("Security alert monitor settings are invalid.");
    },
  );
});
