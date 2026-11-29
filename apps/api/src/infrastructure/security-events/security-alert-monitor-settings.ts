import { isEmailAddress } from "../validation/email-address";

const ALERT_RECIPIENT_SETTING = "SECURITY_ALERT_RECIPIENT";
const SMTP_SETTING_NAMES = [
  "MAIL_SMTP_HOST",
  "MAIL_SMTP_PORT",
  "MAIL_USERNAME",
  "MAIL_PASSWORD",
  "MAIL_FROM_ADDRESS",
] as const;
const SMTP_PORT_MIN = 1;
const SMTP_PORT_MAX = 65_535;
const SETTINGS_ERROR = "Security alert monitor settings are invalid.";

export type SecurityAlertMonitorSettings = {
  recipient: string;
  smtp: Record<(typeof SMTP_SETTING_NAMES)[number], string>;
};

export function parseSecurityAlertMonitorSettings(
  recipientSettings: string,
  smtpSettings: string,
): SecurityAlertMonitorSettings {
  const recipientValues = readAllowedSettings(recipientSettings, [
    ALERT_RECIPIENT_SETTING,
  ]);
  const smtpValues = readAllowedSettings(smtpSettings, SMTP_SETTING_NAMES);
  const recipient = recipientValues.get(ALERT_RECIPIENT_SETTING);
  const smtp = Object.fromEntries(
    SMTP_SETTING_NAMES.map((name) => [name, smtpValues.get(name)]),
  ) as Record<(typeof SMTP_SETTING_NAMES)[number], string | undefined>;
  const port = Number(smtp.MAIL_SMTP_PORT);

  if (
    !recipient ||
    !isEmailAddress(recipient) ||
    SMTP_SETTING_NAMES.some((name) => !smtp[name]) ||
    !Number.isInteger(port) ||
    port < SMTP_PORT_MIN ||
    port > SMTP_PORT_MAX ||
    !isEmailAddress(smtp.MAIL_FROM_ADDRESS ?? "")
  ) {
    throw new TypeError(SETTINGS_ERROR);
  }

  return {
    recipient,
    smtp: smtp as Record<(typeof SMTP_SETTING_NAMES)[number], string>,
  };
}

function readAllowedSettings(
  contents: string,
  allowedNames: readonly string[],
): Map<string, string> {
  const settings = new Map<string, string>();
  for (const line of contents.split(/\r?\n/u)) {
    if (!line || line.startsWith("#")) continue;
    const separator = line.indexOf("=");
    if (separator < 1) throw new TypeError(SETTINGS_ERROR);
    const name = line.slice(0, separator);
    const value = line.slice(separator + 1);
    if (!allowedNames.includes(name) || settings.has(name) || !value) {
      throw new TypeError(SETTINGS_ERROR);
    }
    settings.set(name, value);
  }
  return settings;
}
