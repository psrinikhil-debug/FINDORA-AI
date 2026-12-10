import type {
  FoundReport,
  InvestigationRecord,
  LostReport,
  OwnershipClaim,
  RecoveryRecord,
} from '../types/findora.ts';

export interface AnalyticsFilter {
  category?: string;
  locationQuery?: string;
  dateFrom?: string;
  dateTo?: string;
  includeDemo?: boolean;
}

export interface HotspotPoint {
  locationName: string;
  latitude: number;
  longitude: number;
  lostCount: number;
  foundCount: number;
  recoveredCount: number;
  total: number;
}

export interface CampusAnalyticsSummary {
  totalLost: number;
  totalFound: number;
  totalRecovered: number;
  recoveryRatePct: number;
  avgRecoveryHours: number | null;
  pendingClaims: number;
  activeInvestigations: number;
  lostByCategory: Array<{ category: string; count: number }>;
  foundByCategory: Array<{ category: string; count: number }>;
  reportsByDay: Array<{ day: string; lost: number; found: number }>;
  reportsByHour: Array<{ hour: string; count: number }>;
  monthlyTrends: Array<{ month: string; lost: number; found: number; recovered: number }>;
  categoryRecoveryRates: Array<{ category: string; totalLost: number; recovered: number; ratePct: number }>;
  hotspots: HotspotPoint[];
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function parseDateSafe(raw?: unknown): Date | null {
  if (!raw) return null;
  if (typeof raw === 'string') {
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof raw === 'object' && raw !== null && 'toDate' in raw && typeof (raw as { toDate: () => Date }).toDate === 'function') {
    return (raw as { toDate: () => Date }).toDate();
  }
  if (typeof raw === 'object' && raw !== null && 'seconds' in raw && typeof (raw as { seconds: number }).seconds === 'number') {
    return new Date((raw as { seconds: number }).seconds * 1000);
  }
  return null;
}

function matchesReportFilter(report: LostReport | FoundReport, filter: AnalyticsFilter): boolean {
  if (filter.includeDemo === false && report.isDemo) return false;
  if (filter.category && filter.category !== 'All' && report.category !== filter.category) return false;
  if (
    filter.locationQuery &&
    !report.locationName.toLowerCase().includes(filter.locationQuery.trim().toLowerCase())
  ) {
    return false;
  }
  const dt = parseDateSafe(report.incidentAt);
  if (filter.dateFrom && dt) {
    const from = new Date(filter.dateFrom);
    if (!Number.isNaN(from.getTime()) && dt < from) return false;
  }
  if (filter.dateTo && dt) {
    const to = new Date(`${filter.dateTo}T23:59:59`);
    if (!Number.isNaN(to.getTime()) && dt > to) return false;
  }
  return true;
}

export function computeCampusAnalytics(
  lostReports: LostReport[],
  foundReports: FoundReport[],
  claims: OwnershipClaim[],
  recoveries: RecoveryRecord[],
  investigations: InvestigationRecord[],
  filter: AnalyticsFilter = { includeDemo: true },
): CampusAnalyticsSummary {
  const filteredLost = lostReports.filter((r) => matchesReportFilter(r, filter));
  const filteredFound = foundReports.filter((r) => matchesReportFilter(r, filter));
  const filteredClaims = claims.filter((c) => (filter.includeDemo === false ? !c.isDemo : true));
  const filteredRecoveries = recoveries.filter((r) => (filter.includeDemo === false ? !r.isDemo : true));
  const filteredInvestigations = investigations.filter((i) => (filter.includeDemo === false ? !i.isDemo : true));

  const lostById = new Map(filteredLost.map((r) => [r.id, r]));

  const recoveredLostCount = filteredLost.filter((r) => r.status === 'recovered').length;
  const completedRecoveries = filteredRecoveries.filter((r) => r.status === 'recovered');
  const totalRecovered = Math.max(recoveredLostCount, completedRecoveries.length);
  const recoveryRatePct =
    filteredLost.length > 0 ? Math.round((totalRecovered / filteredLost.length) * 100) : 0;

  // Compute average recovery duration only when both lost incidentAt and recovery updatedAt exist
  const recoveryDurationsHours: number[] = [];
  for (const rec of completedRecoveries) {
    const lost = lostById.get(rec.lostReportId);
    const start = parseDateSafe(lost?.incidentAt);
    const end = parseDateSafe(rec.updatedAt) ?? parseDateSafe(rec.scheduledAt);
    if (start && end && end.getTime() >= start.getTime()) {
      recoveryDurationsHours.push((end.getTime() - start.getTime()) / (1000 * 60 * 60));
    }
  }
  const avgRecoveryHours =
    recoveryDurationsHours.length > 0
      ? Math.round((recoveryDurationsHours.reduce((a, b) => a + b, 0) / recoveryDurationsHours.length) * 10) / 10
      : null;

  const pendingClaims = filteredClaims.filter(
    (c) => c.status === 'verification_pending' || c.status === 'verification_under_review',
  ).length;

  const activeInvestigations = filteredInvestigations.filter(
    (i) => i.status !== 'completed' && i.status !== 'closed',
  ).length;

  const countByCategory = (items: Array<{ category: string }>) => {
    const map = new Map<string, number>();
    for (const item of items) {
      map.set(item.category, (map.get(item.category) ?? 0) + 1);
    }
    return Array.from(map.entries())
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => b.count - a.count);
  };

  const lostByCategory = countByCategory(filteredLost);
  const foundByCategory = countByCategory(filteredFound);

