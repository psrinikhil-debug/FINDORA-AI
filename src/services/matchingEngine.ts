import type {
  ConfidenceLevel,
  FoundReport,
  LostReport,
  MatchClassification,
  MatchScoreBreakdown,
} from '../types/findora.ts';

const WEIGHTS = {
  category: 0.2,
  visual: 0.3,
  description: 0.2,
  location: 0.15,
  time: 0.15,
} as const;

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'was', 'were', 'near',
  'have', 'has', 'had', 'its', 'very', 'some', 'small', 'large', 'item',
  'lost', 'found', 'left', 'inside', 'around', 'there', 'into', 'onto',
]);

const RELATED_CATEGORY_GROUPS: string[][] = [
  ['electronics', 'laptop', 'phone', 'headphones'],
  ['wallet', 'id / cards'],
  ['backpack / bag', 'clothing / accessories'],
];

function normalizeText(value?: string | null): string {
  return (value ?? '').trim().toLowerCase().replace(/[^a-z0-9\s/]/g, ' ').replace(/\s+/g, ' ');
}

function tokenize(value?: string | null): string[] {
  return normalizeText(value)
    .split(' ')
    .filter((token) => token.length >= 2 && !STOP_WORDS.has(token));
}

function jaccardSimilarity(a: string[], b: string[]): number {
  const setA = new Set(a);
  const setB = new Set(b);
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function buildMatchId(lostReportId: string, foundReportId: string): string {
  const clean = (id: string) => id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 60);
  return `${clean(lostReportId)}__${clean(foundReportId)}`;
}

function areCategoriesRelated(catA: string, catB: string): boolean {
  return RELATED_CATEGORY_GROUPS.some((group) => group.includes(catA) && group.includes(catB));
}

interface DimensionResult {
  available: boolean;
  score: number;
  matches: string[];
  conflicts: string[];
  missing: string[];
}

function scoreCategory(lost: LostReport, found: FoundReport): DimensionResult {
  const lostCat = normalizeText(lost.category);
  const foundCat = normalizeText(found.category);
  if (!lostCat || !foundCat) {
    return {
      available: false,
      score: 0,
      matches: [],
      conflicts: [],
      missing: ['Item category missing on one or both reports'],
    };
  }
  if (lostCat === foundCat) {
    return {
      available: true,
      score: 100,
      matches: [`Exact category match: ${lost.category}`],
      conflicts: [],
      missing: [],
    };
  }
  if (areCategoriesRelated(lostCat, foundCat)) {
    return {
      available: true,
      score: 65,
      matches: [`Related categories: ${lost.category} & ${found.category}`],
      conflicts: [],
      missing: [],
    };
  }
  return {
    available: true,
    score: 0,
    matches: [],
    conflicts: [`Category mismatch: Lost "${lost.category}" vs Found "${found.category}"`],
    missing: [],
  };
}

