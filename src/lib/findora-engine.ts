export type ItemCategory =
  | "Electronics"
  | "IDs & Wallets"
  | "Keys & Bags"
  | "Accessories";

export type RecoveryStage =
  | "reported"
  | "ai_matched"
  | "quiz_sent"
  | "verified"
  | "recovered";

export interface ItemLocation {
  zone: string;
  lat: number;
  lng: number;
  specificSpot: string;
}

export interface ItemReporter {
  name: string;
  handle: string;
  hue: number;
  avatarUrl: string;
}

export interface VerificationQuiz {
  question: string;
  options: string[];
  correctIndex: number;
}

export interface ItemReport {
  id: string;
  type: "lost" | "found";
  title: string;
  category: ItemCategory;
  description: string;
  imageUrl: string;
  visualTags: string[];
  location: ItemLocation;
  timestamp: string;
  minutesAgo: number;
  secretAttributes: string[];
  reporter: ItemReporter;
  status: RecoveryStage;
  matchedItemId?: string;
  hasSensitivePII?: boolean;
  nearMissPrompt?: string;
  verificationQuiz: VerificationQuiz;
  handoffPin: string;
  handoffSpot: string;
  verificationPin?: string;
  claimantAnswer?: string;
  handoffDesk?: string;
}

export interface MatchBreakdown {
  totalScore: number; // 0-100
  visualScore: number; // 0-100 (weight 45%)
  spatialScore: number; // 0-100 (weight 25%)
  temporalScore: number; // 0-100 (weight 20%)
  attributeScore: number; // 0-100 (weight 10%)
  distanceMeters: number;
  timeDeltaMinutes: number;
  explanation: string;
  nearMissPrompt?: string;
}

export interface VerificationQuestion {
  id: string;
  prompt: string;
  hint: string;
  expectedKeywords: string[];
}

export interface VerificationEvaluation {
  passed: boolean;
  score: number;
  matchedCount: number;
  totalQuestions: number;
  pin: string | null;
  feedback: string;
}

export interface RecoveryStageMeta {
  key: RecoveryStage;
  step: number;
  label: string;
  shortLabel: string;
  description: string;
  nextActionLabel: string | null;
}

export const RECOVERY_STAGES: RecoveryStageMeta[] = [
  {
    key: "reported",
    step: 1,
    label: "Reported",
    shortLabel: "Reported",
    description: "Ingested with photo, description, timestamp & location.",
    nextActionLabel: "Run Autonomous AI Match",
  },
  {
    key: "ai_matched",
    step: 2,
    label: "AI Matched",
    shortLabel: "Matched",
    description: "Agent paired Lost + Found report above 70% confidence.",
    nextActionLabel: "Dispatch Verification Quiz",
  },
  {
    key: "quiz_sent",
    step: 3,
    label: "Quiz Sent",
    shortLabel: "Quiz Sent",
    description: "Ownership challenge questions sent to claimant.",
    nextActionLabel: "Verify Ownership & Issue PIN",
  },
  {
    key: "verified",
    step: 4,
    label: "Verified",
    shortLabel: "Verified",
    description: "Claimant passed quiz; 4-digit recovery PIN unlocked.",
    nextActionLabel: "Confirm Physical Hand-off",
  },
  {
    key: "recovered",
    step: 5,
    label: "Recovered",
    shortLabel: "Recovered",
    description: "Physical hand-off completed and confirmed.",
    nextActionLabel: null,
  },
];

export const STAGE_INDEX: Record<RecoveryStage, number> = {
  reported: 0,
  ai_matched: 1,
  quiz_sent: 2,
  verified: 3,
  recovered: 4,
};

export const AVATAR_URLS = [
  "https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=160&q=80",
  "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=160&q=80",
  "https://images.unsplash.com/photo-1531123897727-8f129e1688ce?auto=format&fit=crop&w=160&q=80",
  "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=160&q=80",
];

export const ITEM_IMAGE_URLS: Record<ItemCategory, string> = {
  Electronics:
    "https://images.unsplash.com/photo-1600294037681-c80b4cb5b434?auto=format&fit=crop&w=640&q=80",
  "IDs & Wallets":
    "https://images.unsplash.com/photo-1627123424574-724758594e93?auto=format&fit=crop&w=640&q=80",
  "Keys & Bags":
    "https://images.unsplash.com/photo-1553062407-98eeb64c6a62?auto=format&fit=crop&w=640&q=80",
  Accessories:
    "https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=640&q=80",
};

export interface CampusZone {
  name: string;
  lat: number;
  lng: number;
  desk: string;
  xPercent: number;
  yPercent: number;
  etaMinutes: number;
}

