import { z } from "zod";
import type { ItemReport, RecoveryStage } from "@/lib/findora-engine";

export const MAX_VERIFICATION_ATTEMPTS = 2;

export const CONFIDENCE_THRESHOLDS = {
  AUTO_MATCH: 78,
  NEAR_MISS_MIN: 55,
} as const;

export const ReportInputSchema = z.object({
  type: z.enum(["lost", "found"]),
  title: z.string().min(2).max(160),
  category: z.enum([
    "Electronics",
    "IDs & Wallets",
    "Keys & Bags",
    "Accessories",
  ]),
  zone: z.string().min(2).max(80),
  specificSpot: z.string().max(120).optional().default(""),
  description: z.string().min(4).max(1000),
  secretDetail: z.string().max(300).optional().default(""),
  imageUrl: z.string().max(200000).optional().default(""),
  reporterName: z.string().max(80).optional().default("Alex Rivera"),
  timestamp: z.string().optional(),
});

export type ValidatedReportInput = z.infer<typeof ReportInputSchema>;

export const VerifyRequestSchema = z.object({
  caseId: z.string().min(3),
  selectedIndex: z.number().int().min(0).max(10).optional(),
  answers: z.record(z.string(), z.string()).optional(),
});

export const HandoffRequestSchema = z.object({
  caseId: z.string().min(3),
  pin: z.string().regex(/^\d{4}$/, "PIN must be exactly 4 digits"),
});

export const MatchRequestSchema = z.object({
  caseId: z.string().min(3),
});

export const VisionExtractionSchema = z.object({
  visualTags: z.array(z.string()).min(1).max(12),
  brandColorAttributes: z.array(z.string()),
  secretAttributes: z.array(z.string()).min(1),
  privacyRedacted: z.boolean(),
  piiReason: z.string().nullable(),
});

export type VisionExtraction = z.infer<typeof VisionExtractionSchema>;

const PII_KEYWORDS = [
  "wallet",
  "id card",
  "student id",
  "driver license",
  "passport",
  "credit card",
  "debit card",
  "ssn",
  "address",
  "screen",
  "lockscreen",
  "laptop",
  "badge",
  "keycard",
  "lanyard",
];

export function detectSensitivePII(
  title: string,
  description: string,
  category: string
): { privacyRedacted: boolean; piiReason: string | null } {
  if (category === "IDs & Wallets") {
    return {
      privacyRedacted: true,
      piiReason: "Category contains personal identification or payment cards.",
    };
  }
  const combined = `${title} ${description}`.toLowerCase();
  const matched = PII_KEYWORDS.find((kw) => combined.includes(kw));
  if (matched) {
    return {
      privacyRedacted: true,
      piiReason: `Detected sensitive PII keyword ("${matched}"); thumbnail auto-masked.`,
    };
  }
  return { privacyRedacted: false, piiReason: null };
}

export function validateCausalTimeline(
  lostTimestampIso: string,
  foundTimestampIso: string
): { valid: boolean; deltaMinutes: number; penalty: number } {
  const lostMs = Date.parse(lostTimestampIso);
  const foundMs = Date.parse(foundTimestampIso);
  const deltaMinutes = Math.round((foundMs - lostMs) / 60000);
  // Allow up to 15 min clock skew
  if (deltaMinutes >= -15) {
    return { valid: true, deltaMinutes, penalty: 0 };
  }
  return {
    valid: false,
    deltaMinutes,
    penalty: Math.min(40, Math.round(Math.abs(deltaMinutes) / 15)),
  };
}

export type MatchDecisionTier = "auto_match" | "near_miss" | "watchlist";

export function classifyMatchConfidence(score: number): MatchDecisionTier {
  if (score >= CONFIDENCE_THRESHOLDS.AUTO_MATCH) return "auto_match";
  if (score >= CONFIDENCE_THRESHOLDS.NEAR_MISS_MIN) return "near_miss";
  return "watchlist";
}

export interface ServerReportRecord extends ItemReport {
  privacyRedacted: boolean;
  attemptCount: number;
  locked: boolean;
  escalatedReason?: string;
}

export type PublicSafeReport = Omit<
  ServerReportRecord,
  "secretAttributes" | "handoffPin" | "verificationPin" | "verificationQuiz"
> & {
  verificationQuiz: {
    question: string;
    options: string[];
  };
  verificationPin?: string;
};

/**
 * Strips all server-vault secrets (`secretAttributes`, `correctIndex`, and unverified PINs)
 * before sending reports to any client browser.
 */
export function sanitizeReportForPublic(
  record: ServerReportRecord
): PublicSafeReport {
  const isVerifiedOrRecovered =
    record.status === "verified" || record.status === "recovered";

  const {
    secretAttributes: _secret,
    handoffPin,
    verificationPin,
    verificationQuiz,
    ...rest
  } = record;

  return {
    ...rest,
    verificationQuiz: {
      question: verificationQuiz.question,
      options: verificationQuiz.options,
    },
    ...(isVerifiedOrRecovered
      ? { verificationPin: verificationPin || handoffPin }
      : {}),
  };
}

export function isValidStageTransition(
  from: RecoveryStage | "escalated_security",
  to: RecoveryStage | "escalated_security"
): boolean {
  if (from === to) return true;
  if (to === "escalated_security") return from !== "recovered";
  const order: RecoveryStage[] = [
    "reported",
    "ai_matched",
    "quiz_sent",
    "verified",
    "recovered",
  ];
  const fromIdx = order.indexOf(from as RecoveryStage);
  const toIdx = order.indexOf(to as RecoveryStage);
  if (fromIdx === -1 || toIdx === -1) return false;
  return toIdx >= fromIdx;
}
