import { randomUUID } from "node:crypto";
import { mapSecurityAlertEvidence } from "./security-alert-evidence-mapper";
import type { SecurityAlertMailDestination } from "./security-alert-notification";
import type { SecurityAlertEvidenceStore } from "./security-alert-evidence-store";
import type { SecurityEvent } from "./security-event";
import type { SecurityAlertTransition } from "./security-alert-rules";

const MAX_PERSISTED_CORRELATED_EVENTS = 20;

export type SecurityAlertDeliveryOptions = {
  store: SecurityAlertEvidenceStore;
  releaseSha: string;
  sendNotification: (
    transition: SecurityAlertTransition,
    alertId: string,
    evidenceAvailable: boolean,
    egressDestination?: SecurityAlertMailDestination,
  ) => Promise<void>;
  reportPersistenceFailure: () => void;
  reportDeliveryFailure: () => void;
  createEventId?: () => string;
};

export function createSecurityAlertDelivery(
  options: SecurityAlertDeliveryOptions,
): { deliver: (transition: SecurityAlertTransition) => Promise<void> } {
  const currentAlertIdsByRule = new Map<string, string>();
  const queue = new Map<string, Promise<void>>();
  const createEventId = options.createEventId ?? randomUUID;

  function deliver(transition: SecurityAlertTransition): Promise<void> {
    return enqueue(queue, transition.ruleCode, () =>
      persistAndNotify(transition),
    );
  }

  async function persistAndNotify(
    transition: SecurityAlertTransition,
  ): Promise<void> {
    const events = getEvidenceEvents(transition);
    const anchorEvent = transition.event ?? events[0];
    const anchorEventId = anchorEvent?.requestId ?? createEventId();
    const stableAlertId = `SEC-${anchorEventId.toUpperCase()}`;
    const fallbackAlertId =
      transition.state === "resolved"
        ? (currentAlertIdsByRule.get(transition.ruleCode) ?? stableAlertId)
        : stableAlertId;
    try {
      const orderedEvents = getBoundedEvidenceEvents(events, anchorEvent);
      const context = {
        eventCount: transition.eventCount,
        authenticationCategories: transition.authenticationCategories,
        lastHeartbeatUtc: transition.lastHeartbeatUtc,
      };
      const anchorTimestamp =
        anchorEvent?.timestampUtc ?? transition.timestampUtc;
      const anchorEvidence = mapSecurityAlertEvidence(
        transition.ruleCode,
        anchorEvent,
        context,
      );
      const egressDestination =
        anchorEvidence.type === "egress_destination" &&
        anchorEvidence.reasonCode === "destination_not_allowlisted" &&
        anchorEvidence.destinationIp !== null &&
        anchorEvidence.destinationPort !== null
          ? {
              project: anchorEvidence.project,
              service: anchorEvidence.service,
              destinationIp: anchorEvidence.destinationIp,
              destinationPort: anchorEvidence.destinationPort,
              protocol: anchorEvidence.protocol,
              connectionCount: anchorEvidence.connectionCount,
              outboundBytes: anchorEvidence.outboundBytes,
              byteMeasurement: anchorEvidence.byteMeasurement,
              evidenceTruncated: anchorEvidence.evidenceTruncated,
            }
          : undefined;

      if (transition.evidenceOnly) {
        const alertId = currentAlertIdsByRule.get(transition.ruleCode);
        if (!alertId) {
          options.reportPersistenceFailure();
          return;
        }
        for (const event of orderedEvents) {
          await appendEvent(alertId, transition, event, context);
        }
        await options.store.pruneExpired();
        return;
      }

      const existingAlertId =
        transition.state === "resolved"
          ? currentAlertIdsByRule.get(transition.ruleCode)
          : undefined;
      if (existingAlertId && anchorEvent) {
        const anchorAppend = await appendEvent(
          existingAlertId,
          transition,
          anchorEvent,
          context,
        );
        for (const event of orderedEvents.slice(1)) {
          await appendEvent(existingAlertId, transition, event, context);
        }
        if (anchorAppend.duplicate) return;
        await options.store.pruneExpired();
        currentAlertIdsByRule.delete(transition.ruleCode);
        await notify(existingAlertId, transition, egressDestination);
        return;
      }

      await options.store.pruneExpired();
      const appended = await options.store.appendAlert({
        alertId: stableAlertId,
        eventId: anchorEventId,
        ruleCode: transition.ruleCode,
        state: transition.state,
        severity: transition.severity,
        observedAtUtc: anchorTimestamp,
        windowMinutes: transition.windowMinutes,
        releaseSha: options.releaseSha,
        evidence: anchorEvidence,
        ...(anchorEvent?.requestContext
          ? { requestContext: anchorEvent.requestContext }
          : {}),
      });
      if (transition.state === "resolved") {
        currentAlertIdsByRule.delete(transition.ruleCode);
      } else {
        currentAlertIdsByRule.set(transition.ruleCode, appended.alertId);
      }
      for (const event of orderedEvents.slice(1)) {
        await appendEvent(appended.alertId, transition, event, context);
      }
      if (appended.duplicate) return;
      await notify(appended.alertId, transition, egressDestination);
    } catch {
      options.reportPersistenceFailure();
      if (!transition.evidenceOnly) {
        try {
          await options.sendNotification(
            transition,
            fallbackAlertId,
            false,
            getTransitionEgressDestination(transition),
          );
        } catch {
          options.reportDeliveryFailure();
        }
      }
    }
  }

  async function appendEvent(
    alertId: string,
    transition: SecurityAlertTransition,
    event: SecurityEvent,
    context: {
      eventCount?: number;
      authenticationCategories?: SecurityAlertTransition["authenticationCategories"];
      lastHeartbeatUtc?: string | null;
    },
  ) {
    return options.store.appendEvidence(
      alertId,
      event.requestId,
      event.timestampUtc,
      mapSecurityAlertEvidence(transition.ruleCode, event, context),
      {
        state: transition.state,
        severity: transition.severity,
        windowMinutes: transition.windowMinutes,
        releaseSha: options.releaseSha,
      },
      event.requestContext,
    );
  }

  async function notify(
    alertId: string,
    transition: SecurityAlertTransition,
    egressDestination: SecurityAlertMailDestination | undefined,
  ): Promise<void> {
    try {
      await options.sendNotification(
        transition,
        alertId,
        true,
        egressDestination,
      );
    } catch {
      try {
        await options.store.recordNotification(alertId, "failed");
      } catch {
        options.reportPersistenceFailure();
      }
      options.reportDeliveryFailure();
      return;
    }
    try {
      await options.store.recordNotification(alertId, "submitted");
    } catch {
      options.reportPersistenceFailure();
    }
  }

  return { deliver };
}

