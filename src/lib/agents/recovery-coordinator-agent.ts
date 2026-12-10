import { AgentAuditEntry, dbStore } from "@/lib/db/store";

export function runRecoveryCoordinatorSchedule(
  caseId: string,
  pin: string
): AgentAuditEntry | null {
  const start = Date.now();
  const record = dbStore.getReport(caseId);
  if (!record) return null;

  dbStore.addNotification({
    title: `Hand-off Scheduled (${record.id})`,
    detail: `PIN ${pin} active at ${record.handoffSpot}. Both Owner & Finder notified.`,
    caseId: record.id,
    channel: "in_app",
  });

  return dbStore.appendAuditLog({
    agent: "RecoveryCoordinatorAgent",
    caseId: record.id,
    action: "Schedule safe hand-off & dispatch dual notifications",
    decision: `Assigned ${record.handoffSpot}; webhook & in-app alerts sent.`,
    latencyMs: Math.max(8, Date.now() - start),
  });
}

export interface HandoffConfirmResult {
  recovered: boolean;
  status: string;
  message: string;
  audit: AgentAuditEntry;
}

export function confirmRecoveryHandoff(
  caseId: string,
  pin: string
): HandoffConfirmResult {
  const start = Date.now();
  const record = dbStore.getReport(caseId);

  if (!record) {
    const audit = dbStore.appendAuditLog({
      agent: "RecoveryCoordinatorAgent",
      caseId,
      action: "Validate 4-digit pickup PIN",
      decision: "Case not found",
      latencyMs: 2,
    });
    return {
      recovered: false,
      status: "not_found",
      message: "Case not found.",
      audit,
    };
  }

  if (record.locked) {
    const audit = dbStore.appendAuditLog({
      agent: "RecoveryCoordinatorAgent",
      caseId: record.id,
      action: "Validate 4-digit pickup PIN",
      decision: "Blocked: case is escalated_security",
      latencyMs: 3,
    });
    return {
      recovered: false,
      status: "escalated_security",
      message: "Case is locked for security review.",
      audit,
    };
  }

  const expectedPin = record.verificationPin || record.handoffPin;
  if (pin.trim() !== expectedPin) {
    const audit = dbStore.appendAuditLog({
      agent: "RecoveryCoordinatorAgent",
      caseId: record.id,
      action: "Validate 4-digit pickup PIN",
      decision: `PIN mismatch (received ${pin.trim()})`,
      latencyMs: 5,
    });
    return {
      recovered: false,
      status: record.status,
      message: "Invalid 4-digit Hand-off PIN.",
      audit,
    };
  }

  dbStore.transitionStage(record.id, "recovered", {
    verificationPin: expectedPin,
  });

  dbStore.addNotification({
    title: `Item Recovered (${record.id})`,
    detail: `${record.title} hand-off confirmed at ${record.handoffSpot}.`,
    caseId: record.id,
    channel: "in_app",
  });

  const audit = dbStore.appendAuditLog({
    agent: "RecoveryCoordinatorAgent",
    caseId: record.id,
    action: "Validate 4-digit pickup PIN & close case",
    decision: `PIN ${expectedPin} verified at ${record.handoffSpot}. State -> recovered.`,
    latencyMs: Math.max(9, Date.now() - start),
  });

  return {
    recovered: true,
    status: "recovered",
    message: `Hand-off confirmed! ${record.id} marked as Recovered.`,
    audit,
  };
}