  // Reports by day of week
  const dayBuckets = DAY_NAMES.map((day) => ({ day, lost: 0, found: 0 }));
  for (const r of filteredLost) {
    const dt = parseDateSafe(r.incidentAt);
    if (dt) dayBuckets[dt.getDay()].lost += 1;
  }
  for (const r of filteredFound) {
    const dt = parseDateSafe(r.incidentAt);
    if (dt) dayBuckets[dt.getDay()].found += 1;
  }

  // Reports by 3-hour block
  const hourLabels = ['00–03', '03–06', '06–09', '09–12', '12–15', '15–18', '18–21', '21–24'];
  const hourBuckets = hourLabels.map((hour) => ({ hour, count: 0 }));
  for (const r of [...filteredLost, ...filteredFound]) {
    const dt = parseDateSafe(r.incidentAt);
    if (dt) {
      const idx = Math.min(7, Math.floor(dt.getHours() / 3));
      hourBuckets[idx].count += 1;
    }
  }

  // Monthly trends
  const monthMap = new Map<string, { month: string; lost: number; found: number; recovered: number }>();
  const ensureMonth = (dt: Date) => {
    const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
    if (!monthMap.has(key)) {
      monthMap.set(key, { month: key, lost: 0, found: 0, recovered: 0 });
    }
    return monthMap.get(key)!;
  };
  for (const r of filteredLost) {
    const dt = parseDateSafe(r.incidentAt);
    if (dt) {
      const bucket = ensureMonth(dt);
      bucket.lost += 1;
      if (r.status === 'recovered') bucket.recovered += 1;
    }
  }
  for (const r of filteredFound) {
    const dt = parseDateSafe(r.incidentAt);
    if (dt) {
      ensureMonth(dt).found += 1;
    }
  }
  const monthlyTrends = Array.from(monthMap.values()).sort((a, b) => a.month.localeCompare(b.month));

  // Category-wise recovery rates
  const categoryRecoveryRates = lostByCategory.map(({ category, count }) => {
    const rec = filteredLost.filter((r) => r.category === category && r.status === 'recovered').length;
    return {
      category,
      totalLost: count,
      recovered: rec,
      ratePct: count > 0 ? Math.round((rec / count) * 100) : 0,
    };
  });

  // Hotspots strictly from records with actual coordinates (never invented)
  const hotspotMap = new Map<string, HotspotPoint>();
  const addHotspot = (report: LostReport | FoundReport, type: 'lost' | 'found') => {
    if (typeof report.latitude !== 'number' || typeof report.longitude !== 'number') return;
    const key = `${report.locationName.toLowerCase()}@${report.latitude.toFixed(4)},${report.longitude.toFixed(4)}`;
    if (!hotspotMap.has(key)) {
      hotspotMap.set(key, {
        locationName: report.locationName,
        latitude: report.latitude,
        longitude: report.longitude,
        lostCount: 0,
        foundCount: 0,
        recoveredCount: 0,
        total: 0,
      });
    }
    const point = hotspotMap.get(key)!;
    if (type === 'lost') point.lostCount += 1;
    else point.foundCount += 1;
    if (report.status === 'recovered') point.recoveredCount += 1;
    point.total += 1;
  };
  filteredLost.forEach((r) => addHotspot(r, 'lost'));
  filteredFound.forEach((r) => addHotspot(r, 'found'));

  const hotspots = Array.from(hotspotMap.values()).sort((a, b) => b.total - a.total);

  return {
    totalLost: filteredLost.length,
    totalFound: filteredFound.length,
    totalRecovered,
    recoveryRatePct,
    avgRecoveryHours,
    pendingClaims,
    activeInvestigations,
    lostByCategory,
    foundByCategory,
    reportsByDay: dayBuckets,
    reportsByHour: hourBuckets,
    monthlyTrends,
    categoryRecoveryRates,
    hotspots,
  };
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  // Prevent CSV formula injection (=, +, -, @)
  const neutralized = /^[=+\-@]/.test(str) ? `'${str}` : str;
  if (/[",\n]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

export function buildAggregatedAnalyticsCsv(summary: CampusAnalyticsSummary): string {
  const lines: string[] = [];
  lines.push('Section,Metric,Value,Secondary');
  lines.push(`Overview,Total Lost Reports,${summary.totalLost},`);
  lines.push(`Overview,Total Found Reports,${summary.totalFound},`);
  lines.push(`Overview,Total Recovered Items,${summary.totalRecovered},`);
  lines.push(`Overview,Recovery Rate (%),${summary.recoveryRatePct},`);
  lines.push(`Overview,Average Recovery Time (Hours),${summary.avgRecoveryHours ?? 'Insufficient Data'},`);
  lines.push(`Overview,Pending Ownership Claims,${summary.pendingClaims},`);
  lines.push(`Overview,Active Investigations,${summary.activeInvestigations},`);

  for (const row of summary.categoryRecoveryRates) {
    lines.push(
      `Category Recovery,${escapeCsvCell(row.category)},${row.totalLost} lost,${row.recovered} recovered (${row.ratePct}%)`,
    );
  }
  for (const row of summary.monthlyTrends) {
    lines.push(
      `Monthly Trend,${escapeCsvCell(row.month)},${row.lost} lost / ${row.found} found,${row.recovered} recovered`,
    );
  }
  for (const spot of summary.hotspots) {
    lines.push(
      `Hotspot,${escapeCsvCell(spot.locationName)},${spot.lostCount} lost / ${spot.foundCount} found,${spot.recoveredCount} recovered`,
    );
  }

  return lines.join('\n');
}
