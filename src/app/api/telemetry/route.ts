import { NextResponse } from "next/server";
import { CAMPUS_ZONES, ItemCategory, STAGE_INDEX } from "@/lib/findora-engine";
import { dbStore } from "@/lib/db/store";

const PEAK_HEATMAP = {
  days: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
  windows: ["08–12", "12–16", "16–20", "20–24"],
  values: [
    [38, 64, 52, 24],
    [44, 78, 61, 29],
    [51, 86, 69, 34],
    [49, 82, 74, 41],
    [62, 94, 88, 56],
    [35, 58, 72, 48],
    [22, 41, 49, 28],
  ],
};

export async function GET() {
  const reports = dbStore.listReports();
  const activeCount = reports.filter((r) => r.status !== "recovered").length;
  const recoveredCount = reports.filter((r) => r.status === "recovered").length;
  const matchedCount = reports.filter(
    (r) => STAGE_INDEX[r.status] >= STAGE_INDEX.ai_matched
  ).length;
  const verifiedCount = reports.filter(
    (r) => STAGE_INDEX[r.status] >= STAGE_INDEX.verified
  ).length;
  const quizOrHigher = reports.filter(
    (r) => STAGE_INDEX[r.status] >= STAGE_INDEX.quiz_sent
  ).length;

  const matchRate = reports.length
    ? Math.round((matchedCount / reports.length) * 100)
    : 94;
  const passRate = quizOrHigher
    ? Math.round((verifiedCount / quizOrHigher) * 100)
    : 88;

  const categoryCounts: Record<ItemCategory, number> = {
    Electronics: 0,
    "IDs & Wallets": 0,
    "Keys & Bags": 0,
    Accessories: 0,
  };
  for (const r of reports) {
    categoryCounts[r.category] = (categoryCounts[r.category] || 0) + 1;
  }

  const zoneCounts: Record<string, { open: number; lost: number; found: number }> =
    {};
  for (const z of CAMPUS_ZONES) {
    zoneCounts[z.name] = { open: 0, lost: 0, found: 0 };
  }
  for (const r of reports) {
    if (!zoneCounts[r.location.zone]) continue;
    if (r.status !== "recovered") zoneCounts[r.location.zone].open += 1;
    if (r.type === "lost") zoneCounts[r.location.zone].lost += 1;
    else zoneCounts[r.location.zone].found += 1;
  }

  return NextResponse.json({
    backendMode: dbStore.getBackendMode(),
    kpis: {
      activeCount,
      recoveredCount,
      matchRate,
      passRate,
      aiConfidence: 94.2,
    },
    categoryCounts,
    zoneCounts,
    heatmap: PEAK_HEATMAP,
    auditLogs: dbStore.listAuditLogs(),
    notifications: dbStore.listNotifications(),
    watchlist: dbStore.getWatchlist(),
  });
}

export async function POST() {
  dbStore.markAllNotificationsRead();
  return NextResponse.json({ ok: true });
}
