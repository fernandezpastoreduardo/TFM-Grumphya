import { randomUUID } from "node:crypto";
import { emitSecurityEvent } from "./security-event";

const PIPELINE_HEARTBEAT_TYPE = "pipeline_health";
const PIPELINE_HEARTBEAT_SEVERITY = "low";
const PIPELINE_HEARTBEAT_RESULT = "success";
const PIPELINE_HEARTBEAT_ROUTE = "/system/host";
const PIPELINE_HEARTBEAT_ACTOR = "service";

type EventEmitter = (input: unknown) => unknown;
type RequestIdGenerator = () => string;
type TimestampGenerator = () => string;

export function createSecurityPipelineHeartbeat(
  emit: EventEmitter = emitSecurityEvent,
  createRequestId: RequestIdGenerator = randomUUID,
  timestampUtc: TimestampGenerator = () => new Date().toISOString(),
): () => void {
  return () => {
    emit({
      type: PIPELINE_HEARTBEAT_TYPE,
      severity: PIPELINE_HEARTBEAT_SEVERITY,
      result: PIPELINE_HEARTBEAT_RESULT,
      route: PIPELINE_HEARTBEAT_ROUTE,
      actorClass: PIPELINE_HEARTBEAT_ACTOR,
      timestampUtc: timestampUtc(),
      requestId: createRequestId(),
    });
  };
}
