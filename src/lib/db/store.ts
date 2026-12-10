import {
  RecoveryStage,
  SEED_REPORTS,
} from "@/lib/findora-engine";
import {
  ServerReportRecord,
  isValidStageTransition,
} from "@/lib/ai/integrity";

export type AgentName =
  | "IntakeVisionAgent"
  | "SpatiotemporalMatchAgent"
  | "OwnershipGuardianAgent"
  | "RecoveryCoordinatorAgent";

export interface AgentAuditEntry {
  id: string;
  agent: AgentName;
  caseId: string;
  action: string;
  decision: string;
  latencyMs: number;
  confidence?: number;
  timestamp: string;
}

export interface ServerNotification {
  id: string;
  title: string;
  detail: string;
  time: string;
  unread: boolean;
  caseId?: string;
  channel: "in_app" | "webhook";
}

interface FindoraDbState {
  backendMode: "firestore" | "memory";
  reports: ServerReportRecord[];
  reportIndex: Map<string, ServerReportRecord>;
  auditLogs: AgentAuditEntry[];
  notifications: ServerNotification[];
  watchlist: string[];
}

const globalForDb = globalThis as unknown as {
  __findoraDb?: FindoraDbState;
};

function createInitialDb(): FindoraDbState {
  const hasFirestoreEnv = Boolean(
    process.env.FIREBASE_PROJECT_ID &&
      process.env.FIREBASE_CLIENT_EMAIL &&
      process.env.FIREBASE_PRIVATE_KEY
  );

  const initialReports: ServerReportRecord[] = SEED_REPORTS.map((r) => ({
    ...r,
    privacyRedacted: Boolean(r.hasSensitivePII),
    attemptCount: 0,
    locked: false,
  }));

  const now = Date.now();
  const initialLogs: AgentAuditEntry[] = [
    {
      id: "aud-1",
      agent: "IntakeVisionAgent",
      caseId: "#FND-10481",
      action: "Extract visual tags & secret micro-details",
      decision: "Extracted 6 visual tags, 2 secret attributes; PII=false",
      latencyMs: 38,
      timestamp: new Date(now - 24 * 60000).toISOString(),
    },
    {
      id: "aud-2",
      agent: "SpatiotemporalMatchAgent",
      caseId: "#FND-10482",
      action: "Multimodal sweep against open Found vault",
      decision: "Auto-matched #FND-10482 ↔ #FND-10481 (score >= 78%)",
      latencyMs: 21,
      confidence: 96,
      timestamp: new Date(now - 22 * 60000).toISOString(),
    },
    {
      id: "aud-3",
      agent: "OwnershipGuardianAgent",
      caseId: "#FND-10482",
      action: "Verify claimant challenge response",
      decision: "Passed (attempt 1/2). Issued cryptographic PIN 4821.",
      latencyMs: 14,
      confidence: 100,
      timestamp: new Date(now - 18 * 60000).toISOString(),
    },
    {
      id: "aud-4",
      agent: "RecoveryCoordinatorAgent",
      caseId: "#FND-10482",
      action: "Schedule safe locker & dispatch notifications",
      decision: "Assigned Library North Atrium Desk · Locker #2",
      latencyMs: 11,
      timestamp: new Date(now - 17 * 60000).toISOString(),
    },
  ];

  const initialNotices: ServerNotification[] = [
    {
      id: "n-1",
      title: "Autonomous Match Found (96%)",
      detail: "#FND-10482 AirPods Pro 2 paired with #FND-10481 in Main Library.",
      time: "18m ago",
      unread: true,
      caseId: "#FND-10482",
      channel: "in_app",
    },
    {
      id: "n-2",
      title: "Verification Quiz Dispatched",
      detail: "OwnershipGuardianAgent sent challenge to @amara_o for #FND-10480.",
      time: "42m ago",
      unread: true,
      caseId: "#FND-10480",
      channel: "in_app",
    },
  ];

  return {
    backendMode: hasFirestoreEnv ? "firestore" : "memory",
    reports: initialReports,
    reportIndex: new Map(initialReports.map((r) => [r.id, r])),
    auditLogs: initialLogs,
    notifications: initialNotices,
    watchlist: ["#FND-10474", "#FND-10473"],
  };
}

function getDb(): FindoraDbState {
  if (!globalForDb.__findoraDb) {
    globalForDb.__findoraDb = createInitialDb();
  }
  return globalForDb.__findoraDb;
}

export const dbStore = {
  getBackendMode(): "firestore" | "memory" {
    return getDb().backendMode;
  },

  listReports(): ServerReportRecord[] {
    return getDb().reports;
  },

  getReport(caseId: string): ServerReportRecord | undefined {
    return getDb().reportIndex.get(caseId);
  },

  insertReport(record: ServerReportRecord): ServerReportRecord {
    const db = getDb();
    db.reports = [record, ...db.reports];
    db.reportIndex.set(record.id, record);
    return record;
  },

  updateReport(
    caseId: string,
    updater: (current: ServerReportRecord) => ServerReportRecord
  ): ServerReportRecord | null {
    const db = getDb();
    const current = db.reportIndex.get(caseId);
    if (!current) return null;
    const updated = updater(current);
    db.reportIndex.set(caseId, updated);
    const idx = db.reports.findIndex((r) => r.id === caseId);
    if (idx !== -1) db.reports[idx] = updated;
    return updated;
  },

  resetForTest(): void {
    globalForDb.__findoraDb = createInitialDb();
  },

  transitionStage(
    caseId: string,
    toStage: RecoveryStage | "escalated_security",
    patch?: Partial<ServerReportRecord>
  ): ServerReportRecord | null {
    const current = this.getReport(caseId);
    if (!current) return null;
    const currentStage = current.locked ? "escalated_security" : current.status;
    if (!isValidStageTransition(currentStage, toStage)) {
      return null;
    }
    return this.updateReport(caseId, (r) => ({
      ...r,
      ...patch,
      status: toStage === "escalated_security" ? r.status : toStage,
      locked: toStage === "escalated_security" ? true : r.locked,
    }));
  },

  addToWatchlist(caseId: string): void {
    const db = getDb();
    if (!db.watchlist.includes(caseId)) {
      db.watchlist.push(caseId);
    }
  },

  getWatchlist(): string[] {
    return getDb().watchlist;
  },

  appendAuditLog(
    entry: Omit<AgentAuditEntry, "id" | "timestamp">
  ): AgentAuditEntry {
    const db = getDb();
    const full: AgentAuditEntry = {
      ...entry,
      id: `aud-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      timestamp: new Date().toISOString(),
    };
    db.auditLogs = [full, ...db.auditLogs].slice(0, 80);
    return full;
  },

  listAuditLogs(): AgentAuditEntry[] {
    return getDb().auditLogs;
  },

  addNotification(
    notice: Omit<ServerNotification, "id" | "time" | "unread">
  ): ServerNotification {
    const db = getDb();
    const full: ServerNotification = {
      ...notice,
      id: `n-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      time: "Just now",
      unread: true,
    };
    db.notifications = [full, ...db.notifications].slice(0, 40);
    return full;
  },

  listNotifications(): ServerNotification[] {
    return getDb().notifications;
  },

  markAllNotificationsRead(): void {
    const db = getDb();
    db.notifications = db.notifications.map((n) => ({ ...n, unread: false }));
  },
};
