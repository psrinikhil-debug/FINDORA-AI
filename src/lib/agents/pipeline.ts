import { ValidatedReportInput } from "@/lib/ai/integrity";
import { AgentAuditEntry } from "@/lib/db/store";
import { runIntakeVisionAgent } from "./intake-vision-agent";
import {
  MatchAgentResult,
  runSpatiotemporalMatchAgent,
} from "./spatiotemporal-match-agent";
import { prepareOwnershipChallenge } from "./ownership-guardian-agent";

export interface PipelineExecutionResult {
  caseId: string;
  matchResult: MatchAgentResult;
  trace: AgentAuditEntry[];
}

/**
 * Executes the full sequential multi-agent pipeline:
 * IntakeVisionAgent -> SpatiotemporalMatchAgent -> OwnershipGuardianAgent
 */
export function executeReportPipeline(
  input: ValidatedReportInput
): PipelineExecutionResult {
  const trace: AgentAuditEntry[] = [];

  const intake = runIntakeVisionAgent(input);
  trace.push(intake.audit);

  const matchResult = runSpatiotemporalMatchAgent(intake.record.id);
  trace.push(matchResult.audit);

  if (matchResult.tier === "auto_match") {
    const quizAudit = prepareOwnershipChallenge(intake.record.id);
    if (quizAudit) trace.push(quizAudit);
  }

  return {
    caseId: intake.record.id,
    matchResult,
    trace,
  };
}