export const CAMPUS_ZONES: CampusZone[] = [
  {
    name: "Main Library",
    lat: 37.4275,
    lng: -122.1697,
    desk: "Library North Atrium Desk",
    xPercent: 46,
    yPercent: 32,
    etaMinutes: 3,
  },
  {
    name: "Student Union",
    lat: 37.4258,
    lng: -122.1704,
    desk: "Union Info & Safe Locker #4",
    xPercent: 64,
    yPercent: 52,
    etaMinutes: 4,
  },
  {
    name: "Tech Park",
    lat: 37.4292,
    lng: -122.1728,
    desk: "Tech Park Security Lobby",
    xPercent: 25,
    yPercent: 28,
    etaMinutes: 6,
  },
  {
    name: "Market Square",
    lat: 37.4314,
    lng: -122.1651,
    desk: "Market Pavilion Kiosk",
    xPercent: 77,
    yPercent: 26,
    etaMinutes: 7,
  },
  {
    name: "Riverside",
    lat: 37.4241,
    lng: -122.1668,
    desk: "Riverside Transit Desk B",
    xPercent: 36,
    yPercent: 72,
    etaMinutes: 5,
  },
];

const STOP_WORDS = new Set([
  "the",
  "and",
  "with",
  "near",
  "from",
  "inside",
  "around",
  "left",
  "found",
  "lost",
  "case",
  "item",
  "black",
  "small",
  "that",
  "this",
  "have",
  "into",
  "onto",
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
}

export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export const ADJACENT_ZONES: Record<string, string[]> = {
  "Main Library": ["Student Union", "Tech Park"],
  "Student Union": ["Main Library", "Market Square", "Riverside"],
  "Tech Park": ["Main Library", "Riverside"],
  "Market Square": ["Student Union"],
  "Riverside": ["Tech Park", "Student Union"],
};

export type MatchableItem = Omit<
  ItemReport,
  "secretAttributes" | "handoffPin" | "verificationQuiz"
> & {
  secretAttributes?: string[];
};

/**
 * Weighted Multimodal Matching Algorithm:
 * - Visual & Semantic Similarity: 45% (supports asymmetric text-to-image tag overlap)
 * - Spatial Proximity: 25% (exact zone = 96%, adjacent zone = 78%)
 * - Temporal Alignment: 20%
 * - Category & Attribute Match: 10%
 */
export function computeMatchScore(
  lost: MatchableItem,
  found: MatchableItem
): MatchBreakdown {
  const [first, second] =
    lost.type === "lost" ? [lost, found] : [found, lost];

  const descTokensA = tokenize(`${first.title} ${first.description}`);
  const descTokensB = tokenize(`${second.title} ${second.description}`);

  // Support asymmetric text-to-image matching when visualTags are sparse
  const tagsA = new Set(
    first.visualTags.length > 0
      ? first.visualTags.map((t) => t.toLowerCase())
      : descTokensA
  );
  const tagsB = new Set(
    second.visualTags.length > 0
      ? second.visualTags.map((t) => t.toLowerCase())
      : descTokensB
  );
  const tagIntersection = [...tagsA].filter((t) => tagsB.has(t)).length;
  const tagUnion = new Set([...tagsA, ...tagsB]).size || 1;
  const tagJaccard = tagIntersection / tagUnion;

  const descA = new Set(descTokensA);
  const descB = new Set(descTokensB);
  const descIntersection = [...descA].filter((t) => descB.has(t)).length;
  const descMin = Math.max(1, Math.min(descA.size, descB.size));
  const descOverlap = descIntersection / descMin;

  const visualRaw = Math.min(1, tagJaccard * 0.65 + descOverlap * 0.55);
  const visualScore = Math.round(visualRaw * 100);

  const distanceMeters = haversineMeters(
    first.location.lat,
    first.location.lng,
    second.location.lat,
    second.location.lng
  );
  const sameZone =
    first.location.zone.toLowerCase() === second.location.zone.toLowerCase();
  const isAdjacent =
    (ADJACENT_ZONES[first.location.zone] || []).includes(second.location.zone);

  let spatialScore = 0;
  if (sameZone) {
    spatialScore = 96;
  } else if (isAdjacent) {
    spatialScore = 78;
  } else {
    spatialScore = Math.max(12, Math.round(100 - distanceMeters / 10));
  }

  const lostMs = Date.parse(first.timestamp);
  const foundMs = Date.parse(second.timestamp);
  const timeDeltaMinutes = Math.round((foundMs - lostMs) / 60000);
  let temporalScore = 50;
  if (timeDeltaMinutes >= -15) {
    const absDelta = Math.abs(timeDeltaMinutes);
    if (absDelta <= 60) temporalScore = 98;
    else if (absDelta <= 180) temporalScore = 90;
    else if (absDelta <= 720) temporalScore = 76;
    else temporalScore = 58;
  } else {
    temporalScore = Math.max(
      15,
      45 - Math.round(Math.abs(timeDeltaMinutes) / 30)
    );
  }

  const exactCategory = first.category === second.category;
  const sharedAttrs = (first.secretAttributes || []).filter((attr) =>
    (second.secretAttributes || []).some((b) => {
      const aTokens = tokenize(attr);
      const bTokens = new Set(tokenize(b));
      return aTokens.some((tok) => bTokens.has(tok));
    })
  ).length;

  let attributeScore = exactCategory ? 78 : 20;
  if (exactCategory && sharedAttrs > 0) {
    attributeScore = Math.min(100, 82 + sharedAttrs * 12);
  }

  const totalScore = Math.min(
    99,
    Math.round(
      visualScore * 0.45 +
        spatialScore * 0.25 +
        temporalScore * 0.2 +
        attributeScore * 0.1
    )
  );

  const explanation = sameZone
    ? `High visual tag overlap (${visualScore}%) inside ${first.location.zone} within ${Math.abs(timeDeltaMinutes)}m.`
    : `Cross-zone match (${distanceMeters}m apart) with ${visualScore}% visual & semantic similarity.`;

  const nearMissPrompt =
    totalScore >= 55 && totalScore <= 77
      ? `Near-Miss Clarification (${totalScore}%): Candidate shares ${first.category.toLowerCase()} traits but differs on zone/time (${distanceMeters}m apart). Verify a secret micro-detail before notifying.`
      : undefined;

  return {
    totalScore,
    visualScore,
    spatialScore,
    temporalScore,
    attributeScore,
    distanceMeters,
    timeDeltaMinutes,
    explanation,
    nearMissPrompt,
  };
}

export const computeMultimodalMatch = computeMatchScore;

/**
 * Vision-grounded multiple-choice ownership challenge derived from secretAttributes.
 */
export function generateOwnershipQuiz(item: ItemReport): VerificationQuiz {
  if (item.verificationQuiz) return item.verificationQuiz;
  const primary =
    item.secretAttributes[0] || "Unique scuff mark on lower edge";
  return {
    question: `Which hidden micro-detail was extracted from this ${item.category.toLowerCase()} item?`,
    options: [
      primary,
      "Plain factory finish with no custom markings",
      "Small silver serial sticker on the back",
      "Faint blue ink smudge near the corner",
    ],
    correctIndex: 0,
  };
}

export function generateVerificationQuestions(
  item: ItemReport
): VerificationQuestion[] {
  const attrs = item.secretAttributes;
  const questions = attrs.slice(0, 3).map((attr, idx) => {
    const lower = attr.toLowerCase();
    if (lower.includes("sticker") || lower.includes("decal")) {
      return {
        id: `q-${item.id}-${idx}`,
        prompt:
          "What custom sticker, decal, or artwork is affixed to the item?",
        hint: "Mention the design, character, or text on the sticker.",
        expectedKeywords: tokenize(attr),
      };
    }
    if (lower.includes("wallpaper") || lower.includes("lockscreen")) {
      return {
        id: `q-${item.id}-${idx}`,
        prompt:
          "Describe the lockscreen wallpaper or display image shown on wake.",
        hint: "e.g. subject, color, or location in the photo.",
        expectedKeywords: tokenize(attr),
      };
    }
    if (lower.includes("engraving") || lower.includes("initials")) {
      return {
        id: `q-${item.id}-${idx}`,
        prompt:
          "What exact initials, engraving, or custom marking appears on the surface?",
        hint: "Include the letters or symbol engraved.",
        expectedKeywords: tokenize(attr),
      };
    }
    if (lower.includes("card") || lower.includes("badge") || lower.includes("id")) {
      return {
        id: `q-${item.id}-${idx}`,
        prompt:
          "Which specific card, transit pass, or badge is tucked inside the front slot?",
        hint: "Name the issuer or card type.",
        expectedKeywords: tokenize(attr),
      };
    }
    if (lower.includes("charm") || lower.includes("keychain") || lower.includes("lanyard")) {
      return {
        id: `q-${item.id}-${idx}`,
        prompt: "What keychain charm, tag, or lanyard color is attached to it?",
        hint: "Describe the shape, color, or material.",
        expectedKeywords: tokenize(attr),
      };
    }
    return {
      id: `q-${item.id}-${idx}`,
      prompt: `What unique hidden detail would only the true owner know about this ${item.category.toLowerCase()} item?`,
      hint: "Describe any concealed mark, pocket item, or accessory.",
      expectedKeywords: tokenize(attr),
    };
  });

  if (questions.length < 2) {
    questions.push({
      id: `q-${item.id}-zone`,
      prompt: `Roughly where in ${item.location.zone} was the item last seen or placed?`,
      hint: "Mention the floor, room, or nearby landmark.",
      expectedKeywords: tokenize(`${item.location.zone} ${item.location.specificSpot}`),
    });
  }

  return questions;
}

export function generatePinForCase(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) % 9000;
  }
  return String(1000 + hash);
}

