"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  Compass,
  Lock,
  MapPin,
  Moon,
  Radar,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Sun,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  AVATAR_URLS,
  CAMPUS_ZONES,
  computeMatchScore,
  formatRelativeTime,
} from "@/lib/findora-engine";
import { useFindoraStore } from "@/lib/findora-store";
import { ModalMode, ReportItemModal } from "@/components/ui/report-modal";

const PHRASES = [
  "matched by AI.",
  "verified safely.",
  "returned fast.",
  "tracked live.",
];

const AGENT_MODES = [
  {
    id: "ai_photo",
    name: "AI Photo Match",
    subtitle: "Visual + metadata scan",
    eta: "96% match",
    badge: "45% visual",
    icon: Camera,
  },
  {
    id: "zone_radar",
    name: "Zone Radar",
    subtitle: "Nearby reports within 200m & 3h",
    eta: "18m delta",
    badge: "25% spatial",
    icon: Radar,
  },
  {
    id: "safe_locker",
    name: "Safe Locker",
    subtitle: "Campus security desk drop-off",
    eta: "PIN ready",
    badge: "Verified hand-off",
    icon: Lock,
  },
] as const;

const RECOVERY_STEPS = [
  "Running AI match",
  "Ownership verified",
  "Finder en route",
  "Item recovered",
] as const;