function scoreVisualAttributes(lost: LostReport, found: FoundReport): DimensionResult {
  const matches: string[] = [];
  const conflicts: string[] = [];
  const missing: string[] = [];
  let weightedSum = 0;
  let availableWeight = 0;

  // Primary Color (weight 0.30 of visual)
  const lColor = normalizeText(lost.primaryColor);
  const fColor = normalizeText(found.primaryColor);
  if (lColor && fColor) {
    availableWeight += 0.3;
    if (lColor === fColor || lColor.includes(fColor) || fColor.includes(lColor)) {
      weightedSum += 100 * 0.3;
      matches.push(`Primary color matches (${lost.primaryColor})`);
    } else {
      conflicts.push(`Primary color differs: Lost ${lost.primaryColor} vs Found ${found.primaryColor}`);
    }
  } else {
    missing.push('Primary color not recorded on both reports');
  }

  // Secondary Colors (weight 0.15)
  const lSec = (lost.secondaryColors ?? []).map(normalizeText).filter(Boolean);
  const fSec = (found.secondaryColors ?? []).map(normalizeText).filter(Boolean);
  if (lSec.length > 0 && fSec.length > 0) {
    availableWeight += 0.15;
    const sim = jaccardSimilarity(lSec, fSec);
    weightedSum += sim * 100 * 0.15;
    if (sim > 0) {
      matches.push(`Shared secondary tones (${lSec.filter((c) => fSec.includes(c)).join(', ')})`);
    } else {
      conflicts.push(`Secondary colors differ (${lSec.join(', ')} vs ${fSec.join(', ')})`);
    }
  }

  // Material (weight 0.15)
  const lMat = normalizeText(lost.material);
  const fMat = normalizeText(found.material);
  if (lMat && fMat) {
    availableWeight += 0.15;
    const matSim = lMat === fMat || lMat.includes(fMat) || fMat.includes(lMat)
      ? 1
      : jaccardSimilarity(tokenize(lMat), tokenize(fMat));
    weightedSum += matSim * 100 * 0.15;
    if (matSim >= 0.5) {
      matches.push(`Material consistent (${lost.material} / ${found.material})`);
    } else {
      conflicts.push(`Material differs: Lost "${lost.material}" vs Found "${found.material}"`);
    }
  } else {
    missing.push('Material attribute missing on at least one report');
  }

  // Brand (weight 0.20)
  const lBrand = normalizeText(lost.brand);
  const fBrand = normalizeText(found.brand);
  if (lBrand && fBrand && lBrand !== 'unknown' && fBrand !== 'unknown') {
    availableWeight += 0.2;
    if (lBrand === fBrand || lBrand.includes(fBrand) || fBrand.includes(lBrand)) {
      weightedSum += 100 * 0.2;
      matches.push(`Brand matches (${lost.brand})`);
    } else {
      conflicts.push(`Brand conflict: Lost "${lost.brand}" vs Found "${found.brand}"`);
    }
  } else {
    missing.push('Visible brand not confirmed on both reports');
  }

  // Distinctive Features vs Visible Characteristics (weight 0.20)
  const lFeatTokens = tokenize((lost.distinctiveFeatures ?? []).join(' '));
  const fFeatTokens = tokenize((found.visibleCharacteristics ?? []).join(' '));
  if (lFeatTokens.length > 0 && fFeatTokens.length > 0) {
    availableWeight += 0.2;
    const overlapTokens = Array.from(new Set(lFeatTokens.filter((t) => fFeatTokens.includes(t))));
    const sim = jaccardSimilarity(lFeatTokens, fFeatTokens);
    const boosted = Math.min(1, sim * 1.6);
    weightedSum += boosted * 100 * 0.2;
    if (overlapTokens.length > 0) {
      matches.push(`Shared visible feature keywords: ${overlapTokens.slice(0, 5).join(', ')}`);
    } else {
      missing.push('No overlapping distinctive visual feature keywords found');
    }
  } else {
    missing.push('Distinctive visual features incomplete on one or both reports');
  }

  if (availableWeight === 0) {
    return {
      available: false,
      score: 0,
      matches,
      conflicts,
      missing,
    };
  }

  return {
    available: true,
    score: Math.round(weightedSum / availableWeight),
    matches,
    conflicts,
    missing,
  };
}

function scoreDescription(lost: LostReport, found: FoundReport): DimensionResult {
  const lostTokens = tokenize(`${lost.itemName} ${lost.description}`);
  const foundTokens = tokenize(`${found.itemName} ${found.description}`);

  if (lostTokens.length === 0 || foundTokens.length === 0) {
    return {
      available: false,
      score: 0,
      matches: [],
      conflicts: [],
      missing: ['Text description missing on one or both reports'],
    };
  }

  const shared = Array.from(new Set(lostTokens.filter((t) => foundTokens.includes(t))));
  const jaccard = jaccardSimilarity(lostTokens, foundTokens);
  // Dice coefficient gives more intuitive overlap for short item descriptions
  const dice = (2 * shared.length) / (new Set(lostTokens).size + new Set(foundTokens).size);
  const combined = Math.min(100, Math.round(((jaccard * 0.4 + dice * 0.6) * 1.15) * 100));

  const matches =
    shared.length > 0
      ? [`Shared description terms (${shared.length}): ${shared.slice(0, 6).join(', ')}`]
      : [];
  const conflicts =
    shared.length === 0 ? ['Item names and descriptions share no key terms'] : [];

  return {
    available: true,
    score: combined,
    matches,
    conflicts,
    missing: [],
  };
}

