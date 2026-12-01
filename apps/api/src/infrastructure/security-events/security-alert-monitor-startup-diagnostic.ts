export const SECURITY_ALERT_MONITOR_STARTUP_STAGES = [
  "settings",
  "release_identity",
  "mail_service",
  "host_event_key",
  "evidence_setup",
  "evidence_verify",
  "evidence_prune",
  "delivery_setup",
  "monitor_setup",
  "filesystem_observer_setup",
  "udp_configuration",
  "authenticated_listener",
  "event_listener",
  "filesystem_observer_check",
] as const;

export type SecurityAlertMonitorStartupStage =
  (typeof SECURITY_ALERT_MONITOR_STARTUP_STAGES)[number];

const STARTUP_FAILURE_PREFIX = "SECURITY_ALERT_MONITOR_START_FAILED";

export function formatSecurityAlertMonitorStartFailure(
  stage: SecurityAlertMonitorStartupStage,
): string {
  return `${STARTUP_FAILURE_PREFIX} stage=${stage}\n`;
}