function getTransitionEgressDestination(
  transition: SecurityAlertTransition,
): SecurityAlertMailDestination | undefined {
  const event = transition.event ?? transition.correlatedEvents?.[0];
  const evidence = event?.egressEvidence;
  if (
    transition.ruleCode !== "EGRESS_NEW_DESTINATION" ||
    evidence?.ruleCode !== "EGRESS_NEW_DESTINATION"
  ) {
    return undefined;
  }
  return {
    project: evidence.project,
    service: evidence.service,
    destinationIp: evidence.destinationAddress,
    destinationPort: evidence.destinationPort,
    protocol: evidence.protocol,
    connectionCount: evidence.connectionCount,
    outboundBytes: evidence.outboundBytes,
    byteMeasurement: evidence.byteMeasurement,
    evidenceTruncated: evidence.evidenceTruncated,
  };
}

function getEvidenceEvents(
  transition: SecurityAlertTransition,
): SecurityEvent[] {
  const events =
    transition.correlatedEvents ?? (transition.event ? [transition.event] : []);
  const uniqueEvents = new Map<string, SecurityEvent>();
  for (const event of events) uniqueEvents.set(event.requestId, event);
  return [...uniqueEvents.values()];
}

function getBoundedEvidenceEvents(
  events: SecurityEvent[],
  anchorEvent: SecurityEvent | undefined,
): SecurityEvent[] {
  const recentEvents = [...events]
    .filter((event) => event.requestId !== anchorEvent?.requestId)
    .sort((left, right) => left.timestampUtc.localeCompare(right.timestampUtc))
    .slice(-(MAX_PERSISTED_CORRELATED_EVENTS - (anchorEvent ? 1 : 0)));
  return anchorEvent ? [anchorEvent, ...recentEvents] : recentEvents;
}

function enqueue(
  queue: Map<string, Promise<void>>,
  ruleCode: string,
  operation: () => Promise<void>,
): Promise<void> {
  const previous = queue.get(ruleCode) ?? Promise.resolve();
  const current = previous.then(operation, operation);
  queue.set(ruleCode, current);
  const clearQueue = () => {
    if (queue.get(ruleCode) === current) queue.delete(ruleCode);
  };
  void current.then(clearQueue, clearQueue);
  return current;
}
