import {
  generateOwnershipQuiz,
  generatePinForCase,
} from "@/lib/findora-engine";
import { MAX_VERIFICATION_ATTEMPTS } from "@/lib/ai/integrity";
import { AgentAuditEntry, dbStore } from "@/lib/db/store";
import { runRecoveryCoordinatorSchedule } from "./recovery-coordinator-agent";

export function prepareOwnershipChallenge(caseId: string): AgentAuditEntry | null {
  const start = Date.now();
  const record = dbStore.getReport(caseId);
  if (!record) return null;

  const quiz = generateOwnershipQuiz(record);
  dbStore.transitionStage(caseId, "quiz_sent", {
    verificationQuiz: quiz,
  });

  dbStore.addNotification({
    title: `Verification Quiz Dispatched`,
    detail: `OwnershipGuardianAgent sent challenge for ${caseId} (${record.title}).`,
    caseId,
    channel: "in_app",
  });

  return dbStore.appendAuditLog({
    agent: "OwnershipGuardianAgent",
    caseId,
    action: "Generate vision-grounded ownership quiz",
    decision: `Dispatched multiple-choice challenge (${quiz.options.length} options); transitioned to quiz_sent.`,
    latencyMs: Math.max(9, Date.now() - start),
  });
}

export interface VerifyClaimResponse {
  verified: boolean;
  locked: boolean;
  status: string;
  attemptsRemaining: number;
  handoffPin?: string;
  handoffSpot?: string;
  message: string;
  audit: AgentAuditEntry;
}

export function evaluateOwnershipClaim(
  caseId: string,
  selectedIndex?: number
): VerifyClaimResponse {
  const start = Date.now();
  const record = dbStore.getReport(caseId);

  if (!record) {
    const audit = dbStore.appendAuditLog({
      agent: "OwnershipGuardianAgent",
      caseId,
      action: "Evaluate claimant quiz response",
      decision: "Case not found",
      latencyMs: 2,
    });
    return {
      verified: false,
      locked: false,
      status: "not_found",
      attemptsRemaining: 0,
      message: "Case not found.",
      audit,
    };
  }

  if (record.locked) {
    const audit = dbStore.appendAuditLog({
      agent: "OwnershipGuardianAgent",
      caseId,
      action: "Reject verification attempt on locked claim",
      decision: "Claim already locked (escalated_security) after max attempts.",
      latencyMs: 3,
    });
    return {
      verified: false,
      locked: true,
      status: "escalated_security",
      attemptsRemaining: 0,
      message:
        "Claim locked after maximum failed attempts. Escalated to campus security desk.",
      audit,
    };
  }

  const isCorrect =
    typeof selectedIndex === "number" &&
    selectedIndex === record.verificationQuiz.correctIndex;

  if (isCorrect) {
    const pin = record.handoffPin || generatePinForCase(record.id);
    dbStore.transitionStage(record.id, "verified", {
      verificationPin: pin,
      handoffPin: pin,
      claimantAnswer: record.verificationQuiz.options[selectedIndex],
    });

    const audit = dbStore.appendAuditLog({
      agent: "OwnershipGuardianAgent",
      caseId: record.id,
      action: "Evaluate claimant quiz response",
      decision: `Ownership verified on attempt ${record.attemptCount + 1}/${MAX_VERIFICATION_ATTEMPTS}. Cryptographic PIN ${pin} issued.`,
      latencyMs: Math.max(11, Date.now() - start),
      confidence: 100,
    });

    runRecoveryCoordinatorSchedule(record.id, pin);

    return {
      verified: true,
      locked: false,
      status: "verified",
      attemptsRemaining: MAX_VERIFICATION_ATTEMPTS - record.attemptCount,
      handoffPin: pin,
      handoffSpot: record.handoffSpot,
      message: `Ownership verified! 4-digit Hand-off PIN ${pin} unlocked for ${record.handoffSpot}.`,
      audit,
    };
  }

  // Failed attempt — increment counter and enforce max-2 guardrail
  const nextAttempts = record.attemptCount + 1;
  const shouldLock = nextAttempts >= MAX_VERIFICATION_ATTEMPTS;

  if (shouldLock) {
    dbStore.transitionStage(record.id, "escalated_security", {
      attemptCount: nextAttempts,
      locked: true,
      escalatedReason:
        "Exceeded maximum 2 ownership verification attempts (anti-brute-force guardrail).",
    });
    dbStore.addNotification({
      title: `Security Escalation: ${record.id}`,
      detail: `Claim locked after ${nextAttempts} failed verification attempts.`,
      caseId: record.id,
      channel: "in_app",
    });
  } else {
    dbStore.updateReport(record.id, (r) => ({
      ...r,
      attemptCount: nextAttempts,
    }));
  }

  const attemptsRemaining = Math.max(0, MAX_VERIFICATION_ATTEMPTS - nextAttempts);
  const audit = dbStore.appendAuditLog({
    agent: "OwnershipGuardianAgent",
    caseId: record.id,
    action: "Evaluate claimant quiz response",
    decision: shouldLock
      ? `Failed attempt ${nextAttempts}/${MAX_VERIFICATION_ATTEMPTS}. Claim LOCKED -> escalated_security.`
      : `Failed attempt ${nextAttempts}/${MAX_VERIFICATION_ATTEMPTS}. ${attemptsRemaining} attempt remaining.`,
    latencyMs: Math.max(10, Date.now() - start),
    confidence: 0,
  });

  return {
    verified: false,
    locked: shouldLock,
    status: shouldLock ? "escalated_security" : record.status,
    attemptsRemaining,
    message: shouldLock
      ? "Maximum 2 verification attempts exceeded. Claim locked and escalated to Security Desk."
      : `Incorrect attribute selected. ${attemptsRemaining} attempt remaining before security lockout.`,
    audit,
  };
}
