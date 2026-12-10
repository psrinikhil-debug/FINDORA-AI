"use client";

import { useCallback, useEffect, useState } from "react";
import { ItemCategory, SEED_REPORTS } from "./findora-engine";
import { PublicSafeReport, sanitizeReportForPublic } from "./ai/integrity";
import type { AgentAuditEntry, ServerNotification } from "./db/store";

export type FindoraNotice = ServerNotification;

export interface NewReportInput {
  title: string;
  type: "lost" | "found";
  category: ItemCategory;
  zone: string;
  specificSpot: string;
  description: string;
  secretDetail: string;
  reporterName?: string;
}

export interface TelemetrySnapshot {
  backendMode: "firestore" | "memory";
  kpis: {
    activeCount: number;
    recoveredCount: number;
    matchRate: number;
    passRate: number;
    aiConfidence: number;
  };
  zoneCounts: Record<string, { open: number; lost: number; found: number }>;
  auditLogs: AgentAuditEntry[];
  notifications: ServerNotification[];
  watchlist: string[];
}

const FALLBACK_PUBLIC_REPORTS: PublicSafeReport[] = SEED_REPORTS.map((r) =>
  sanitizeReportForPublic({
    ...r,
    privacyRedacted: Boolean(r.hasSensitivePII),
    attemptCount: 0,
    locked: false,
  })
);

export function useFindoraStore() {
  const [reports, setReports] = useState<PublicSafeReport[]>(
    FALLBACK_PUBLIC_REPORTS
  );
  const [notices, setNotices] = useState<FindoraNotice[]>([]);
  const [auditLogs, setAuditLogs] = useState<AgentAuditEntry[]>([]);
  const [telemetry, setTelemetry] = useState<TelemetrySnapshot | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const [repRes, telRes] = await Promise.all([
        fetch("/api/reports", { cache: "no-store" }),
        fetch("/api/telemetry", { cache: "no-store" }),
      ]);
      if (repRes.ok) {
        const repData = await repRes.json();
        if (Array.isArray(repData.reports)) {
          setReports(repData.reports);
        }
      }
      if (telRes.ok) {
        const telData = (await telRes.json()) as TelemetrySnapshot;
        setTelemetry(telData);
        if (Array.isArray(telData.notifications)) {
          setNotices(telData.notifications);
        }
        if (Array.isArray(telData.auditLogs)) {
          setAuditLogs(telData.auditLogs);
        }
      }
    } catch {
      // Keep fallback state if offline
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const markAllNoticesRead = useCallback(async () => {
    setNotices((prev) => prev.map((n) => ({ ...n, unread: false })));
    try {
      await fetch("/api/telemetry", { method: "POST" });
    } catch {
      // Ignore
    }
  }, []);

  const submitReport = useCallback(
    async (input: NewReportInput) => {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const data = await res.json();
      await refresh();
      return {
        ok: res.ok,
        report: data.report as PublicSafeReport | null,
        matchResult: data.matchResult as {
          tier: string;
          matchedCaseId: string | null;
          breakdown: { totalScore: number } | null;
          nearMissPrompt?: string;
        } | null,
        trace: (data.trace || []) as AgentAuditEntry[],
      };
    },
    [refresh]
  );

  const verifyOwnership = useCallback(
    async (caseId: string, selectedIndex: number) => {
      const res = await fetch("/api/agents/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ caseId, selectedIndex }),
      });
      const data = await res.json();
      await refresh();
      return data as {
        verified: boolean;
        locked: boolean;
        status: string;
        attemptsRemaining: number;
        handoffPin?: string;
        handoffSpot?: string;
        message: string;
        audit: AgentAuditEntry;
      };
    },
    [refresh]
  );

  const confirmHandoff = useCallback(
    async (caseId: string, pin: string) => {
      const res = await fetch("/api/agents/handoff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ caseId, pin }),
      });
      const data = await res.json();
      await refresh();
      return data as {
        recovered: boolean;
        status: string;
        message: string;
        audit: AgentAuditEntry;
      };
    },
    [refresh]
  );

  const triggerMatch = useCallback(
    async (caseId: string) => {
      const res = await fetch("/api/agents/match", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ caseId }),
      });
      const data = await res.json();
      await refresh();
      return data;
    },
    [refresh]
  );

  return {
    reports,
    notices,
    auditLogs,
    telemetry,
    loading,
    refresh,
    markAllNoticesRead,
    submitReport,
    verifyOwnership,
    confirmHandoff,
    triggerMatch,
  };
}
