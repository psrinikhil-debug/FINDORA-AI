import { beforeEach, describe, expect, it } from "vitest";
import {
  SEED_REPORTS,
  computeMultimodalMatch,
} from "@/lib/findora-engine";
import {
  ReportInputSchema,
  classifyMatchConfidence,
  detectSensitivePII,
  sanitizeReportForPublic,
  validateCausalTimeline,
} from "@/lib/ai/integrity";
import { dbStore } from "@/lib/db/store";
import {
  OwnershipGuardianAgent,
  RecoveryCoordinatorAgent,
  executeReportPipeline,
} from "@/lib/agents/orchestrator";

describe("FINDORA AI — Multimodal Engine, Security Guardrails & 4-Agent Pipeline", () => {
  beforeEach(() => {
    dbStore.resetForTest();
  });

  it("computes high multimodal confidence for matching lost/found items in the same zone", () => {
    const lost = SEED_REPORTS.find((r) => r.id === "#FND-10482")!;
    const found = SEED_REPORTS.find((r) => r.id === "#FND-10481")!;
    const breakdown = computeMultimodalMatch(lost, found);

    expect(breakdown.spatialScore).toBe(96);
    expect(breakdown.totalScore).toBeGreaterThanOrEqual(78);
    expect(classifyMatchConfidence(breakdown.totalScore)).toBe("auto_match");
  });

  it("scores adjacent zones at 78% spatial proximity", () => {
    const libraryLost = SEED_REPORTS.find((r) => r.id === "#FND-10482")!;
    const unionFound = {
      ...SEED_REPORTS.find((r) => r.id === "#FND-10481")!,
      location: {
        zone: "Student Union",
        lat: 37.4258,
        lng: -122.1704,
        specificSpot: "Union Lobby",
      },
    };
    const breakdown = computeMultimodalMatch(libraryLost, unionFound);
    expect(breakdown.spatialScore).toBe(78);
  });

  it("penalizes impossible timelines where found precedes lost", () => {
    const lostIso = new Date(Date.now() - 30 * 60000).toISOString();
    const foundEarlierIso = new Date(Date.now() - 180 * 60000).toISOString();
    const check = validateCausalTimeline(lostIso, foundEarlierIso);

    expect(check.valid).toBe(false);
    expect(check.penalty).toBeGreaterThan(0);
  });

  it("strips secretAttributes, correctIndex, and unverified PINs in sanitizeReportForPublic", () => {
    const unverified = dbStore.getReport("#FND-10480")!;
    const publicSafe = sanitizeReportForPublic(unverified) as Record<
      string,
      unknown
    >;

    expect(publicSafe.secretAttributes).toBeUndefined();
    expect(publicSafe.handoffPin).toBeUndefined();
    expect(publicSafe.verificationPin).toBeUndefined();
    expect(
      (publicSafe.verificationQuiz as Record<string, unknown>).correctIndex
    ).toBeUndefined();
  });

  it("auto-redacts PII on IDs & Wallets and sensitive keywords", () => {
    const pii = detectSensitivePII(
      "Student ID Badge",
      "Found university ID card near desk",
      "IDs & Wallets"
    );
    expect(pii.privacyRedacted).toBe(true);
    expect(pii.piiReason).toBeTruthy();
  });

  it("enforces anti-brute-force lockout after 2 failed verification attempts", () => {
    const attempt1 = OwnershipGuardianAgent("#FND-10480", 2);
    expect(attempt1.verified).toBe(false);
    expect(attempt1.locked).toBe(false);
    expect(attempt1.attemptsRemaining).toBe(1);

    const attempt2 = OwnershipGuardianAgent("#FND-10480", 2);
    expect(attempt2.verified).toBe(false);
    expect(attempt2.locked).toBe(true);
    expect(attempt2.status).toBe("escalated_security");
    expect(attempt2.attemptsRemaining).toBe(0);
  });

  it("executes full 4-agent pipeline from report intake to verified PIN hand-off", () => {
    const parsed = ReportInputSchema.parse({
      type: "found",
      title: "Peak Design Everyday Sling 6L Ash Gray",
      category: "Keys & Bags",
      zone: "Riverside",
      specificSpot: "Platform B Bench",
      description: "Found ash gray camera sling bag on Riverside platform bench",
      secretDetail: "35mm film canister inside side pocket",
      reporterName: "Jordan Lee",
    });

    const pipeline = executeReportPipeline(parsed);
    expect(pipeline.caseId).toMatch(/^#FND-/);
    expect(pipeline.trace.length).toBeGreaterThanOrEqual(2);
    expect(pipeline.matchResult.tier).toBe("auto_match");
    expect(pipeline.matchResult.matchedCaseId).toBe("#FND-10474");

    const verifyRes = OwnershipGuardianAgent(pipeline.caseId, 0);
    expect(verifyRes.verified).toBe(true);
    expect(verifyRes.handoffPin).toMatch(/^\d{4}$/);

    const handoffRes = RecoveryCoordinatorAgent(
      pipeline.caseId,
      verifyRes.handoffPin!
    );
    expect(handoffRes.recovered).toBe(true);
    expect(handoffRes.status).toBe("recovered");
  });
});
