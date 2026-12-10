"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Activity,
  ArrowUpRight,
  BadgeCheck,
  Bell,
  Briefcase,
  CheckCircle2,
  Compass,
  Cpu,
  Eye,
  EyeOff,
  FolderArchive,
  KeyRound,
  LayoutDashboard,
  ListChecks,
  Lock,
  MapPin,
  Moon,
  Plus,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
  Users,
  Wallet,
  Watch,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  CAMPUS_ZONES,
  ItemCategory,
  RECOVERY_STAGES,
  RecoveryStage,
  STAGE_INDEX,
  computeMultimodalMatch,
  findBestMatchForItem,
  formatRelativeTime,
} from "@/lib/findora-engine";
import { PublicSafeReport } from "@/lib/ai/integrity";
import { AgentAuditEntry } from "@/lib/db/store";
import { useFindoraStore } from "@/lib/findora-store";
import { ModalMode, ReportItemModal } from "@/components/ui/report-modal";

type TabId =
  | "command"
  | "cases"
  | "vault"
  | "reporters"
  | "verifications"
  | "spatial"
  | "rules"
  | "settings";

type ScopeId = "all" | "lost" | "found";

const TABS: {
  id: TabId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: "command", label: "Command Center", icon: LayoutDashboard },
  { id: "cases", label: "Case Queue", icon: ListChecks },
  { id: "vault", label: "Found Vault", icon: FolderArchive },
  { id: "reporters", label: "Reporters", icon: Users },
  { id: "verifications", label: "Verifications", icon: BadgeCheck },
  { id: "spatial", label: "Spatial Intel", icon: Activity },
  { id: "rules", label: "Agent Rules", icon: Cpu },
  { id: "settings", label: "Settings", icon: Settings },
];

const SCOPES: { id: ScopeId; label: string }[] = [
  { id: "all", label: "All Cases" },
  { id: "lost", label: "Lost Reports" },
  { id: "found", label: "Found Items" },
];

const MONTHLY_RECOVERY_DATA = [
  { month: "Jan", reports: 142, matches: 121, rate: 85 },
  { month: "Feb", reports: 158, matches: 139, rate: 88 },
  { month: "Mar", reports: 184, matches: 164, rate: 89 },
  { month: "Apr", reports: 210, matches: 191, rate: 91 },
  { month: "May", reports: 196, matches: 180, rate: 92 },
  { month: "Jun", reports: 165, matches: 150, rate: 91 },
  { month: "Jul", reports: 148, matches: 136, rate: 92 },
  { month: "Aug", reports: 224, matches: 208, rate: 93 },
  { month: "Sep", reports: 268, matches: 252, rate: 94 },
  { month: "Oct", reports: 251, matches: 236, rate: 94 },
  { month: "Nov", reports: 239, matches: 227, rate: 95 },
  { month: "Dec", reports: 215, matches: 204, rate: 95 },
];

const HEATMAP_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const HEATMAP_WINDOWS = ["08–12", "12–16", "16–20", "20–24"];
const HEATMAP_VALUES = [
  [38, 64, 52, 24],
  [44, 78, 61, 29],
  [51, 86, 69, 34],
  [49, 82, 74, 41],
  [62, 94, 88, 56],
  [35, 58, 72, 48],
  [22, 41, 49, 28],
];

function CategoryIcon({
  category,
  className,
}: {
  category: ItemCategory;
  className?: string;
}) {
  switch (category) {
    case "Electronics":
      return <Smartphone className={className} aria-hidden="true" />;
    case "IDs & Wallets":
      return <Wallet className={className} aria-hidden="true" />;
    case "Keys & Bags":
      return <KeyRound className={className} aria-hidden="true" />;
    case "Accessories":
      return <Watch className={className} aria-hidden="true" />;
    default:
      return <Briefcase className={className} aria-hidden="true" />;
  }
}

function StageBadge({
  status,
  locked,
}: {
  status: RecoveryStage;
  locked?: boolean;
}) {
  if (locked) {
    return (
      <span className="inline-flex items-center rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-bold text-rose-800">
        Escalated
      </span>
    );
  }
  const styles: Record<RecoveryStage, string> = {
    reported: "bg-slate-100 text-slate-700",
    ai_matched: "bg-amber-100 text-amber-900",
    quiz_sent: "bg-amber-200/80 text-amber-950",
    verified: "bg-[#10B981]/15 text-[#065F46]",
    recovered: "bg-slate-900 text-amber-300",
  };
  const meta = RECOVERY_STAGES.find((s) => s.key === status)!;
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold",
        styles[status]
      )}
    >
      {meta.shortLabel}
    </span>
  );
}