function scoreLocation(lost: LostReport, found: FoundReport): {
  result: DimensionResult;
  comparison: string;
} {
  const hasLostCoords = typeof lost.latitude === 'number' && typeof lost.longitude === 'number';
  const hasFoundCoords = typeof found.latitude === 'number' && typeof found.longitude === 'number';

  if (hasLostCoords && hasFoundCoords) {
    const meters = haversineDistanceMeters(
      lost.latitude as number,
      lost.longitude as number,
      found.latitude as number,
      found.longitude as number,
    );
    let score = 0;
    if (meters <= 100) score = 100;
    else if (meters <= 300) score = 88;
    else if (meters <= 750) score = 72;
    else if (meters <= 1500) score = 50;
    else if (meters <= 3500) score = 25;
    else score = 5;

    const comparison = `${meters} m apart (${lost.locationName} -> ${found.locationName})`;
    return {
      result: {
        available: true,
        score,
        matches: meters <= 750 ? [`Close campus proximity (${meters} m apart)`] : [],
        conflicts: meters > 2500 ? [`Locations are far apart (${meters} m)`] : [],
        missing: [],
      },
      comparison,
    };
  }

  const lostLocTokens = tokenize(lost.locationName);
  const foundLocTokens = tokenize(found.locationName);
  if (lostLocTokens.length > 0 && foundLocTokens.length > 0) {
    const sim = jaccardSimilarity(lostLocTokens, foundLocTokens);
    const score = Math.round(sim * 100);
    return {
      result: {
        available: true,
        score,
        matches: sim >= 0.4 ? [`Location names overlap (${lost.locationName} / ${found.locationName})`] : [],
        conflicts: [],
        missing: ['Exact map coordinates missing on one or both reports (used location name comparison)'],
      },
      comparison: `Text-only comparison: "${lost.locationName}" vs "${found.locationName}" (coordinates unavailable)`,
    };
  }

  return {
    result: {
      available: false,
      score: 0,
      matches: [],
      conflicts: [],
      missing: ['Location details missing on one or both reports'],
    },
    comparison: 'Location comparison unavailable due to missing data',
  };
}

function scoreTime(lost: LostReport, found: FoundReport): {
  result: DimensionResult;
  comparison: string;
} {
  const lostDate = lost.incidentAt ? new Date(lost.incidentAt) : null;
  const foundDate = found.incidentAt ? new Date(found.incidentAt) : null;

  if (!lostDate || !foundDate || Number.isNaN(lostDate.getTime()) || Number.isNaN(foundDate.getTime())) {
    return {
      result: {
        available: false,
        score: 0,
        matches: [],
        conflicts: [],
        missing: ['Valid incident date/time missing on one or both reports'],
      },
      comparison: 'Timestamp comparison unavailable due to missing date/time',
    };
  }

  const diffHours = (foundDate.getTime() - lostDate.getTime()) / (1000 * 60 * 60);
  const absHours = Math.abs(diffHours);

  // If found significantly BEFORE lost (> 24h earlier), flag chronological conflict
  if (diffHours < -24) {
    return {
      result: {
        available: true,
        score: 10,
        matches: [],
        conflicts: [`Found timestamp is ${Math.round(absHours)}h earlier than reported lost time`],
        missing: [],
      },
      comparison: `Found ${Math.round(absHours)} hours BEFORE reported lost time`,
    };
  }

  let score = 0;
  if (absHours <= 6) score = 100;
  else if (absHours <= 24) score = 88;
  else if (absHours <= 72) score = 72;
  else if (absHours <= 168) score = 55;
  else if (absHours <= 336) score = 35;
  else score = 15;

  const direction = diffHours >= 0 ? 'after' : 'before';
  const roundedHours = Math.round(absHours * 10) / 10;
  const comparison =
    roundedHours < 24
      ? `Found ${roundedHours}h ${direction} last seen`
      : `Found ${Math.round(roundedHours / 24)} day(s) ${direction} last seen`;

  return {
    result: {
      available: true,
      score,
      matches: absHours <= 72 ? [`Consistent timeline (${comparison})`] : [],
      conflicts: [],
      missing: [],
    },
    comparison,
  };
}

