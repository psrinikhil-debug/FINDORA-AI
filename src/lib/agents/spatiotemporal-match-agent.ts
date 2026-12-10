import {
  MatchBreakdown,
  computeMultimodalMatch,
  findBestMatchForItem,
} from "@/lib/findora-engine";
import {
  CONFIDENCE_THRESHOLDS,
  MatchDecisionTier,
  ServerReportRecord,
  classifyMatchConfidence,
  validateCausalTimeline,
} from "@/lib/ai/integrity";
import { AgentAuditEntry, dbStore } from "@/lib/db/store";

export interface MatchAgentResult {
  tier: MatchDecisionTier;
  matchedCaseId: string | null;
  breakdown: MatchBreakdown | null;
  nearMissPrompt?: string;
  audit: AgentAuditEntry;
}

export function runSpatiotemporalMatchAgent(
  caseId: string
): MatchAgentResult {
  const start = Date.now();
  const target = dbStore.getReport(caseId);
  if (!target) {
    const audit = dbStore.appendAuditLog({
      agent: "SpatiotemporalMatchAgent",
      caseId,
      action: "Lookup target case for multimodal sweep",
      decision: "Case not found in vault",
      latencyMs: 2,
    });
    return { tier: "watchlist", matchedCaseId: null, breakdown: null, audit };
  }

  const pool = dbStore.listReports();
  const best = findBestMatchForItem(target, pool);

  if (!best) {
    dbStore.addToWatchlist(target.id);
    const audit = dbStore.appendAuditLog({
      agent: "SpatiotemporalMatchAgent",
      caseId: target.id,
      action: "Multimodal sweep against opposite-type reports",
      decision: "No opposite-type candidates yet; added to Watchlist.",
      latencyMs: Math.max(8, Date.now() - start),
    });
    return { tier: "watchlist", matchedCaseId: null, breakdown: null, audit };
  }

  // Causal temporal validation
  const [lostItem, foundItem] =
    target.type === "lost" ? [target, best.match] : [best.match, target];
  const causal = validateCausalTimeline(lostItem.timestamp, foundItem.timestamp);
  const adjustedScore = Math.max(
    0,
    Math.min(99, best.breakdown.totalScore - causal.penalty)
  );
  const breakdown: MatchBreakdown = {
    ...best.breakdown,
    totalScore: adjustedScore,
  };

  const tier = classifyMatchConfidence(adjustedScore);

  if (tier === "auto_match") {
    dbStore.transitionStage(target.id, "ai_matched", {
      matchedItemId: best.match.id,
    });
    dbStore.transitionStage(best.match.id, "ai_matched", {
      matchedItemId: target.id,
    });
    dbStore.addNotification({
      title: `Autonomous Match Found (${adjustedScore}%)`,
      detail: `${target.id} (${target.title}) paired with ${best.match.id} in ${target.location.zone}.`,
      caseId: target.id,
      channel: "in_app",
    });
  } else if (tier === "near_miss") {
    const nearMiss =
      breakdown.nearMissPrompt ||
      `Near-Miss Clarification (${adjustedScore}%): ${target.title} resembles ${best.match.id}. Confirm secret attribute before matching.`;
    dbStore.updateReport(target.id, (r) => ({
      ...r,
      nearMissPrompt: nearMiss,
    }));
  } else {
    dbStore.addToWatchlist(target.id);
  }

  const latencyMs = Math.max(15, Date.now() - start);
  const decision =
    tier === "auto_match"
      ? `Auto-matched ${target.id} ↔ ${best.match.id} (${adjustedScore}% >= ${CONFIDENCE_THRESHOLDS.AUTO_MATCH}%)`
      : tier === "near_miss"
        ? `Near-miss (${adjustedScore}% in 55–77% band) with ${best.match.id}; clarification prompt attached.`
        : `Score ${adjustedScore}% < 55%; registered ${target.id} on Watchlist.`;

  const audit = dbStore.appendAuditLog({
    agent: "SpatiotemporalMatchAgent",
    caseId: target.id,
    action: "Multimodal scoring (45% Visual, 25% Spatial, 20% Causal, 10% Cat)",
    decision,
    latencyMs,
    confidence: adjustedScore,
  });

  return {
    tier,
    matchedCaseId: tier === "auto_match" ? best.match.id : null,
    breakdown,
    nearMissPrompt:
      tier === "near_miss" ? breakdown.nearMissPrompt : undefined,
    audit,
  };
}
