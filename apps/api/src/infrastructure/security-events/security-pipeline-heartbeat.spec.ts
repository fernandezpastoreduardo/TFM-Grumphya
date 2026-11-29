import { describe, expect, it, vi } from "vitest";
import { createSecurityPipelineHeartbeat } from "./security-pipeline-heartbeat";

const HEARTBEAT_REQUEST_ID = "b7c659d4-d74e-4cc9-b57a-bc57fc25dcb7";
const HEARTBEAT_TIME = "2026-11-28T12:00:00.000Z";

describe("security pipeline heartbeat", () => {
  it("emits only an allowlisted service health event", () => {
    const emit = vi.fn();
    const heartbeat = createSecurityPipelineHeartbeat(
      emit,
      () => HEARTBEAT_REQUEST_ID,
      () => HEARTBEAT_TIME,
    );

    heartbeat();

    expect(emit).toHaveBeenCalledWith({
      type: "pipeline_health",
      severity: "low",
      result: "success",
      route: "/system/host",
      actorClass: "service",
      timestampUtc: HEARTBEAT_TIME,
      requestId: HEARTBEAT_REQUEST_ID,
    });
  });
});