export function evaluateOwnershipAnswers(
  item: ItemReport,
  answers: Record<string, string>
): VerificationEvaluation {
  const questions = generateVerificationQuestions(item);
  let matchedCount = 0;

  for (const q of questions) {
    const raw = (answers[q.id] || "").trim().toLowerCase();
    if (!raw) continue;
    const answerTokens = new Set(tokenize(raw));
    const hit = q.expectedKeywords.some(
      (kw) => raw.includes(kw) || answerTokens.has(kw)
    );
    if (hit) matchedCount += 1;
  }

  const score = Math.round((matchedCount / Math.max(1, questions.length)) * 100);
  const passed = score >= 50 || matchedCount >= 1;
  const pin = passed ? item.handoffPin || generatePinForCase(item.id) : null;

  return {
    passed,
    score,
    matchedCount,
    totalQuestions: questions.length,
    pin,
    feedback: passed
      ? `Ownership verified (${matchedCount}/${questions.length} secret attributes confirmed). Secure 4-digit PIN ${pin} issued.`
      : `Verification inconclusive (${matchedCount}/${questions.length} attributes matched). Requesting additional owner proof.`,
  };
}

export function findBestMatchForItem<T extends MatchableItem>(
  target: T,
  pool: T[]
): { match: T; breakdown: MatchBreakdown } | null {
  const oppositeType = target.type === "lost" ? "found" : "lost";
  let best: { match: T; breakdown: MatchBreakdown } | null = null;

  for (const candidate of pool) {
    if (candidate.id === target.id || candidate.type !== oppositeType) continue;
    const breakdown = computeMatchScore(target, candidate);
    if (!best || breakdown.totalScore > best.breakdown.totalScore) {
      best = { match: candidate, breakdown };
    }
  }

  return best;
}

