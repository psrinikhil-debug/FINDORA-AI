import {
  AVATAR_URLS,
  CAMPUS_ZONES,
  ITEM_IMAGE_URLS,
  SEED_REPORTS,
  generatePinForCase,
} from "@/lib/findora-engine";
import {
  ServerReportRecord,
  ValidatedReportInput,
  VisionExtractionSchema,
  detectSensitivePII,
} from "@/lib/ai/integrity";
import { AgentAuditEntry, dbStore } from "@/lib/db/store";

export interface IntakeResult {
  record: ServerReportRecord;
  audit: AgentAuditEntry;
}

export function runIntakeVisionAgent(input: ValidatedReportInput): IntakeResult {
  const start = Date.now();
  const existing = dbStore.listReports();
  const nextNum = 10483 + Math.max(0, existing.length - SEED_REPORTS.length);
  const id = `#FND-${nextNum}`;

  const zoneObj =
    CAMPUS_ZONES.find((z) => z.name === input.zone) || CAMPUS_ZONES[0];

  const rawTags = `${input.title} ${input.description} ${input.category}`
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3)
    .slice(0, 10);

  const pii = detectSensitivePII(input.title, input.description, input.category);

  const secretList = (input.secretDetail || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const extraction = VisionExtractionSchema.parse({
    visualTags: rawTags.length > 0 ? rawTags : [input.category.toLowerCase()],
    brandColorAttributes: rawTags.slice(0, 3),
    secretAttributes:
      secretList.length > 0
        ? secretList
        : [`Unique micro-scuff on ${input.category.toLowerCase()} edge`],
    privacyRedacted: pii.privacyRedacted,
    piiReason: pii.piiReason,
  });

  const pin = generatePinForCase(id);

  const record: ServerReportRecord = {
    id,
    type: input.type,
    title: input.title.trim(),
    category: input.category,
    description: input.description.trim(),
    imageUrl: input.imageUrl || ITEM_IMAGE_URLS[input.category],
    visualTags: extraction.visualTags,
    location: {
      zone: zoneObj.name,
      lat: zoneObj.lat,
      lng: zoneObj.lng,
      specificSpot: input.specificSpot?.trim() || `${zoneObj.name} Main Area`,
    },
    timestamp: input.timestamp || new Date().toISOString(),
    minutesAgo: 1,
    secretAttributes: extraction.secretAttributes,
    reporter: {
      name: input.reporterName?.trim() || "Alex Rivera",
      handle: `@${(input.reporterName || "arivera")
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "")
        .slice(0, 12)}`,
      hue: 210,
      avatarUrl: AVATAR_URLS[0],
    },
    status: "reported",
    hasSensitivePII: extraction.privacyRedacted,
    privacyRedacted: extraction.privacyRedacted,
    handoffPin: pin,
    handoffSpot: zoneObj.desk,
    handoffDesk: zoneObj.desk,
    attemptCount: 0,
    locked: false,
    verificationQuiz: {
      question: `Which hidden micro-detail was extracted from this ${input.category.toLowerCase()} item?`,
      options: [
        extraction.secretAttributes[0],
        "Plain factory finish with no markings",
        "Red university crest decal",
        "Silver engraved serial plate",
      ],
      correctIndex: 0,
    },
  };

  dbStore.insertReport(record);

  const latencyMs = Math.max(12, Date.now() - start);
  const audit = dbStore.appendAuditLog({
    agent: "IntakeVisionAgent",
    caseId: record.id,
    action: "Ingest report, extract visual tags & PII check",
    decision: `Extracted ${extraction.visualTags.length} tags; privacyRedacted=${extraction.privacyRedacted}${
      extraction.piiReason ? ` (${extraction.piiReason})` : ""
    }`,
    latencyMs,
  });

  return { record, audit };
}