export function evaluateMatch(lost: LostReport, found: FoundReport): MatchScoreBreakdown {
  const categoryRes = scoreCategory(lost, found);
  const visualRes = scoreVisualAttributes(lost, found);
  const descriptionRes = scoreDescription(lost, found);
  const { result: locationRes, comparison: locationComparison } = scoreLocation(lost, found);
  const { result: timeRes, comparison: timeComparison } = scoreTime(lost, found);

  const dimensions: Array<{ key: keyof typeof WEIGHTS; weight: number; res: DimensionResult }> = [
    { key: 'category', weight: WEIGHTS.category, res: categoryRes },
    { key: 'visual', weight: WEIGHTS.visual, res: visualRes },
    { key: 'description', weight: WEIGHTS.description, res: descriptionRes },
    { key: 'location', weight: WEIGHTS.location, res: locationRes },
    { key: 'time', weight: WEIGHTS.time, res: timeRes },
  ];

  const availableWeight = dimensions.reduce(
    (sum, dim) => sum + (dim.res.available ? dim.weight : 0),
    0,
  );

  // Normalize weights strictly over available dimensions so missing data is never penalized as a mismatch
  const normalizedScore =
    availableWeight > 0
      ? Math.round(
          dimensions.reduce(
            (sum, dim) => sum + (dim.res.available ? dim.res.score * (dim.weight / availableWeight) : 0),
            0,
          ),
        )
      : 0;

  let confidenceLevel: ConfidenceLevel = 'High';
  if (availableWeight <= 0.55) {
    confidenceLevel = 'Low';
  } else if (availableWeight < 0.85 || visualRes.missing.length >= 3) {
    confidenceLevel = 'Medium';
  }

  let classification: MatchClassification = 'No Match';
  if (normalizedScore >= 75 && confidenceLevel !== 'Low') {
    classification = 'Strong Potential Match';
  } else if (normalizedScore >= 52) {
    classification = 'Possible Match';
  } else if (normalizedScore >= 30) {
    classification = 'Weak Match';
  }

  const matchingCharacteristics = [
    ...categoryRes.matches,
    ...visualRes.matches,
    ...descriptionRes.matches,
    ...locationRes.matches,
    ...timeRes.matches,
  ].slice(0, 12);

  const conflictingCharacteristics = [
    ...categoryRes.conflicts,
    ...visualRes.conflicts,
    ...descriptionRes.conflicts,
    ...locationRes.conflicts,
    ...timeRes.conflicts,
  ].slice(0, 12);

  const missingEvidence = [
    ...categoryRes.missing,
    ...visualRes.missing,
    ...descriptionRes.missing,
    ...locationRes.missing,
    ...timeRes.missing,
  ].slice(0, 12);

  const coveragePct = Math.round(availableWeight * 100);
  const explanation = [
    `${classification} (${normalizedScore}/100, ${confidenceLevel} confidence across ${coveragePct}% weighted evidence coverage).`,
    `Breakdown: Category ${categoryRes.available ? `${categoryRes.score}%` : 'N/A'}, Visual Attributes ${visualRes.available ? `${visualRes.score}%` : 'N/A'}, Description ${descriptionRes.available ? `${descriptionRes.score}%` : 'N/A'}, Location ${locationRes.available ? `${locationRes.score}%` : 'N/A'}, Time ${timeRes.available ? `${timeRes.score}%` : 'N/A'}.`,
    'This score compares structured report metadata and text attributes (not direct pixel-to-pixel image comparison) and is never proof of ownership. Human verification is required.',
  ].join(' ');

  return {
    compatibilityScore: normalizedScore,
    confidenceLevel,
    classification,
    categoryScore: categoryRes.score,
    visualScore: visualRes.score,
    descriptionScore: descriptionRes.score,
    locationScore: locationRes.score,
    timeScore: timeRes.score,
    matchingCharacteristics,
    conflictingCharacteristics,
    missingEvidence,
    locationComparison,
    timeComparison,
    explanation,
  };
}

export interface CandidateMatchResult {
  matchId: string;
  lostReport: LostReport;
  foundReport: FoundReport;
  breakdown: MatchScoreBreakdown;
}

export function generateCandidateMatches(
  lostReports: LostReport[],
  foundReports: FoundReport[],
  existingMatchIds: Set<string> = new Set(),
  minScore = 30,
): CandidateMatchResult[] {
  const activeLost = lostReports.filter(
    (r) => r.status !== 'recovered' && r.status !== 'closed',
  );
  const activeFound = foundReports.filter(
    (r) => r.status !== 'recovered' && r.status !== 'closed',
  );

  const seenIds = new Set<string>(existingMatchIds);
  const candidates: CandidateMatchResult[] = [];

  for (const lost of activeLost) {
    for (const found of activeFound) {
      const matchId = buildMatchId(lost.id, found.id);
      if (seenIds.has(matchId)) continue;

      const breakdown = evaluateMatch(lost, found);
      if (breakdown.compatibilityScore >= minScore) {
        seenIds.add(matchId);
        candidates.push({
          matchId,
          lostReport: lost,
          foundReport: found,
          breakdown,
        });
      }
    }
  }

  return candidates.sort((a, b) => b.breakdown.compatibilityScore - a.breakdown.compatibilityScore);
}