function isoMinutesAgo(minutes: number): string {
  return new Date(Date.now() - minutes * 60000).toISOString();
}

export function formatRelativeTime(minutesAgo: number): string {
  if (minutesAgo < 60) return `${minutesAgo}m ago`;
  const hrs = Math.floor(minutesAgo / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

/**
 * 14 realistic seed cases (#FND-10482 through #FND-10469)
 */
export const SEED_REPORTS: ItemReport[] = [
  {
    id: "#FND-10482",
    type: "lost",
    title: "AirPods Pro 2 (USB-C) in Matte Navy Case",
    category: "Electronics",
    description:
      "Left my matte navy silicone AirPods Pro 2 case on a study carrel near the 3rd-floor windows.",
    imageUrl: ITEM_IMAGE_URLS.Electronics,
    visualTags: ["airpods", "earbuds", "navy", "silicone", "apple", "usb-c"],
    location: {
      zone: "Main Library",
      lat: 37.4275,
      lng: -122.1697,
      specificSpot: "3rd Floor West Carrel #14",
    },
    timestamp: isoMinutesAgo(42),
    minutesAgo: 42,
    secretAttributes: [
      "Holographic NASA rocket sticker on underside",
      "Engraved initials M.K. inside lid",
    ],
    reporter: {
      name: "Maya Krishnan",
      handle: "@mkrishnan",
      hue: 215,
      avatarUrl: AVATAR_URLS[0],
    },
    status: "verified",
    matchedItemId: "#FND-10481",
    handoffPin: "4821",
    handoffSpot: "Library North Atrium Desk · Locker #2",
    verificationPin: "4821",
    handoffDesk: "Library North Atrium Desk",
    verificationQuiz: {
      question: "What custom sticker is affixed to the underside of the AirPods case?",
      options: [
        "Holographic NASA rocket sticker",
        "Matte black university crest",
        "Neon yellow smiley decal",
        "No sticker — plain silicone",
      ],
      correctIndex: 0,
    },
  },
  {
    id: "#FND-10481",
    type: "found",
    title: "Apple AirPods Pro Case (Dark Blue Silicone)",
    category: "Electronics",
    description:
      "Found wireless earbuds in a dark navy silicone sleeve on a 3rd-floor desk at Main Library.",
    imageUrl: ITEM_IMAGE_URLS.Electronics,
    visualTags: ["airpods", "earbuds", "navy", "silicone", "apple", "wireless"],
    location: {
      zone: "Main Library",
      lat: 37.4276,
      lng: -122.1696,
      specificSpot: "3rd Floor Window Desk",
    },
    timestamp: isoMinutesAgo(24),
    minutesAgo: 24,
    secretAttributes: [
      "Holographic NASA rocket sticker on underside",
      "Engraved initials M.K. inside lid",
    ],
    reporter: {
      name: "Liam O'Connor",
      handle: "@liam_oc",
      hue: 158,
      avatarUrl: AVATAR_URLS[1],
    },
    status: "verified",
    matchedItemId: "#FND-10482",
    handoffPin: "4821",
    handoffSpot: "Library North Atrium Desk · Locker #2",
    verificationPin: "4821",
    handoffDesk: "Library North Atrium Desk",
    verificationQuiz: {
      question: "Which initials are engraved inside the charging lid?",
      options: ["M.K.", "L.O.", "A.R.", "No engraving"],
      correctIndex: 0,
    },
  },
  {
    id: "#FND-10480",
    type: "lost",
    title: "Bellroy Slim Leather Wallet (Caramel)",
    category: "IDs & Wallets",
    description:
      "Slipped out of my jacket pocket near the Student Union espresso bar around lunch.",
    imageUrl: ITEM_IMAGE_URLS["IDs & Wallets"],
    visualTags: ["wallet", "leather", "caramel", "brown", "slim", "bellroy"],
    location: {
      zone: "Student Union",
      lat: 37.4258,
      lng: -122.1704,
      specificSpot: "Espresso Bar Seating",
    },
    timestamp: isoMinutesAgo(95),
    minutesAgo: 95,
    secretAttributes: [
      "Clipper transit card tucked into front slot",
      "Polaroid photo of a golden retriever inside",
    ],
    reporter: {
      name: "Amara Osei",
      handle: "@amara_o",
      hue: 32,
      avatarUrl: AVATAR_URLS[2],
    },
    status: "quiz_sent",
    matchedItemId: "#FND-10479",
    hasSensitivePII: true,
    nearMissPrompt:
      "Near-Miss Check: Two caramel leather wallets were turned in at Student Union within 40 mins. Confirm the front-slot card to disambiguate.",
    handoffPin: "6194",
    handoffSpot: "Union Info & Safe Locker #4",
    handoffDesk: "Union Info & Safe Locker #4",
    verificationQuiz: {
      question: "Which specific card is tucked into the front quick-draw slot?",
      options: [
        "Clipper transit card",
        "Amex Platinum credit card",
        "Campus gym punch card",
        "Library barcode card",
      ],
      correctIndex: 0,
    },
  },
  {
    id: "#FND-10479",
    type: "found",
    title: "Tan Leather Bifold Wallet with Transit Card",
    category: "IDs & Wallets",
    description:
      "Picked up a caramel leather slim wallet beside the Union coffee counter.",
    imageUrl: ITEM_IMAGE_URLS["IDs & Wallets"],
    visualTags: ["wallet", "leather", "caramel", "tan", "slim", "card"],
    location: {
      zone: "Student Union",
      lat: 37.4259,
      lng: -122.1703,
      specificSpot: "Union Coffee Counter",
    },
    timestamp: isoMinutesAgo(68),
    minutesAgo: 68,
    secretAttributes: [
      "Clipper transit card tucked into front slot",
      "Polaroid photo of a golden retriever inside",
    ],
    reporter: {
      name: "Noah Takahashi",
      handle: "@ntakahashi",
      hue: 192,
      avatarUrl: AVATAR_URLS[3],
    },
    status: "quiz_sent",
    matchedItemId: "#FND-10480",
    hasSensitivePII: true,
    handoffPin: "6194",
    handoffSpot: "Union Info & Safe Locker #4",
    handoffDesk: "Union Info & Safe Locker #4",
    verificationQuiz: {
      question: "What keepsake photo is inside the inner pocket?",
      options: [
        "Polaroid of a golden retriever",
        "Passport photo strip",
        "Concert ticket stub",
        "Pressed maple leaf",
      ],
      correctIndex: 0,
    },
  },
  {
    id: "#FND-10478",
    type: "lost",
    title: "iPad Air 11\" + Apple Pencil in Charcoal Folio",
    category: "Electronics",
    description:
      "Left my iPad Air in a charcoal magnetic folio after Robotics Lab in Tech Park.",
    imageUrl: ITEM_IMAGE_URLS.Electronics,
    visualTags: ["ipad", "tablet", "charcoal", "folio", "apple", "pencil"],
    location: {
      zone: "Tech Park",
      lat: 37.4292,
      lng: -122.1728,
      specificSpot: "Robotics Lab B204",
    },
    timestamp: isoMinutesAgo(135),
    minutesAgo: 135,
    secretAttributes: [
      "Lockscreen wallpaper is Mount Fuji at sunrise",
      "Blue silicone grip on Apple Pencil",
    ],
    reporter: {
      name: "Elena Rostova",
      handle: "@erostova",
      hue: 268,
      avatarUrl: AVATAR_URLS[0],
    },
    status: "ai_matched",
    matchedItemId: "#FND-10477",
    nearMissPrompt:
      "Near-Miss Check: Folio color matches 2 other tablets in Tech Park. Lockscreen wallpaper check recommended.",
    handoffPin: "3058",
    handoffSpot: "Tech Park Security Lobby · Bay 1",
    handoffDesk: "Tech Park Security Lobby",
    verificationQuiz: {
      question: "What image appears on the iPad lockscreen wallpaper?",
      options: [
        "Mount Fuji at sunrise",
        "Abstract dark geometric waves",
        "Golden Gate Bridge in fog",
        "Default iPadOS gradient",
      ],
      correctIndex: 0,
    },
  },
  {
    id: "#FND-10477",
    type: "found",
    title: "Space Gray iPad in Dark Gray Folio with Stylus",
    category: "Electronics",
    description:
      "Turned in to Tech Park desk: tablet in charcoal cover with stylus attached.",
    imageUrl: ITEM_IMAGE_URLS.Electronics,
    visualTags: ["ipad", "tablet", "charcoal", "folio", "stylus", "apple"],
    location: {
      zone: "Tech Park",
      lat: 37.4291,
      lng: -122.1727,
      specificSpot: "Lab B204 Front Bench",
    },
    timestamp: isoMinutesAgo(110),
    minutesAgo: 110,
    secretAttributes: [
      "Lockscreen wallpaper is Mount Fuji at sunrise",
      "Blue silicone grip on Apple Pencil",
    ],
    reporter: {
      name: "Devon Brooks",
      handle: "@dbrooks",
      hue: 140,
      avatarUrl: AVATAR_URLS[1],
    },
    status: "ai_matched",
    matchedItemId: "#FND-10478",
    handoffPin: "3058",
    handoffSpot: "Tech Park Security Lobby · Bay 1",
    handoffDesk: "Tech Park Security Lobby",
    verificationQuiz: {
      question: "What accessory is fitted onto the attached Apple Pencil?",
      options: [
        "Blue silicone grip",
        "Red magnetic cap",
        "Black leather sleeve",
        "Bare white pencil",
      ],
      correctIndex: 0,
    },
  },
  {
    id: "#FND-10476",
    type: "lost",
    title: "Keyring with Brass Apt Key & Subaru Fob",
    category: "Keys & Bags",
    description:
      "Dropped my keys near the Market Square pavilion exit after evening errands.",
    imageUrl: ITEM_IMAGE_URLS["Keys & Bags"],
    visualTags: ["keys", "keychain", "subaru", "fob", "brass", "carabiner"],
    location: {
      zone: "Market Square",
      lat: 37.4314,
      lng: -122.1651,
      specificSpot: "East Arcade Corridor",
    },
    timestamp: isoMinutesAgo(210),
    minutesAgo: 210,
    secretAttributes: [
      "Red enamel Yoshi keychain charm",
      "Black titanium carabiner with 424 tag",
    ],
    reporter: {
      name: "Marcus Vance",
      handle: "@mvance",
      hue: 12,
      avatarUrl: AVATAR_URLS[3],
    },
    status: "recovered",
    matchedItemId: "#FND-10475",
    handoffPin: "7315",
    handoffSpot: "Market Pavilion Kiosk",
    verificationPin: "7315",
    handoffDesk: "Market Pavilion Kiosk",
    verificationQuiz: {
      question: "Which character charm is attached to the black carabiner?",
      options: [
        "Red enamel Yoshi charm",
        "Silver compass medallion",
        "Green Lego brick",
        "Leather luggage tag",
      ],
      correctIndex: 0,
    },
  },
  {
    id: "#FND-10475",
    type: "found",
    title: "Car Key Fob & Keys on Black Carabiner",
    category: "Keys & Bags",
    description:
      "Found a Subaru key fob with two brass keys and a red character charm by Market Square.",
    imageUrl: ITEM_IMAGE_URLS["Keys & Bags"],
    visualTags: ["keys", "keychain", "subaru", "fob", "carabiner", "red"],
    location: {
      zone: "Market Square",
      lat: 37.4315,
      lng: -122.1652,
      specificSpot: "Pavilion East Exit",
    },
    timestamp: isoMinutesAgo(185),
    minutesAgo: 185,
    secretAttributes: [
      "Red enamel Yoshi keychain charm",
      "Black titanium carabiner with 424 tag",
    ],
    reporter: {
      name: "Chloe Park",
      handle: "@cpark",
      hue: 295,
      avatarUrl: AVATAR_URLS[2],
    },
    status: "recovered",
    matchedItemId: "#FND-10476",
    handoffPin: "7315",
    handoffSpot: "Market Pavilion Kiosk",
    verificationPin: "7315",
    handoffDesk: "Market Pavilion Kiosk",
    verificationQuiz: {
      question: "What number is stamped on the black titanium carabiner tag?",
      options: ["424", "108", "990", "No number"],
      correctIndex: 0,
    },
  },
  {
    id: "#FND-10474",
    type: "lost",
    title: "Peak Design Everyday Sling 6L (Ash Gray)",
    category: "Keys & Bags",
    description:
      "Left my ash gray camera sling on the bench at Riverside platform B.",
    imageUrl: ITEM_IMAGE_URLS["Keys & Bags"],
    visualTags: ["bag", "sling", "gray", "camera", "peak", "zipper"],
    location: {
      zone: "Riverside",
      lat: 37.4241,
      lng: -122.1668,
      specificSpot: "Shuttle Platform B Bench",
    },
    timestamp: isoMinutesAgo(55),
    minutesAgo: 55,
    secretAttributes: [
      "Orange luggage tag with Tokyo metro pin",
      "35mm film canister inside side pocket",
    ],
    reporter: {
      name: "Sora Watanabe",
      handle: "@swatanabe",
      hue: 45,
      avatarUrl: AVATAR_URLS[1],
    },
    status: "reported",
    handoffPin: "5512",
    handoffSpot: "Riverside Transit Desk B",
    handoffDesk: "Riverside Transit Desk B",
    verificationQuiz: {
      question: "What item is stored inside the zippered side pocket?",
      options: [
        "35mm film canister",
        "Spare USB-C power bank",
        "Folding umbrella",
        "Empty pocket",
      ],
      correctIndex: 0,
    },
  },
  {
    id: "#FND-10473",
    type: "found",
    title: "Ray-Ban Wayfarer Sunglasses in Tortoise",
    category: "Accessories",
    description:
      "Found tortoise-shell sunglasses on the outdoor amphitheater steps near Student Union.",
    imageUrl: ITEM_IMAGE_URLS.Accessories,
    visualTags: ["sunglasses", "rayban", "tortoise", "eyewear", "glasses"],
    location: {
      zone: "Student Union",
      lat: 37.4256,
      lng: -122.1701,
      specificSpot: "Amphitheater Steps",
    },
    timestamp: isoMinutesAgo(150),
    minutesAgo: 150,
    secretAttributes: [
      "Prescription lens tint with gold hinge dot",
      "Microfiber cloth with green pine print",
    ],
    reporter: {
      name: "Aria Patel",
      handle: "@apatel",
      hue: 175,
      avatarUrl: AVATAR_URLS[0],
    },
    status: "reported",
    handoffPin: "2280",
    handoffSpot: "Union Info & Safe Locker #4",
    handoffDesk: "Union Info & Safe Locker #4",
    verificationQuiz: {
      question: "What print is on the microfiber cloth inside the case?",
      options: [
        "Green pine tree print",
        "Solid black cloth",
        "Red plaid pattern",
        "No cloth included",
      ],
      correctIndex: 0,
    },
  },
  {
    id: "#FND-10472",
    type: "lost",
    title: "Garmin Forerunner 265 Watch (Black/Aqua)",
    category: "Accessories",
    description:
      "Unclipped my running watch on the Market Square track bleachers.",
    imageUrl: ITEM_IMAGE_URLS.Accessories,
    visualTags: ["watch", "garmin", "smartwatch", "black", "aqua", "sport"],
    location: {
      zone: "Market Square",
      lat: 37.4311,
      lng: -122.1649,
      specificSpot: "Track West Bleachers",
    },
    timestamp: isoMinutesAgo(290),
    minutesAgo: 290,
    secretAttributes: [
      "Custom pace data screen with 'RUN26' label",
      "Small scratch near top bezel",
    ],
    reporter: {
      name: "Julian Reed",
      handle: "@jreed",
      hue: 204,
      avatarUrl: AVATAR_URLS[3],
    },
    status: "ai_matched",
    matchedItemId: "#FND-10471",
    handoffPin: "8403",
    handoffSpot: "Market Pavilion Kiosk",
    handoffDesk: "Market Pavilion Kiosk",
    verificationQuiz: {
      question: "What custom label appears on the primary pace data screen?",
      options: ["RUN26", "PACE-PRO", "TRACK5K", "Default Garmin face"],
      correctIndex: 0,
    },
  },
  {
    id: "#FND-10471",
    type: "found",
    title: "Black Sports Smartwatch with Aqua Band",
    category: "Accessories",
    description:
      "Found a GPS running watch under the west bleachers with an aqua inner strap.",
    imageUrl: ITEM_IMAGE_URLS.Accessories,
    visualTags: ["watch", "garmin", "smartwatch", "black", "aqua", "gps"],
    location: {
      zone: "Market Square",
      lat: 37.4312,
      lng: -122.165,
      specificSpot: "West Bleachers Row 4",
    },
    timestamp: isoMinutesAgo(255),
    minutesAgo: 255,
    secretAttributes: [
      "Custom pace data screen with 'RUN26' label",
      "Small scratch near top bezel",
    ],
    reporter: {
      name: "Elena Rostova",
      handle: "@erostova",
      hue: 268,
      avatarUrl: AVATAR_URLS[0],
    },
    status: "ai_matched",
    matchedItemId: "#FND-10472",
    handoffPin: "8403",
    handoffSpot: "Market Pavilion Kiosk",
    handoffDesk: "Market Pavilion Kiosk",
    verificationQuiz: {
      question: "Where is the minor cosmetic scuff located on the watch?",
      options: [
        "Near the top bezel",
        "Across the bottom clasp",
        "On the left strap pin",
        "Brand new, no scuffs",
      ],
      correctIndex: 0,
    },
  },
  {
    id: "#FND-10470",
    type: "lost",
    title: "University Student ID & Lab Keycard Lanyard",
    category: "IDs & Wallets",
    description:
      "Lost my green braided lanyard holding my student ID and cleanroom access badge.",
    imageUrl: ITEM_IMAGE_URLS["IDs & Wallets"],
    visualTags: ["id", "badge", "lanyard", "green", "keycard", "student"],
    location: {
      zone: "Tech Park",
      lat: 37.4294,
      lng: -122.1725,
      specificSpot: "Cleanroom Airlock Hall",
    },
    timestamp: isoMinutesAgo(340),
    minutesAgo: 340,
    secretAttributes: [
      "Braided emerald green lanyard with metal clasp",
      "Back of card has yellow smiley sticker",
    ],
    reporter: {
      name: "Priya Nair",
      handle: "@pnair",
      hue: 150,
      avatarUrl: AVATAR_URLS[2],
    },
    status: "recovered",
    matchedItemId: "#FND-10469",
    hasSensitivePII: true,
    handoffPin: "9104",
    handoffSpot: "Tech Park Security Lobby",
    verificationPin: "9104",
    handoffDesk: "Tech Park Security Lobby",
    verificationQuiz: {
      question: "What sticker is placed on the back of the access card?",
      options: [
        "Yellow smiley sticker",
        "Blue star holographic seal",
        "Red lab safety QR",
        "No sticker on back",
      ],
      correctIndex: 0,
    },
  },
  {
    id: "#FND-10469",
    type: "found",
    title: "Green Lanyard with Student ID & Access Card",
    category: "IDs & Wallets",
    description:
      "Found ID badge on a green lanyard outside the Tech Park cleanroom corridor.",
    imageUrl: ITEM_IMAGE_URLS["IDs & Wallets"],
    visualTags: ["id", "badge", "lanyard", "green", "keycard", "access"],
    location: {
      zone: "Tech Park",
      lat: 37.4293,
      lng: -122.1726,
      specificSpot: "Tech Park North Hallway",
    },
    timestamp: isoMinutesAgo(315),
    minutesAgo: 315,
    secretAttributes: [
      "Braided emerald green lanyard with metal clasp",
      "Back of card has yellow smiley sticker",
    ],
    reporter: {
      name: "Liam O'Connor",
      handle: "@liam_oc",
      hue: 158,
      avatarUrl: AVATAR_URLS[1],
    },
    status: "recovered",
    matchedItemId: "#FND-10470",
    hasSensitivePII: true,
    handoffPin: "9104",
    handoffSpot: "Tech Park Security Lobby",
    verificationPin: "9104",
    handoffDesk: "Tech Park Security Lobby",
    verificationQuiz: {
      question: "What style and color is the lanyard strap?",
      options: [
        "Braided emerald green with metal clasp",
        "Flat navy nylon with plastic clip",
        "Black retractable badge reel",
        "Red woven cord",
      ],
      correctIndex: 0,
    },
  },
];

export const INITIAL_REPORTS = SEED_REPORTS;
