import { describe, expect, it } from "vitest";
import {
  formatSecurityAlertMonitorStartFailure,
  SECURITY_ALERT_MONITOR_STARTUP_STAGES,
} from "./security-alert-monitor-startup-diagnostic";

describe("formatSecurityAlertMonitorStartFailure", () => {
  it("reports only the allowlisted startup stage", () => {
    const output = formatSecurityAlertMonitorStartFailure("evidence_verify");

    expect(output).toBe(
      "SECURITY_ALERT_MONITOR_START_FAILED stage=evidence_verify\n",
    );
    expect(SECURITY_ALERT_MONITOR_STARTUP_STAGES).toContain("evidence_verify");
    expect(output).not.toContain("secret");
    expect(output).not.toContain("Error:");
  });
});