export function FindoraSpatialPortal() {
  const { reports, telemetry, submitReport } = useFindoraStore();
  const [phraseIdx, setPhraseIdx] = useState(0);
  const [tickerIdx, setTickerIdx] = useState(0);
  const [selectedZone, setSelectedZone] = useState(CAMPUS_ZONES[0].name);
  const [droppedPinZone, setDroppedPinZone] = useState<string>(
    CAMPUS_ZONES[0].name
  );
  const [selectedMode, setSelectedMode] = useState<string>(AGENT_MODES[0].id);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalType, setModalType] = useState<ModalMode>("search");
  const [darkMode, setDarkMode] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [holding, setHolding] = useState(false);
  const [holdProgress, setHoldProgress] = useState(0);
  const [recoveryStepIdx, setRecoveryStepIdx] = useState<number>(-1);
  const holdTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => {
      setPhraseIdx((i) => (i + 1) % PHRASES.length);
    }, 2600);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => {
      setTickerIdx((i) => (i + 1) % CAMPUS_ZONES.length);
    }, 3200);
    return () => window.clearInterval(id);
  }, []);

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

  const featuredCase = useMemo(() => {
    const inZone = reports.filter((r) => r.location.zone === selectedZone);
    const verified =
      inZone.find((r) => r.verificationPin) || inZone[0] || reports[0];
    const partner = verified?.matchedItemId
      ? reports.find((r) => r.id === verified.matchedItemId)
      : reports.find(
          (r) => r.id !== verified?.id && r.type !== verified?.type
        );
    const breakdown =
      verified && partner ? computeMatchScore(verified, partner) : null;
    return {
      caseItem: verified,
      partner,
      confidence: breakdown ? breakdown.totalScore : 94,
      pin: verified?.verificationPin || "4821",
    };
  }, [reports, selectedZone]);

  useEffect(() => {
    if (!holding) {
      if (holdTimerRef.current) window.clearInterval(holdTimerRef.current);
      if (holdProgress < 100) setHoldProgress(0);
      return;
    }
    holdTimerRef.current = window.setInterval(() => {
      setHoldProgress((prev) => {
        if (prev >= 100) {
          window.clearInterval(holdTimerRef.current!);
          setHolding(false);
          setRecoveryStepIdx(0);
          return 100;
        }
        return prev + 8;
      });
    }, 35);
    return () => {
      if (holdTimerRef.current) window.clearInterval(holdTimerRef.current);
    };
  }, [holding, holdProgress]);

  useEffect(() => {
    if (recoveryStepIdx < 0 || recoveryStepIdx >= RECOVERY_STEPS.length - 1) {
      return;
    }
    const timer = window.setTimeout(() => {
      setRecoveryStepIdx((s) => s + 1);
    }, 1150);
    return () => window.clearTimeout(timer);
  }, [recoveryStepIdx]);

  const triggerToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(null), 4200);
  };

  const openModal = (type: ModalMode, zoneName?: string) => {
    if (zoneName) setSelectedZone(zoneName);
    setModalType(type);
    setModalOpen(true);
  };

  const liveZone = CAMPUS_ZONES[tickerIdx];
  const liveCount = zoneCounts[liveZone.name]?.open ?? 2;

  return (
    <div
      className={cn(
        "min-h-screen w-full overflow-x-hidden transition-colors",
        darkMode
          ? "bg-[#070d0b] text-emerald-50"
          : "bg-[#f6f8f7] text-slate-900"
      )}
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-xl focus:bg-emerald-700 focus:px-4 focus:py-2 focus:text-xs focus:font-bold focus:text-white"
      >
        Skip to main content
      </a>

      <header
        className={cn(
          "sticky top-0 z-30 border-b backdrop-blur-md",
          darkMode
            ? "border-white/10 bg-[#0b1411]/85"
            : "border-slate-200/80 bg-white/85"
        )}
      >
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm">
              <Compass className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <span className="text-sm font-extrabold tracking-tight">
                FINDORA AI
              </span>
              <span className="ml-2 hidden rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-600 sm:inline-block">
                Lost &amp; Found Detective
              </span>
            </div>
          </div>

          <nav aria-label="Primary" className="hidden items-center gap-1.5 md:flex">
            <Link
              href="/"
              aria-current="page"
              className="rounded-lg bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-700"
            >
              Live Map
            </Link>
            <Link
              href="/dashboard"
              className={cn(
                "rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
                darkMode
                  ? "text-slate-300 hover:bg-white/10"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              )}
            >
              Detective Command
            </Link>
            <button
              type="button"
              onClick={() => openModal("search")}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-emerald-600 hover:bg-emerald-500/10 transition-colors"
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              AI Search &amp; Report
            </button>
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              className={cn(
                "flex h-9 w-9 items-center justify-center rounded-xl border transition-opacity hover:opacity-80",
                darkMode
                  ? "border-white/15 bg-white/5 text-amber-400"
                  : "border-slate-200 bg-white text-slate-600"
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
              className={cn(
                "rounded-xl border px-3 py-2 text-xs font-semibold md:hidden",
                darkMode
                  ? "border-white/15 bg-white/5 text-white"
                  : "border-slate-200 bg-white text-slate-900"
              )}
            >
              AI Search
            </button>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors"
            >
              Open Command Center
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </header>

      <main
        id="main-content"
        className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:py-12"
      >
        <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12">
          {/* Left Column: Hero Copy, Live Zone Ticker & Interactive Spatial Radar */}
          <div className="lg:col-span-7 space-y-6">
            <div
              className={cn(
                "inline-flex items-center gap-2.5 rounded-full border px-3.5 py-1.5 shadow-sm",
                darkMode
                  ? "border-white/10 bg-white/5"
                  : "border-slate-200 bg-white"
              )}
            >
              <span className="relative flex h-2.5 w-2.5" aria-hidden="true">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
              </span>
              <span className="text-xs font-semibold text-slate-500">
                Live Zone:
              </span>
              <AnimatePresence mode="wait">
                <motion.button
                  key={liveZone.name}
                  type="button"
                  onClick={() => {
                    setSelectedZone(liveZone.name);
                    setDroppedPinZone(liveZone.name);
                  }}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.25 }}
                  className="text-xs font-bold hover:text-emerald-600"
                >
                  {liveZone.name} · {liveCount} active cases
                </motion.button>
              </AnimatePresence>
            </div>

            <div className="space-y-3">
              <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl lg:text-[54px] lg:leading-[1.06]">
                Lost items,{" "}
                <span className="block text-emerald-600">
                  <AnimatePresence mode="wait">
                    <motion.span
                      key={PHRASES[phraseIdx]}
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -12 }}
                      transition={{
                        type: "spring",
                        stiffness: 260,
                        damping: 22,
                      }}
                      className="inline-block"
                    >
                      {PHRASES[phraseIdx]}
                    </motion.span>
                  </AnimatePresence>
                </span>
              </h1>
              <p
                className={cn(
                  "max-w-xl text-sm leading-relaxed sm:text-base",
                  darkMode ? "text-slate-300" : "text-slate-600"
                )}
              >
                Tap any zone on the spatial radar to drop a Lost or Found pin.
                FINDORA&apos;s 4-agent pipeline cross-matches photos,
                descriptions, timestamps, and locations—then verifies ownership
                with secret challenge questions before hand-off.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => openModal("lost", selectedZone)}
                className="inline-flex items-center gap-2 rounded-2xl bg-slate-900 px-5 py-3 text-xs font-bold text-white shadow-lg hover:bg-emerald-700 transition-colors"
              >
                <MapPin className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                Drop Pin in {selectedZone}
              </button>
              <Link
                href="/dashboard"
                className={cn(
                  "inline-flex items-center gap-2 rounded-2xl border px-5 py-3 text-xs font-bold transition-colors",
                  darkMode
                    ? "border-white/15 bg-white/5 text-white hover:bg-white/10"
                    : "border-slate-200 bg-white text-slate-900 hover:bg-slate-50"
                )}
              >
                Open Command Center
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>

            <div className="flex flex-wrap items-center gap-6 pt-1">
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-0.5 text-amber-500" aria-hidden="true">
                  {[0, 1, 2, 3, 4].map((i) => (
                    <Star key={i} className="h-3.5 w-3.5 fill-current" />
                  ))}
                </div>
                <span className="text-xs font-bold">4.9</span>
                <span className="text-xs text-slate-500">
                  from 2,400+ verified recoveries
                </span>
              </div>
              <div className="hidden h-4 w-px bg-slate-300 sm:block" />
              <div className="flex items-baseline gap-1.5">
                <span className="text-sm font-extrabold text-emerald-600">
                  94%
                </span>
                <span className="text-xs text-slate-500">
                  AI match accuracy
                </span>
              </div>
            </div>

            {/* Interactive Campus Spatial Radar */}
            <section
              aria-label="Interactive Campus Spatial Radar"
              className={cn(
                "rounded-3xl border p-4 shadow-sm",
                darkMode
                  ? "border-white/10 bg-[#0f1915]"
                  : "border-slate-200 bg-white"
              )}
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Interactive Campus Spatial Radar
                  </h2>
                  <p className="text-xs text-slate-500">
                    Select a zone pin to inspect live matches or report an item
                  </p>
                </div>
                <div className="flex items-center gap-2 text-[11px] font-semibold">
                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-rose-700">
                    <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                    Lost
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-emerald-700">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                    Found
                  </span>
                </div>
              </div>

              <div className="relative h-64 w-full overflow-hidden rounded-2xl border border-slate-200 bg-gradient-to-br from-emerald-50/70 via-slate-50 to-sky-50/70">
                <svg
                  className="absolute inset-0 h-full w-full opacity-45"
                  xmlns="http://www.w3.org/2000/svg"
                  aria-hidden="true"
                >
                  <defs>
                    <pattern
                      id="fnd-grid"
                      width="36"
                      height="36"
                      patternUnits="userSpaceOnUse"
                    >
                      <path
                        d="M 36 0 L 0 0 0 36"
                        fill="none"
                        stroke="#cbd5e1"
                        strokeWidth="0.7"
                      />
                    </pattern>
                  </defs>
                  <rect width="100%" height="100%" fill="url(#fnd-grid)" />
                  <path
                    d="M 0 140 Q 220 95 580 155"
                    fill="none"
                    stroke="#94a3b8"
                    strokeWidth="2"
                    strokeDasharray="6 6"
                  />
                  <path
                    d="M 210 0 Q 250 130 220 260"
                    fill="none"
                    stroke="#94a3b8"
                    strokeWidth="2"
                    strokeDasharray="6 6"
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
                      onClick={() => {
                        setSelectedZone(zone.name);
                        setDroppedPinZone(zone.name);
                        setRecoveryStepIdx(-1);
                        setHoldProgress(0);
                      }}
                      style={{
                        left: `${zone.xPercent}%`,
                        top: `${zone.yPercent}%`,
                      }}
                      className={cn(
                        "absolute -translate-x-1/2 -translate-y-1/2 rounded-2xl border px-2.5 py-1.5 text-left transition-all",
                        isActive
                          ? "z-20 scale-105 border-emerald-600 bg-slate-900 text-white shadow-lg"
                          : "z-10 border-slate-200 bg-white/95 text-slate-800 hover:border-emerald-400 hover:shadow-md"
                      )}
                    >
                      <div className="flex items-center gap-1.5">
                        {droppedPinZone === zone.name && (
                          <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
                            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                            <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
                          </span>
                        )}
                        <MapPin
                          className={cn(
                            "h-3.5 w-3.5 shrink-0",
                            isActive ? "text-emerald-400" : "text-emerald-600"
                          )}
                          aria-hidden="true"
                        />
                        <span className="text-[11px] font-bold whitespace-nowrap">
                          {zone.name}
                        </span>
                      </div>
                      <div
                        className={cn(
                          "mt-0.5 flex items-center gap-1.5 text-[10px]",
                          isActive ? "text-slate-300" : "text-slate-500"
                        )}
                      >
                        <span>{counts.lost}L</span>
                        <span>·</span>
                        <span>{counts.found}F</span>
                        <span className="rounded bg-emerald-500/20 px-1 font-semibold text-emerald-600">
                          {counts.open} open
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-100/80 px-3.5 py-2.5 text-slate-900">
                <div className="text-xs">
                  <span className="font-bold">{activeZoneObj.name}</span>
                  <span className="mx-1.5 text-slate-400">|</span>
                  <span className="text-slate-600">
                    Safe Desk: {activeZoneObj.desk}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openModal("lost", activeZoneObj.name)}
                    className="rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-700 transition-colors"
                  >
                    + Lost Here
                  </button>
                  <button
                    type="button"
                    onClick={() => openModal("found", activeZoneObj.name)}
                    className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 transition-colors"
                  >
                    + Found Here
                  </button>
                </div>
              </div>
            </section>
          </div>

          {/* Right Column: Field Recovery Lens */}
          <div className="lg:col-span-5 flex justify-center lg:justify-end">
            <aside
              aria-label="FINDORA Field Recovery Lens"
              className="w-full max-w-[380px] rounded-[38px] border-[6px] border-slate-900 bg-white p-4 text-slate-900 shadow-2xl"
            >
              <div className="mb-3 flex items-center justify-between px-1">
                <span className="text-[11px] font-bold text-slate-900">
                  FINDORA Lens
                </span>
                <div className="h-4 w-20 rounded-full bg-slate-900" aria-hidden="true" />
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                  <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                  Live
                </span>
              </div>

              {featuredCase.caseItem && (
                <div className="mb-3 rounded-2xl border border-slate-100 bg-slate-50 p-3">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-mono font-bold text-slate-700">
                      {featuredCase.caseItem.id} · Pin @ {activeZoneObj.name}
                    </span>
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-bold text-emerald-800">
                      {featuredCase.confidence}% AI Match
                    </span>
                  </div>
                  <p className="mt-1 text-xs font-bold text-slate-900 line-clamp-1">
                    {featuredCase.caseItem.title}
                  </p>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
                    <span>
                      {activeZoneObj.etaMinutes * 85}m away ·{" "}
                      {activeZoneObj.etaMinutes} min walk
                    </span>
                    <span>
                      {formatRelativeTime(featuredCase.caseItem.minutesAgo)}
                    </span>
                  </div>
                </div>
              )}

              <div className="space-y-2 mb-3">
                <p className="px-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Autonomous Agent Modes
                </p>
                {AGENT_MODES.map((mode) => {
                  const Icon = mode.icon;
                  const active = selectedMode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSelectedMode(mode.id)}
                      className={cn(
                        "flex w-full items-center justify-between rounded-2xl border p-2.5 text-left transition-all",
                        active
                          ? "border-emerald-500 bg-emerald-50/70 shadow-sm"
                          : "border-slate-100 bg-white hover:border-slate-200"
                      )}
                    >
                      <div className="flex items-center gap-2.5">
                        <div
                          className={cn(
                            "flex h-9 w-9 items-center justify-center rounded-xl",
                            active
                              ? "bg-emerald-600 text-white"
                              : "bg-slate-100 text-slate-600"
                          )}
                        >
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </div>
                        <div>
                          <div className="text-xs font-bold text-slate-900">
                            {mode.name}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {mode.subtitle}
                          </div>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-xs font-extrabold text-emerald-700">
                          {mode.eta}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {mode.badge}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="mb-3 rounded-2xl border border-slate-200 bg-slate-900 p-3 text-white">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <img
                      src={
                        featuredCase.partner?.reporter.avatarUrl ||
                        AVATAR_URLS[1]
                      }
                      alt="Matched Finder"
                      className="h-9 w-9 rounded-full object-cover ring-2 ring-emerald-400"
                    />
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold">
                          {featuredCase.partner?.reporter.name ||
                            "Campus Recovery Desk"}
                        </span>
                        <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                      </div>
                      <p className="text-[10px] text-slate-300">
                        {activeZoneObj.desk}
                      </p>
                    </div>
                  </div>
                  <div className="rounded-xl bg-white/10 px-2.5 py-1 text-center">
                    <div className="text-[9px] uppercase tracking-wider text-emerald-300">
                      Verify PIN
                    </div>
                    <div className="font-mono text-sm font-extrabold tracking-widest text-white">
                      {featuredCase.pin}
                    </div>
                  </div>
                </div>
              </div>

              {recoveryStepIdx >= 0 && (
                <div
                  aria-live="polite"
                  className="mb-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-2.5"
                >
                  <div className="grid grid-cols-4 gap-1">
                    {RECOVERY_STEPS.map((label, idx) => {
                      const done = idx <= recoveryStepIdx;
                      return (
                        <div key={label} className="text-center">
                          <div
                            className={cn(
                              "mx-auto mb-1 h-1.5 w-full rounded-full transition-colors",
                              done ? "bg-emerald-600" : "bg-emerald-200"
                            )}
                          />
                          <span
                            className={cn(
                              "block text-[9px] leading-tight font-semibold",
                              done ? "text-emerald-900" : "text-emerald-600/70"
                            )}
                          >
                            {label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <button
                type="button"
                onMouseDown={() => {
                  setRecoveryStepIdx(-1);
                  setHolding(true);
                }}
                onMouseUp={() => setHolding(false)}
                onMouseLeave={() => setHolding(false)}
                onTouchStart={() => {
                  setRecoveryStepIdx(-1);
                  setHolding(true);
                }}
                onTouchEnd={() => setHolding(false)}
                onClick={() => {
                  if (recoveryStepIdx < 0 && holdProgress === 0) {
                    setHoldProgress(100);
                    setRecoveryStepIdx(0);
                  }
                }}
                className="relative w-full overflow-hidden rounded-2xl bg-emerald-600 py-3.5 text-center text-xs font-bold text-white shadow-md hover:bg-emerald-700 transition-colors select-none"
              >
                <span
                  className="absolute inset-y-0 left-0 bg-emerald-800/60 transition-all duration-75"
                  style={{ width: `${holdProgress}%` }}
                />
                <span className="relative z-10 inline-flex items-center justify-center gap-2">
                  {recoveryStepIdx === RECOVERY_STEPS.length - 1 ? (
                    <>
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      Item Recovered · PIN {featuredCase.pin} Confirmed
                    </>
                  ) : recoveryStepIdx >= 0 ? (
                    <>
                      <Sparkles className="h-4 w-4 animate-spin" aria-hidden="true" />
                      {RECOVERY_STEPS[recoveryStepIdx]}...
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                      Hold to Verify &amp; Claim
                    </>
                  )}
                </span>
              </button>
            </aside>
          </div>
        </div>
      </main>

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
            className="fixed bottom-5 right-5 z-50 flex items-center gap-2.5 rounded-2xl bg-slate-900 px-4 py-3 text-xs font-semibold text-white shadow-xl"
          >
            <Sparkles className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            <span>{toastMsg}</span>
          </motion.div>
        )}
      </AnimatePresence>

      <ReportItemModal
        open={modalOpen}
        defaultType={modalType}
        defaultZone={selectedZone}
        reports={reports}
        onClose={() => setModalOpen(false)}
        onSubmit={async (input) => {
          const res = await submitReport(input);
          if (res.matchResult?.matchedCaseId && res.matchResult.breakdown) {
            triggerToast(
              `AI Match (${res.matchResult.breakdown.totalScore}%)! ${res.report?.id} paired with ${res.matchResult.matchedCaseId}.`
            );
          } else if (res.report) {
            triggerToast(
              `${res.report.id} logged in ${res.report.location.zone} via IntakeVisionAgent.`
            );
          }
        }}
      />
    </div>
  );
}