export function DetectiveCommandCenter() {
  const {
    reports,
    notices,
    auditLogs,
    telemetry,
    markAllNoticesRead,
    submitReport,
    verifyOwnership,
    confirmHandoff,
    triggerMatch,
  } = useFindoraStore();

  const [activeTab, setActiveTab] = useState<TabId>("command");
  const [scope, setScope] = useState<ScopeId>("all");
  const [selectedZone, setSelectedZone] = useState<string>(
    CAMPUS_ZONES[0].name
  );
  const [stageFilter, setStageFilter] = useState<RecoveryStage | "all">("all");
  const [typeFilter, setTypeFilter] = useState<"all" | "lost" | "found">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [bellOpen, setBellOpen] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportModalMode, setReportModalMode] = useState<ModalMode>("search");
  const [darkMode, setDarkMode] = useState(false);
  const [hoveredMonth, setHoveredMonth] = useState<number | null>(9);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelectedCaseId(null);
        setBellOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const triggerToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(null), 4200);
  };

  const openModal = (mode: ModalMode, zone?: string) => {
    if (zone) setSelectedZone(zone);
    setReportModalMode(mode);
    setReportModalOpen(true);
  };

  const scopedReports = useMemo(() => {
    if (scope === "lost") return reports.filter((r) => r.type === "lost");
    if (scope === "found") return reports.filter((r) => r.type === "found");
    return reports;
  }, [reports, scope]);

  const zoneCounts = useMemo(() => {
    if (telemetry?.zoneCounts) return telemetry.zoneCounts;
    const map: Record<string, { open: number; lost: number; found: number }> =
      {};
    for (const z of CAMPUS_ZONES) {
      map[z.name] = { open: 0, lost: 0, found: 0 };
    }
    for (const r of reports) {
      if (!map[r.location.zone]) continue;
      if (r.status !== "recovered") map[r.location.zone].open += 1;
      if (r.type === "lost") map[r.location.zone].lost += 1;
      else map[r.location.zone].found += 1;
    }
    return map;
  }, [reports, telemetry]);

  const activeZoneObj =
    CAMPUS_ZONES.find((z) => z.name === selectedZone) || CAMPUS_ZONES[0];

  const kpis = useMemo(() => {
    const activeCount = scopedReports.filter(
      (r) => r.status !== "recovered"
    ).length;
    const recoveredCount = scopedReports.filter(
      (r) => r.status === "recovered"
    ).length;
    const matchedCount = scopedReports.filter(
      (r) => STAGE_INDEX[r.status] >= STAGE_INDEX.ai_matched
    ).length;
    const verifiedCount = scopedReports.filter(
      (r) => STAGE_INDEX[r.status] >= STAGE_INDEX.verified
    ).length;
    const quizOrHigher = scopedReports.filter(
      (r) => STAGE_INDEX[r.status] >= STAGE_INDEX.quiz_sent
    ).length;

    return {
      activeCount,
      recoveredCount,
      matchRate: scopedReports.length
        ? Math.round((matchedCount / scopedReports.length) * 100)
        : 94,
      passRate: quizOrHigher
        ? Math.round((verifiedCount / quizOrHigher) * 100)
        : 88,
    };
  }, [scopedReports]);

  const categoryBreakdown = useMemo(() => {
    const counts: Record<ItemCategory, number> = {
      Electronics: 0,
      "IDs & Wallets": 0,
      "Keys & Bags": 0,
      Accessories: 0,
    };
    for (const r of scopedReports) {
      counts[r.category] = (counts[r.category] || 0) + 1;
    }
    const total = Math.max(1, scopedReports.length);
    return [
      {
        label: "Electronics",
        count: counts.Electronics,
        pct: Math.round((counts.Electronics / total) * 100),
        color: "#F59E0B",
      },
      {
        label: "IDs & Wallets",
        count: counts["IDs & Wallets"],
        pct: Math.round((counts["IDs & Wallets"] / total) * 100),
        color: "#12151C",
      },
      {
        label: "Keys & Bags",
        count: counts["Keys & Bags"],
        pct: Math.round((counts["Keys & Bags"] / total) * 100),
        color: "#D97706",
      },
      {
        label: "Accessories",
        count: counts.Accessories,
        pct: Math.round((counts.Accessories / total) * 100),
        color: "#64748B",
      },
    ];
  }, [scopedReports]);

  const filteredCases = useMemo(() => {
    return reports.filter((item) => {
      if (stageFilter !== "all" && item.status !== stageFilter) return false;
      if (typeFilter !== "all" && item.type !== typeFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const hay = `${item.id} ${item.title} ${item.location.zone} ${item.reporter.name} ${item.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [reports, stageFilter, typeFilter, searchQuery]);

  const selectedCase = useMemo(
    () => reports.find((r) => r.id === selectedCaseId) || null,
    [reports, selectedCaseId]
  );

  const unreadCount = notices.filter((n) => n.unread).length;

  const cardSurface = darkMode
    ? "border-slate-800 bg-slate-900 text-slate-50"
    : "border-[rgba(18,21,28,0.08)] bg-white text-[#12151C]";

  return (
    <div
      className={cn(
        "min-h-screen w-full transition-colors",
        darkMode
          ? "bg-[#0F1218] text-slate-50"
          : "bg-[#F6F3EC] text-[#12151C]"
      )}
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-xl focus:bg-[#D97706] focus:px-4 focus:py-2 focus:text-xs focus:font-bold focus:text-white"
      >
        Skip to main content
      </a>

      <header
        className={cn(
          "sticky top-0 z-30 border-b backdrop-blur-md",
          darkMode
            ? "border-slate-800 bg-slate-900/90"
            : "border-[rgba(18,21,28,0.08)] bg-[#FFFFFF]/92"
        )}
      >
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#12151C] text-[#F59E0B] shadow-sm">
              <Compass className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-extrabold tracking-tight">
                  FINDORA AI
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#10B981]/15 px-2 py-0.5 text-[10px] font-bold text-[#065F46]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                  Online
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                The Lost &amp; Found Detective · Command Center
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              className={cn(
                "flex h-9 w-9 items-center justify-center rounded-xl border transition-colors",
                darkMode
                  ? "border-slate-700 bg-slate-800 text-amber-400"
                  : "border-[rgba(18,21,28,0.1)] bg-white text-[#12151C] hover:bg-[#F6F3EC]"
              )}
              aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"}
            >
              {darkMode ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => openModal("search")}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#F59E0B] px-3.5 py-2 text-xs font-bold text-[#12151C] shadow-xs hover:bg-[#D97706] hover:text-white transition-colors"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              AI Search &amp; Report
            </button>

            <div className="relative">
              <button
                type="button"
                aria-expanded={bellOpen}
                aria-label={`Agent notifications (${unreadCount} unread)`}
                onClick={() => setBellOpen((o) => !o)}
                className={cn(
                  "relative flex h-9 w-9 items-center justify-center rounded-xl border transition-colors",
                  darkMode
                    ? "border-slate-700 bg-slate-800 text-slate-200"
                    : "border-[rgba(18,21,28,0.1)] bg-white text-[#12151C] hover:bg-[#F6F3EC]"
                )}
              >
                <Bell className="h-4 w-4" aria-hidden="true" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#D97706] text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                )}
              </button>

              {bellOpen && (
                <div
                  role="region"
                  aria-label="Agent notifications"
                  className="absolute right-0 mt-2 w-80 rounded-2xl border border-[rgba(18,21,28,0.1)] bg-white p-3 text-[#12151C] shadow-xl z-40"
                >
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-bold">
                      Agent Notifications
                    </span>
                    <button
                      type="button"
                      onClick={markAllNoticesRead}
                      className="text-[11px] font-semibold text-[#D97706] hover:underline"
                    >
                      Mark all read
                    </button>
                  </div>
                  <div className="max-h-72 space-y-2 overflow-y-auto">
                    {notices.map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => {
                          if (n.caseId) {
                            setSelectedCaseId(n.caseId);
                            setBellOpen(false);
                          }
                        }}
                        className={cn(
                          "w-full rounded-xl p-2.5 text-left transition-colors",
                          n.unread
                            ? "bg-amber-50/80 hover:bg-amber-100/70"
                            : "bg-[#F6F3EC] hover:bg-amber-50/40"
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold">{n.title}</span>
                          <span className="text-[10px] text-slate-400">
                            {n.time}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-600">
                          {n.detail}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        <nav
          aria-label="Command Center Tabs"
          className="mx-auto flex max-w-7xl items-center gap-1 overflow-x-auto px-4 pb-2.5 sm:px-6"
        >
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-all",
                  active
                    ? "bg-[#12151C] text-[#F59E0B] shadow-sm"
                    : darkMode
                      ? "text-slate-300 hover:bg-slate-800"
                      : "text-slate-600 hover:bg-[#F6F3EC] hover:text-[#12151C]"
                )}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {tab.label}
              </button>
            );
          })}
        </nav>
      </header>

      <main id="main-content" className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {activeTab === "command" && (
          <div className="space-y-6">
            {/* Overview Header + Scope Switcher */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-xl font-extrabold tracking-tight">
                  Detective Command Center
                </h1>
                <p className="text-xs text-slate-500">
                  Autonomous multimodal matching, spatial radar, and ownership verification across {CAMPUS_ZONES.length} campus zones
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div
                  role="group"
                  aria-label="Case scope filter"
                  className="inline-flex rounded-xl border border-[rgba(18,21,28,0.08)] bg-white p-1 text-[#12151C]"
                >
                  {SCOPES.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      aria-pressed={scope === s.id}
                      onClick={() => setScope(s.id)}
                      className={cn(
                        "rounded-lg px-3 py-1.5 text-xs font-semibold transition-all",
                        scope === s.id
                          ? "bg-[#12151C] text-[#F59E0B]"
                          : "text-slate-600 hover:text-[#12151C]"
                      )}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => openModal("lost", selectedZone)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#D97706] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#B45309] transition-colors"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Report Lost / Found
                </button>
              </div>
            </div>

            {/* 4-KPI Strip */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className={cn("rounded-2xl border p-4 shadow-xs", cardSurface)}>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-500">
                    Active Investigations
                  </span>
                  <Search className="h-4 w-4 text-[#D97706]" aria-hidden="true" />
                </div>
                <div className="mt-2 text-3xl font-extrabold">
                  {kpis.activeCount}
                </div>
                <p className="mt-1 text-[11px] font-medium text-slate-500">
                  Monitored by 4-agent pipeline
                </p>
              </div>

              <div className={cn("rounded-2xl border p-4 shadow-xs", cardSurface)}>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-500">
                    Recovered Items
                  </span>
                  <CheckCircle2 className="h-4 w-4 text-[#10B981]" aria-hidden="true" />
                </div>
                <div className="mt-2 text-3xl font-extrabold">
                  {kpis.recoveredCount}
                </div>
                <p className="mt-1 text-[11px] font-medium text-[#065F46]">
                  Verified PIN hand-offs completed
                </p>
              </div>

              <div className="rounded-2xl border border-amber-300/70 bg-amber-50 p-4 text-[#12151C] shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-amber-950">
                    AI Match Rate
                  </span>
                  <Sparkles className="h-4 w-4 text-[#D97706]" aria-hidden="true" />
                </div>
                <div className="mt-2 text-3xl font-extrabold">
                  {kpis.matchRate}%
                </div>
                <p className="mt-1 text-[11px] font-medium text-amber-900">
                  Visual + spatial + temporal score
                </p>
              </div>

              <div className={cn("rounded-2xl border p-4 shadow-xs", cardSurface)}>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-500">
                    Ownership Pass Rate
                  </span>
                  <ShieldCheck className="h-4 w-4 text-[#D97706]" aria-hidden="true" />
                </div>
                <div className="mt-2 text-3xl font-extrabold">
                  {kpis.passRate}%
                </div>
                <p className="mt-1 text-[11px] font-medium text-slate-500">
                  Max 2-attempt anti-guess guard
                </p>
              </div>
            </div>

            {/* Campus Spatial Radar Map + Case Investigation Feed */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              {/* Campus Spatial Radar Map */}
              <section
                aria-label="Campus Spatial Radar Map"
                className={cn(
                  "rounded-2xl border p-5 shadow-xs lg:col-span-5 flex flex-col justify-between",
                  cardSurface
                )}
              >
                <div>
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-bold">
                        Campus Spatial Radar Map
                      </h2>
                      <p className="text-xs text-slate-500">
                        Click a zone pin to filter or drop a report
                      </p>
                    </div>
                    <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                      {selectedZone}
                    </span>
                  </div>

                  <div className="relative h-56 w-full overflow-hidden rounded-xl border border-[rgba(18,21,28,0.1)] bg-[#F6F3EC]">
                    <svg
                      className="absolute inset-0 h-full w-full opacity-55"
                      xmlns="http://www.w3.org/2000/svg"
                      aria-hidden="true"
                    >
                      <defs>
                        <pattern
                          id="parchment-grid"
                          width="32"
                          height="32"
                          patternUnits="userSpaceOnUse"
                        >
                          <path
                            d="M 32 0 L 0 0 0 32"
                            fill="none"
                            stroke="#d6cfc2"
                            strokeWidth="0.7"
                          />
                        </pattern>
                      </defs>
                      <rect width="100%" height="100%" fill="url(#parchment-grid)" />
                      <path
                        d="M 0 120 Q 190 80 460 135"
                        fill="none"
                        stroke="#a89f8f"
                        strokeWidth="2"
                        strokeDasharray="5 5"
                      />
                      <path
                        d="M 180 0 Q 210 110 185 230"
                        fill="none"
                        stroke="#a89f8f"
                        strokeWidth="2"
                        strokeDasharray="5 5"
                      />
                    </svg>

                    {CAMPUS_ZONES.map((zone) => {
                      const counts = zoneCounts[zone.name] || {
                        open: 0,
                        lost: 0,
                        found: 0,
                      };
                      const isActive = zone.name === selectedZone;
                      return (
                        <button
                          key={zone.name}
                          type="button"
                          aria-pressed={isActive}
                          onClick={() => setSelectedZone(zone.name)}
                          style={{
                            left: `${zone.xPercent}%`,
                            top: `${zone.yPercent}%`,
                          }}
                          className={cn(
                            "absolute -translate-x-1/2 -translate-y-1/2 rounded-xl border px-2 py-1 text-left transition-all",
                            isActive
                              ? "z-20 scale-105 border-[#D97706] bg-[#12151C] text-white shadow-md"
                              : "z-10 border-[rgba(18,21,28,0.12)] bg-white/95 text-[#12151C] hover:border-[#F59E0B]"
                          )}
                        >
                          <div className="flex items-center gap-1">
                            <MapPin
                              className={cn(
                                "h-3 w-3 shrink-0",
                                isActive ? "text-[#F59E0B]" : "text-[#D97706]"
                              )}
                              aria-hidden="true"
                            />
                            <span className="text-[10px] font-bold whitespace-nowrap">
                              {zone.name}
                            </span>
                          </div>
                          <div
                            className={cn(
                              "text-[9px]",
                              isActive ? "text-amber-200" : "text-slate-500"
                            )}
                          >
                            {counts.open} open · {counts.lost}L/{counts.found}F
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#F6F3EC] px-3 py-2 text-[#12151C]">
                  <span className="text-[11px] font-semibold">
                    Desk: {activeZoneObj.desk}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openModal("lost", activeZoneObj.name)}
                      className="rounded-lg bg-[#12151C] px-2.5 py-1 text-[10px] font-bold text-[#F59E0B] hover:bg-slate-800"
                    >
                      + Lost
                    </button>
                    <button
                      type="button"
                      onClick={() => openModal("found", activeZoneObj.name)}
                      className="rounded-lg bg-[#F59E0B] px-2.5 py-1 text-[10px] font-bold text-[#12151C] hover:bg-[#D97706] hover:text-white"
                    >
                      + Found
                    </button>
                  </div>
                </div>
              </section>

              {/* Case Investigation Feed */}
              <section
                aria-label="Case Investigation Feed"
                className={cn(
                  "rounded-2xl border p-5 shadow-xs lg:col-span-7 flex flex-col justify-between",
                  cardSurface
                )}
              >
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold">
                      Case Investigation Feed
                    </h2>
                    <p className="text-xs text-slate-500">
                      Click any case to open the Ownership Verification Quiz drawer
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab("cases")}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#D97706] hover:underline"
                  >
                    Full Queue ({reports.length})
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>

                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {scopedReports.slice(0, 6).map((item) => {
                    const partner = item.matchedItemId
                      ? reports.find((r) => r.id === item.matchedItemId)
                      : findBestMatchForItem(item, reports)?.match;
                    const score = partner
                      ? computeMultimodalMatch(item, partner).totalScore
                      : null;

                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSelectedCaseId(item.id)}
                        className="flex w-full items-center justify-between gap-3 rounded-xl border border-[rgba(18,21,28,0.08)] bg-[#F6F3EC]/55 px-3 py-2.5 text-left text-[#12151C] hover:border-[#F59E0B] hover:bg-amber-50/50 transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white border border-[rgba(18,21,28,0.08)] text-[#D97706]">
                            <CategoryIcon
                              category={item.category}
                              className="h-4 w-4"
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-[11px] font-bold">
                                {item.id}
                              </span>
                              <span className="truncate text-xs font-bold">
                                {item.title}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {item.location.zone} ·{" "}
                              {formatRelativeTime(item.minutesAgo)}
                            </div>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          {score !== null && (
                            <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                              {score}% AI
                            </span>
                          )}
                          <StageBadge
                            status={item.status}
                            locked={item.locked}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            </div>

            {/* Analytics Row: AI Match Confidence Gauge + Monthly Recoveries & Matches */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div
                className={cn(
                  "rounded-2xl border p-5 shadow-xs lg:col-span-4 flex flex-col justify-between",
                  cardSurface
                )}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-bold">AI Match Confidence</h2>
                    <span className="rounded-full bg-[#10B981]/15 px-2 py-0.5 text-[11px] font-bold text-[#065F46]">
                      Verified
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Composite multimodal matching accuracy
                  </p>
                </div>

                <div className="my-5 flex flex-col items-center">
                  <svg viewBox="0 0 200 115" className="w-52" aria-hidden="true">
                    <path
                      d="M 20 100 A 80 80 0 0 1 180 100"
                      fill="none"
                      stroke="#E5E0D5"
                      strokeWidth="16"
                      strokeLinecap="round"
                    />
                    <path
                      d="M 20 100 A 80 80 0 0 1 180 100"
                      fill="none"
                      stroke="#F59E0B"
                      strokeWidth="16"
                      strokeLinecap="round"
                      strokeDasharray="251.2"
                      strokeDashoffset={251.2 * (1 - 0.94)}
                    />
                  </svg>
                  <div className="-mt-11 text-center">
                    <span className="text-3xl font-extrabold">94.2</span>
                    <span className="text-xs font-bold text-slate-400">
                      {" "}
                      / 100
                    </span>
                  </div>
                </div>

                <div className="space-y-1.5 rounded-xl bg-[#F6F3EC] p-3 text-[11px] text-[#12151C]">
                  <div className="flex justify-between">
                    <span>Visual &amp; Semantic (45%)</span>
                    <span className="font-bold">95%</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Spatial Proximity (25%)</span>
                    <span className="font-bold">92%</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Temporal Alignment (20%)</span>
                    <span className="font-bold">96%</span>
                  </div>
                </div>
              </div>

              <div
                className={cn(
                  "rounded-2xl border p-5 shadow-xs lg:col-span-8",
                  cardSurface
                )}
              >
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold">
                      Monthly Recoveries &amp; Matches
                    </h2>
                    <p className="text-xs text-slate-500">
                      Hover any month to inspect reports, AI matches, and recovery rate
                    </p>
                  </div>
                  {hoveredMonth !== null && (
                    <div className="rounded-xl bg-[#12151C] px-3 py-1.5 text-[11px] text-white">
                      <span className="font-bold text-[#F59E0B]">
                        {MONTHLY_RECOVERY_DATA[hoveredMonth].month}:
                      </span>{" "}
                      {MONTHLY_RECOVERY_DATA[hoveredMonth].reports} reports ·{" "}
                      {MONTHLY_RECOVERY_DATA[hoveredMonth].matches} matches (
                      {MONTHLY_RECOVERY_DATA[hoveredMonth].rate}%)
                    </div>
                  )}
                </div>

                <div className="flex h-48 items-end gap-2 pt-4">
                  {MONTHLY_RECOVERY_DATA.map((d, idx) => {
                    const isHovered = hoveredMonth === idx;
                    const heightPct = Math.round((d.reports / 280) * 100);
                    const matchPct = Math.round((d.matches / 280) * 100);
                    return (
                      <div
                        key={d.month}
                        onMouseEnter={() => setHoveredMonth(idx)}
                        className="flex flex-1 flex-col items-center gap-1.5 cursor-pointer"
                      >
                        <div className="relative flex h-36 w-full items-end justify-center gap-0.5">
                          <div
                            className={cn(
                              "w-2.5 rounded-t-md transition-all",
                              isHovered ? "bg-[#12151C]" : "bg-[#E5E0D5]"
                            )}
                            style={{ height: `${heightPct}%` }}
                          />
                          <div
                            className={cn(
                              "w-2.5 rounded-t-md transition-all",
                              isHovered ? "bg-[#D97706]" : "bg-[#F59E0B]/85"
                            )}
                            style={{ height: `${matchPct}%` }}
                          />
                        </div>
                        <span
                          className={cn(
                            "text-[10px] font-semibold",
                            isHovered ? "text-[#D97706]" : "text-slate-400"
                          )}
                        >
                          {d.month}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Bottom Row: Heatmap + Category Donut */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div
                className={cn(
                  "rounded-2xl border p-5 shadow-xs lg:col-span-6",
                  cardSurface
                )}
              >
                <h2 className="text-sm font-bold">
                  Peak Loss &amp; Found Hotspots
                </h2>
                <p className="mb-4 text-xs text-slate-500">
                  7-day × 4-time-window grid revealing peak loss windows
                </p>
                <div className="space-y-2">
                  <div className="grid grid-cols-5 gap-2 text-[10px] font-bold text-slate-400">
                    <div />
                    {HEATMAP_WINDOWS.map((w) => (
                      <div key={w} className="text-center">
                        {w}
                      </div>
                    ))}
                  </div>
                  {HEATMAP_DAYS.map((day, rIdx) => (
                    <div
                      key={day}
                      className="grid grid-cols-5 items-center gap-2"
                    >
                      <span className="text-[11px] font-semibold text-slate-500">
                        {day}
                      </span>
                      {HEATMAP_VALUES[rIdx].map((val, cIdx) => {
                        const bg =
                          val > 80
                            ? "bg-[#D97706] text-white"
                            : val > 60
                              ? "bg-[#F59E0B] text-[#12151C]"
                              : val > 40
                                ? "bg-amber-200 text-amber-950"
                                : "bg-[#F6F3EC] text-slate-600";
                        return (
                          <div
                            key={`${day}-${cIdx}`}
                            className={cn(
                              "flex h-7 items-center justify-center rounded-lg text-[10px] font-bold",
                              bg
                            )}
                          >
                            {val}
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>

              <div
                className={cn(
                  "rounded-2xl border p-5 shadow-xs lg:col-span-6 flex flex-col justify-between",
                  cardSurface
                )}
              >
                <div>
                  <h2 className="text-sm font-bold">Reports by Category</h2>
                  <p className="text-xs text-slate-500">
                    Live distribution across tracked item classes
                  </p>
                </div>

                <div className="my-4 flex flex-col items-center gap-6 sm:flex-row">
                  <div className="relative h-36 w-36 shrink-0">
                    <svg
                      viewBox="0 0 100 100"
                      className="h-full w-full -rotate-90"
                      aria-hidden="true"
                    >
                      {(() => {
                        let offset = 0;
                        const circ = 2 * Math.PI * 38;
                        return categoryBreakdown.map((cat) => {
                          const dash = (cat.pct / 100) * circ;
                          const el = (
                            <circle
                              key={cat.label}
                              cx="50"
                              cy="50"
                              r="38"
                              fill="none"
                              stroke={cat.color}
                              strokeWidth="14"
                              strokeDasharray={`${dash} ${circ - dash}`}
                              strokeDashoffset={-offset}
                            />
                          );
                          offset += dash;
                          return el;
                        });
                      })()}
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <span className="text-xl font-extrabold">
                        {scopedReports.length}
                      </span>
                      <span className="text-[10px] font-semibold text-slate-400">
                        Total Cases
                      </span>
                    </div>
                  </div>

                  <div className="w-full space-y-2.5">
                    {categoryBreakdown.map((cat) => (
                      <div
                        key={cat.label}
                        className="flex items-center justify-between text-xs"
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ background: cat.color }}
                          />
                          <span className="font-semibold">{cat.label}</span>
                        </div>
                        <span className="font-bold">
                          {cat.count} ({cat.pct}%)
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveTab("cases")}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#F6F3EC] py-2 text-xs font-bold text-[#12151C] hover:bg-amber-100 transition-colors"
                >
                  Inspect Full Case Queue
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Live Multi-Agent Trace Log */}
            <div className={cn("rounded-2xl border p-5 shadow-xs", cardSurface)}>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Cpu className="h-4 w-4 text-[#D97706]" aria-hidden="true" />
                  <h2 className="text-sm font-bold">
                    Live Multi-Agent Trace Log
                  </h2>
                  <span className="rounded-full bg-[#10B981]/15 px-2 py-0.5 text-[10px] font-bold text-[#065F46]">
                    {telemetry?.backendMode === "firestore"
                      ? "Cloud Firestore"
                      : "Server Vault (Online)"}
                  </span>
                </div>
                <span className="text-[11px] text-slate-500">
                  IntakeVisionAgent → SpatiotemporalMatchAgent → OwnershipGuardianAgent → RecoveryCoordinatorAgent
                </span>
              </div>
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {auditLogs.slice(0, 8).map((log) => (
                  <button
                    key={log.id}
                    type="button"
                    onClick={() => {
                      if (log.caseId.startsWith("#FND-")) {
                        setSelectedCaseId(log.caseId);
                      }
                    }}
                    className="flex w-full flex-wrap items-center justify-between gap-2 rounded-xl border border-[rgba(18,21,28,0.08)] bg-[#F6F3EC]/65 px-3 py-2 text-left text-xs text-[#12151C] hover:border-[#F59E0B] transition-colors"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="rounded-md bg-[#12151C] px-2 py-0.5 font-mono text-[10px] font-bold text-[#F59E0B]">
                        {log.agent}
                      </span>
                      <span className="font-mono font-bold">
                        {log.caseId}
                      </span>
                      <span className="truncate text-slate-600">
                        {log.decision}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-[10px] font-semibold text-slate-400">
                      {typeof log.confidence === "number" && (
                        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-900">
                          {log.confidence}% conf
                        </span>
                      )}
                      <span>{log.latencyMs}ms</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {(activeTab === "cases" ||
          activeTab === "vault" ||
          activeTab === "verifications") && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-xl font-extrabold">
                  {activeTab === "vault"
                    ? "Found Item Vault"
                    : activeTab === "verifications"
                      ? "Ownership Verifications"
                      : "Case Queue & Agentic Pipeline"}
                </h1>
                <p className="text-xs text-slate-500">
                  Select any case row to open the Evidence Dossier &amp; Ownership Guardian Drawer
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search
                    className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    aria-label="Search cases"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search #FND ID, item, zone..."
                    className="rounded-xl border border-[rgba(18,21,28,0.12)] bg-white pl-8 pr-3 py-1.5 text-xs text-[#12151C] focus:border-[#D97706] focus:outline-none"
                  />
                </div>
                <select
                  aria-label="Filter by report type"
                  value={typeFilter}
                  onChange={(e) =>
                    setTypeFilter(e.target.value as "all" | "lost" | "found")
                  }
                  className="rounded-xl border border-[rgba(18,21,28,0.12)] bg-white px-3 py-1.5 text-xs font-semibold text-[#12151C]"
                >
                  <option value="all">All Types</option>
                  <option value="lost">Lost</option>
                  <option value="found">Found</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setStageFilter("all")}
                className={cn(
                  "rounded-full px-3 py-1 text-xs font-semibold transition-colors",
                  stageFilter === "all"
                    ? "bg-[#12151C] text-[#F59E0B]"
                    : "bg-white text-slate-600 border border-[rgba(18,21,28,0.08)] hover:bg-amber-50"
                )}
              >
                All Stages ({reports.length})
              </button>
              {RECOVERY_STAGES.map((st) => {
                const count = reports.filter((r) => r.status === st.key).length;
                return (
                  <button
                    key={st.key}
                    type="button"
                    onClick={() => setStageFilter(st.key)}
                    className={cn(
                      "rounded-full px-3 py-1 text-xs font-semibold transition-colors",
                      stageFilter === st.key
                        ? "bg-[#F59E0B] text-[#12151C]"
                        : "bg-white text-slate-600 border border-[rgba(18,21,28,0.08)] hover:bg-amber-50"
                    )}
                  >
                    {st.label} ({count})
                  </button>
                );
              })}
            </div>

            <div className="overflow-hidden rounded-2xl border border-[rgba(18,21,28,0.08)] bg-white text-[#12151C] shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-100 bg-[#F6F3EC]/70 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Case ID</th>
                      <th className="px-4 py-3">Item &amp; Category</th>
                      <th className="px-4 py-3">Type</th>
                      <th className="px-4 py-3">Zone</th>
                      <th className="px-4 py-3">Reporter</th>
                      <th className="px-4 py-3">AI Match</th>
                      <th className="px-4 py-3">Stage</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredCases
                      .filter((c) =>
                        activeTab === "vault"
                          ? c.type === "found"
                          : activeTab === "verifications"
                            ? STAGE_INDEX[c.status] >= STAGE_INDEX.ai_matched
                            : true
                      )
                      .map((item) => {
                        const partner = item.matchedItemId
                          ? reports.find((r) => r.id === item.matchedItemId)
                          : findBestMatchForItem(item, reports)?.match;
                        const score = partner
                          ? computeMultimodalMatch(item, partner).totalScore
                          : null;

                        return (
                          <tr
                            key={item.id}
                            tabIndex={0}
                            onClick={() => setSelectedCaseId(item.id)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                setSelectedCaseId(item.id);
                              }
                            }}
                            className="cursor-pointer hover:bg-amber-50/45 transition-colors"
                          >
                            <td className="px-4 py-3 font-mono font-bold">
                              {item.id}
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2.5">
                                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F6F3EC] text-[#D97706]">
                                  <CategoryIcon
                                    category={item.category}
                                    className="h-4 w-4"
                                  />
                                </div>
                                <div>
                                  <div className="font-bold">{item.title}</div>
                                  <div className="text-[11px] text-slate-500">
                                    {item.category} ·{" "}
                                    {formatRelativeTime(item.minutesAgo)}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={cn(
                                  "rounded-full px-2 py-0.5 text-[10px] font-bold uppercase",
                                  item.type === "lost"
                                    ? "bg-rose-50 text-rose-700"
                                    : "bg-amber-100 text-amber-900"
                                )}
                              >
                                {item.type}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <div className="font-semibold">
                                {item.location.zone}
                              </div>
                              <div className="text-[10px] text-slate-400">
                                {item.location.specificSpot}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2">
                                <img
                                  src={item.reporter.avatarUrl}
                                  alt={item.reporter.name}
                                  className="h-6 w-6 rounded-full object-cover"
                                />
                                <span className="font-medium">
                                  {item.reporter.name}
                                </span>
                              </div>
                            </td>
                            <td className="px-4 py-3 font-bold text-[#D97706]">
                              {score !== null ? `${score}%` : "Scanning"}
                            </td>
                            <td className="px-4 py-3">
                              <StageBadge
                                status={item.status}
                                locked={item.locked}
                              />
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {(activeTab === "reporters" ||
          activeTab === "spatial" ||
          activeTab === "rules" ||
          activeTab === "settings") && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {activeTab === "reporters" &&
              reports.slice(0, 6).map((r) => (
                <div
                  key={r.id}
                  className={cn(
                    "flex items-center justify-between rounded-2xl border p-4 shadow-xs",
                    cardSurface
                  )}
                >
                  <div className="flex items-center gap-3">
                    <img
                      src={r.reporter.avatarUrl}
                      alt={r.reporter.name}
                      className="h-10 w-10 rounded-full object-cover"
                    />
                    <div>
                      <div className="text-sm font-bold">{r.reporter.name}</div>
                      <div className="text-xs text-slate-500">
                        {r.reporter.handle} · {r.location.zone}
                      </div>
                    </div>
                  </div>
                  <StageBadge status={r.status} locked={r.locked} />
                </div>
              ))}

            {activeTab === "spatial" &&
              CAMPUS_ZONES.map((z) => {
                const count = reports.filter(
                  (r) => r.location.zone === z.name
                ).length;
                return (
                  <div
                    key={z.name}
                    className={cn("rounded-2xl border p-5 shadow-xs", cardSurface)}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <MapPin className="h-4 w-4 text-[#D97706]" aria-hidden="true" />
                        <h3 className="text-sm font-bold">{z.name}</h3>
                      </div>
                      <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-900">
                        {count} cases
                      </span>
                    </div>
                    <p className="mt-2 text-xs text-slate-500">
                      Recovery Desk: {z.desk}
                    </p>
                  </div>
                );
              })}

            {activeTab === "rules" && (
              <>
                <div className={cn("rounded-2xl border p-5 shadow-xs", cardSurface)}>
                  <h3 className="text-sm font-bold">
                    Autonomous Multimodal Threshold (≥ 78%)
                  </h3>
                  <p className="mt-1 text-xs text-slate-500">
                    45% Visual/Semantic, 25% Spatial Adjacency, 20% Causal
                    Temporal, 10% Category. 55–77% triggers Near-Miss
                    Clarification; &lt;55% enters Watchlist.
                  </p>
                </div>
                <div className={cn("rounded-2xl border p-5 shadow-xs", cardSurface)}>
                  <h3 className="text-sm font-bold">
                    Ownership Guardian Anti-Brute-Force Guardrail
                  </h3>
                  <p className="mt-1 text-xs text-slate-500">
                    Caps verification attempts at 2 tries before escalating to{" "}
                    <code>escalated_security</code>. Strips secret attributes
                    and unverified PINs from all public GET endpoints.
                  </p>
                </div>
              </>
            )}

            {activeTab === "settings" && (
              <div
                className={cn(
                  "rounded-2xl border p-5 shadow-xs md:col-span-2",
                  cardSurface
                )}
              >
                <h3 className="text-sm font-bold">
                  FINDORA AI Workspace Settings
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  Storage Mode:{" "}
                  <strong>
                    {telemetry?.backendMode === "firestore"
                      ? "Cloud Firestore"
                      : "Deterministic In-Memory Vault"}
                  </strong>
                  . Campus Recovery Network active across 5 zones.
                </p>
              </div>
            )}
          </div>
        )}
      </main>

      <AnimatePresence>
        {selectedCase && (
          <CaseEvidenceDrawer
            key={selectedCase.id}
            item={selectedCase}
            allReports={reports}
            auditLogs={auditLogs.filter((l) => l.caseId === selectedCase.id)}
            onClose={() => setSelectedCaseId(null)}
            onVerifyQuiz={async (selectedIndex) => {
              const res = await verifyOwnership(selectedCase.id, selectedIndex);
              triggerToast(res.message);
              return res;
            }}
            onConfirmHandoff={async (pin) => {
              const res = await confirmHandoff(selectedCase.id, pin);
              triggerToast(res.message);
              return res;
            }}
            onRunMatch={async () => {
              const res = await triggerMatch(selectedCase.id);
              triggerToast(
                res?.matchedCaseId
                  ? `Matched ${selectedCase.id} with ${res.matchedCaseId}!`
                  : `SpatiotemporalMatchAgent completed sweep for ${selectedCase.id}.`
              );
            }}
          />
        )}
      </AnimatePresence>

      <div aria-live="polite" className="sr-only">
        {toastMsg || ""}
      </div>

      <AnimatePresence>
        {toastMsg && (
          <motion.div
            role="status"
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            className="fixed bottom-5 right-5 z-50 flex items-center gap-2.5 rounded-2xl bg-[#12151C] px-4 py-3 text-xs font-semibold text-white shadow-xl"
          >
            <Sparkles className="h-4 w-4 text-[#F59E0B]" aria-hidden="true" />
            <span>{toastMsg}</span>
          </motion.div>
        )}
      </AnimatePresence>

      <ReportItemModal
        open={reportModalOpen}
        defaultType={reportModalMode}
        defaultZone={selectedZone}
        reports={reports}
        onClose={() => setReportModalOpen(false)}
        onSelectMatch={(caseId) => setSelectedCaseId(caseId)}
        onSubmit={async (input) => {
          const res = await submitReport(input);
          if (res.matchResult?.matchedCaseId && res.matchResult.breakdown) {
            triggerToast(
              `AI Match (${res.matchResult.breakdown.totalScore}%)! ${res.report?.id} paired with ${res.matchResult.matchedCaseId}.`
            );
          } else if (res.report) {
            triggerToast(
              `${res.report.id} added to Case Queue via 4-agent pipeline.`
            );
          }
        }}
      />
    </div>
  );
}

function CaseEvidenceDrawer({
  item,
  allReports,
  auditLogs,
  onClose,
  onVerifyQuiz,
  onConfirmHandoff,
  onRunMatch,
}: {
  item: PublicSafeReport;
  allReports: PublicSafeReport[];
  auditLogs: AgentAuditEntry[];
  onClose: () => void;
  onVerifyQuiz: (selectedIndex: number) => Promise<{
    verified: boolean;
    locked: boolean;
    status: string;
    attemptsRemaining: number;
    handoffPin?: string;
    handoffSpot?: string;
    message: string;
  }>;
  onConfirmHandoff: (pin: string) => Promise<{
    recovered: boolean;
    status: string;
    message: string;
  }>;
  onRunMatch: () => Promise<void>;
}) {
  const bestMatch = useMemo(() => {
    if (item.matchedItemId) {
      const partner = allReports.find((r) => r.id === item.matchedItemId);
      if (partner) {
        return {
          match: partner,
          breakdown: computeMultimodalMatch(item, partner),
        };
      }
    }
    return findBestMatchForItem(item, allReports);
  }, [item, allReports]);

  const [piiBlurred, setPiiBlurred] = useState(
    Boolean(item.privacyRedacted || item.hasSensitivePII)
  );
  const [imgFailed, setImgFailed] = useState(false);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [submittingQuiz, setSubmittingQuiz] = useState(false);
  const [quizFeedback, setQuizFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);

  const currentIdx = STAGE_INDEX[item.status];
  const currentMeta = RECOVERY_STAGES[currentIdx];

  const handleVerifyQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedOption === null || item.locked) return;
    setSubmittingQuiz(true);
    try {
      const res = await onVerifyQuiz(selectedOption);
      setQuizFeedback({
        ok: res.verified,
        message: res.message,
      });
    } finally {
      setSubmittingQuiz(false);
    }
  };

  const handleConfirmPin = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await onConfirmHandoff(pinInput.trim());
    if (res.recovered) {
      setPinError(null);
    } else {
      setPinError(res.message);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex justify-end bg-[#12151C]/45 backdrop-blur-xs"
      onClick={onClose}
    >
      <motion.aside
        role="dialog"
        aria-modal="true"
        aria-labelledby={`dossier-title-${item.id}`}
        initial={{ x: "100%" }}
        animate={{ x: 0 }}
        exit={{ x: "100%" }}
        transition={{ type: "spring", damping: 28, stiffness: 280 }}
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-xl flex-col bg-white text-[#12151C] shadow-2xl"
      >
        <div className="flex items-start justify-between border-b border-[rgba(18,21,28,0.08)] p-5">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-extrabold">
                {item.id}
              </span>
              <StageBadge status={item.status} locked={item.locked} />
              <span className="rounded-full bg-[#F6F3EC] px-2 py-0.5 text-[10px] font-bold uppercase text-slate-700">
                {item.type}
              </span>
            </div>
            <h2
              id={`dossier-title-${item.id}`}
              className="mt-1 text-base font-extrabold"
            >
              {item.title}
            </h2>
            <p className="text-xs text-slate-500">
              {item.location.zone} ({item.location.specificSpot}) ·{" "}
              {formatRelativeTime(item.minutesAgo)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-[#F6F3EC] hover:text-[#12151C]"
            aria-label="Close evidence dossier"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          <div className="rounded-2xl border border-[rgba(18,21,28,0.08)] bg-[#F6F3EC] p-4">
            <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">
              5-Stage Agentic Recovery Workflow
            </h3>
            <div className="grid grid-cols-5 gap-1.5">
              {RECOVERY_STAGES.map((st, idx) => {
                const done = idx <= currentIdx;
                return (
                  <div key={st.key} className="text-center">
                    <div
                      className={cn(
                        "mx-auto mb-1.5 flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold",
                        done
                          ? "bg-[#12151C] text-[#F59E0B]"
                          : "bg-white text-slate-400 border border-slate-200"
                      )}
                    >
                      {st.step}
                    </div>
                    <span
                      className={cn(
                        "block text-[10px] font-semibold leading-tight",
                        done ? "text-[#12151C]" : "text-slate-400"
                      )}
                    >
                      {st.shortLabel}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-[rgba(18,21,28,0.08)] bg-[#12151C]">
            <div className="relative h-44 w-full overflow-hidden bg-slate-800">
              {!imgFailed && item.imageUrl ? (
                <img
                  src={item.imageUrl}
                  alt={item.title}
                  onError={() => setImgFailed(true)}
                  className={cn(
                    "h-full w-full object-cover transition-all duration-300",
                    piiBlurred ? "blur-md scale-105" : ""
                  )}
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-slate-400">
                  <CategoryIcon category={item.category} className="h-12 w-12" />
                </div>
              )}

              {(item.privacyRedacted || item.hasSensitivePII) && (
                <button
                  type="button"
                  onClick={() => setPiiBlurred((b) => !b)}
                  className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-[#12151C]/90 px-3 py-1.5 text-[11px] font-bold text-white backdrop-blur-md hover:bg-[#12151C]"
                >
                  {piiBlurred ? (
                    <Eye className="h-3.5 w-3.5 text-[#F59E0B]" aria-hidden="true" />
                  ) : (
                    <EyeOff className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                  )}
                  Privacy Shield:{" "}
                  {piiBlurred ? "PII Auto-Blurred" : "Preview Unblurred"}
                </button>
              )}
            </div>
            <div className="px-4 py-2.5 text-xs text-slate-300">
              <span className="truncate block">{item.description}</span>
            </div>
          </div>

          {(item.nearMissPrompt || bestMatch?.breakdown.nearMissPrompt) && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950">
              <ShieldAlert className="h-4 w-4 shrink-0 text-[#D97706] mt-0.5" aria-hidden="true" />
              <div>
                <div className="font-bold">Near-Miss Clarification</div>
                <p className="mt-0.5 text-amber-900">
                  {item.nearMissPrompt || bestMatch?.breakdown.nearMissPrompt}
                </p>
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-amber-200 bg-amber-50/55 p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#12151C]">
                  Explainable Multimodal Match Breakdown
                </h3>
                <p className="text-[11px] text-slate-600">
                  {bestMatch
                    ? `Paired candidate: ${bestMatch.match.id} (${bestMatch.match.title})`
                    : "Scanning incoming reports for candidate match"}
                </p>
              </div>
              <div className="rounded-xl bg-[#12151C] px-3 py-1.5 text-center text-[#F59E0B]">
                <div className="text-sm font-extrabold">
                  {bestMatch ? `${bestMatch.breakdown.totalScore}%` : "—"}
                </div>
                <div className="text-[9px] uppercase tracking-wider text-amber-200">
                  AI Score
                </div>
              </div>
            </div>

            {bestMatch && (
              <div className="mt-3 space-y-2">
                {[
                  {
                    label: "Visual / Semantic (45%)",
                    val: bestMatch.breakdown.visualScore,
                  },
                  {
                    label: `Spatial Graph Proximity (25% · ${bestMatch.breakdown.distanceMeters}m)`,
                    val: bestMatch.breakdown.spatialScore,
                  },
                  {
                    label: `Temporal Alignment (20% · ${Math.abs(bestMatch.breakdown.timeDeltaMinutes)}m delta)`,
                    val: bestMatch.breakdown.temporalScore,
                  },
                  {
                    label: "Category (10%)",
                    val: bestMatch.breakdown.attributeScore,
                  },
                ].map((metric) => (
                  <div key={metric.label}>
                    <div className="flex justify-between text-[11px] font-semibold text-slate-700">
                      <span>{metric.label}</span>
                      <span>{metric.val}%</span>
                    </div>
                    <div className="mt-1 h-1.5 w-full rounded-full bg-amber-100">
                      <div
                        className="h-1.5 rounded-full bg-[#D97706]"
                        style={{ width: `${metric.val}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-[rgba(18,21,28,0.08)] bg-white p-4">
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-[#D97706]" aria-hidden="true" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#12151C]">
                  Ownership Guardian Quiz
                </h3>
              </div>
              {STAGE_INDEX[item.status] >= STAGE_INDEX.verified &&
                item.verificationPin && (
                  <span className="rounded-lg bg-[#10B981]/15 px-2.5 py-1 font-mono text-xs font-extrabold text-[#065F46]">
                    PIN: {item.verificationPin}
                  </span>
                )}
            </div>

            {item.locked && (
              <div className="mb-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-900">
                Security Lockout (escalated_security):{" "}
                {item.escalatedReason ||
                  "Exceeded maximum 2 verification attempts."}
              </div>
            )}

            <p className="mb-3 text-xs font-semibold text-[#12151C]">
              {item.verificationQuiz.question}
            </p>

            <form onSubmit={handleVerifyQuiz} className="space-y-2">
              {item.verificationQuiz.options.map((opt, idx) => {
                const chosen = selectedOption === idx;
                return (
                  <label
                    key={opt}
                    className={cn(
                      "flex cursor-pointer items-center gap-2.5 rounded-xl border p-2.5 text-xs transition-all",
                      chosen
                        ? "border-[#D97706] bg-amber-50 font-semibold text-[#12151C]"
                        : "border-[rgba(18,21,28,0.1)] bg-white text-slate-700 hover:border-amber-300"
                    )}
                  >
                    <input
                      type="radio"
                      name={`quiz-${item.id}`}
                      checked={chosen}
                      disabled={item.locked}
                      onChange={() => setSelectedOption(idx)}
                      className="accent-[#D97706]"
                    />
                    <span>{opt}</span>
                  </label>
                );
              })}

              <div className="flex items-center justify-between gap-2 pt-2">
                <span className="text-[11px] text-slate-400">
                  Attempts: {item.attemptCount}/2 · {item.handoffSpot}
                </span>
                <button
                  type="submit"
                  disabled={
                    selectedOption === null || item.locked || submittingQuiz
                  }
                  className="shrink-0 rounded-xl bg-[#F59E0B] px-4 py-2 text-xs font-bold text-[#12151C] hover:bg-[#D97706] hover:text-white disabled:opacity-40 transition-colors"
                >
                  {submittingQuiz ? "Verifying..." : "Verify Ownership"}
                </button>
              </div>
            </form>

            {quizFeedback && (
              <div
                aria-live="polite"
                className={cn(
                  "mt-3 flex items-start gap-2 rounded-xl p-3 text-xs font-medium",
                  quizFeedback.ok
                    ? "bg-[#10B981]/15 text-[#065F46]"
                    : "bg-rose-50 text-rose-900"
                )}
              >
                {quizFeedback.ok ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981] mt-0.5" aria-hidden="true" />
                ) : (
                  <ShieldAlert className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" aria-hidden="true" />
                )}
                <span>{quizFeedback.message}</span>
              </div>
            )}
          </div>

          {item.status === "verified" && (
            <div className="rounded-2xl border border-[#10B981]/30 bg-[#10B981]/10 p-4">
              <div className="flex items-center gap-2 mb-2">
                <Lock className="h-4 w-4 text-[#065F46]" aria-hidden="true" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#065F46]">
                  PIN Hand-off Confirmation
                </h3>
              </div>
              <p className="text-xs text-[#065F46] mb-3">
                Enter 4-digit Hand-off PIN (
                <strong>{item.verificationPin}</strong>) at{" "}
                <strong>{item.handoffSpot}</strong> to complete recovery.
              </p>
              <form
                onSubmit={handleConfirmPin}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  maxLength={4}
                  aria-label="4-digit hand-off PIN"
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  placeholder="4-digit PIN"
                  className="w-36 rounded-xl border border-[rgba(18,21,28,0.15)] bg-white px-3 py-2 font-mono text-xs font-bold tracking-widest text-[#12151C] focus:border-[#D97706] focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded-xl bg-[#12151C] px-4 py-2 text-xs font-bold text-[#F59E0B] hover:bg-slate-800 transition-colors"
                >
                  Confirm Hand-off
                </button>
              </form>
              {pinError && (
                <p className="mt-2 text-[11px] font-semibold text-rose-600">
                  {pinError}
                </p>
              )}
            </div>
          )}

          {auditLogs.length > 0 && (
            <div className="rounded-2xl border border-[rgba(18,21,28,0.08)] bg-[#F6F3EC] p-4">
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                Case Agent Audit Trail
              </h3>
              <div className="space-y-1.5">
                {auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex items-center justify-between gap-2 text-[11px]"
                  >
                    <span className="font-mono font-bold text-[#12151C]">
                      {log.agent}
                    </span>
                    <span className="truncate text-slate-600 flex-1">
                      {log.decision}
                    </span>
                    <span className="text-slate-400">{log.latencyMs}ms</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="border-t border-[rgba(18,21,28,0.08)] bg-[#F6F3EC] p-4 flex items-center justify-between gap-3">
          <div className="text-xs text-slate-600">
            Desk:{" "}
            <span className="font-semibold text-[#12151C]">
              {item.handoffSpot || item.location.zone}
            </span>
          </div>
          {item.status === "reported" ? (
            <button
              type="button"
              onClick={onRunMatch}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#F59E0B] px-4 py-2.5 text-xs font-bold text-[#12151C] hover:bg-[#D97706] hover:text-white transition-colors"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {currentMeta.nextActionLabel}
            </button>
          ) : item.status === "recovered" ? (
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#10B981]/15 px-4 py-2 text-xs font-bold text-[#065F46]">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              Recovery Complete
            </span>
          ) : (
            <span className="text-xs font-semibold text-slate-600">
              {currentMeta.description}
            </span>
          )}
        </div>
      </motion.aside>
    </motion.div>
  );
}
