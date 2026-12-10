import React from 'react';
import {
  ArrowRight,
  Database,
  FilePlus2,
  GitCompare,
  MapPin,
  SearchCheck,
  ShieldCheck,
} from 'lucide-react';
import {
  formatTimestamp,
  type AuditLogRecord,
  type FoundReport,
  type InvestigationRecord,
  type LostReport,
  type MatchRecord,
  type NavSection,
  type OwnershipClaim,
  type RecoveryRecord,
} from '../types/findora.ts';
import { DetectiveMapView } from './DetectiveMapView.tsx';

interface CommandCenterViewProps {
  lostReports: LostReport[];
  foundReports: FoundReport[];
  matches: MatchRecord[];
  claims: OwnershipClaim[];
  recoveries: RecoveryRecord[];
  investigations: InvestigationRecord[];
  auditLogs: AuditLogRecord[];
  includeDemo: boolean;
  onToggleIncludeDemo: (v: boolean) => void;
  onSeedDemo: () => Promise<void>;
  seedingDemo: boolean;
  onNavigate: (tab: NavSection) => void;
  onOpenDossier: (target: { reportId: string; sourceType: 'lost' | 'found'; matchId?: string }) => void;
}

export const CommandCenterView: React.FC<CommandCenterViewProps> = ({
  lostReports,
  foundReports,
  matches,
  claims,
  recoveries,
  investigations,
  auditLogs,
  includeDemo,
  onToggleIncludeDemo,
  onSeedDemo,
  seedingDemo,
  onNavigate,
  onOpenDossier,
}) => {
  const filterDemo = <T extends { isDemo: boolean }>(arr: T[]) =>
    includeDemo ? arr : arr.filter((i) => !i.isDemo);

  const vLost = filterDemo(lostReports);
  const vFound = filterDemo(foundReports);
  const vMatches = filterDemo(matches);
  const vClaims = filterDemo(claims);
  const vRecoveries = filterDemo(recoveries);
  const vInvestigations = filterDemo(investigations);
  const vAudit = filterDemo(auditLogs);

  const hasDemoRecords =
    lostReports.some((r) => r.isDemo) || foundReports.some((r) => r.isDemo);

  const recoveredCount = Math.max(
    vLost.filter((r) => r.status === 'recovered').length,
    vRecoveries.filter((r) => r.status === 'recovered').length,
  );
  const pendingClaimsCount = vClaims.filter(
    (c) => c.status === 'verification_pending' || c.status === 'verification_under_review',
  ).length;
  const activeInvestigationsCount = vInvestigations.filter(
    (i) => i.status !== 'completed' && i.status !== 'closed',
  ).length;

  const kpis = [
    { label: 'Lost Reports', value: vLost.length, accent: 'text-rose-400', tab: 'report-lost' as NavSection },
    { label: 'Found Reports', value: vFound.length, accent: 'text-cyan-400', tab: 'report-found' as NavSection },
    { label: 'Potential Matches', value: vMatches.length, accent: 'text-amber-300', tab: 'match-intelligence' as NavSection },
    { label: 'Recovered Items', value: recoveredCount, accent: 'text-emerald-400', tab: 'recovery-center' as NavSection },
    { label: 'Pending Claims', value: pendingClaimsCount, accent: 'text-sky-300', tab: 'ownership-guardian' as NavSection },
    { label: 'Active Investigations', value: activeInvestigationsCount, accent: 'text-slate-100', tab: 'investigations' as NavSection },
  ];

  const recentDiscoveries = [...vFound].slice(0, 4);
  const topMatches = [...vMatches]
    .sort((a, b) => b.compatibilityScore - a.compatibilityScore)
    .slice(0, 4);

  return (
    <div className="space-y-6">
      {/* Header row with data-source transparency & demo seed control */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold text-white">Detective Command Center</h2>
          <p className="text-sm text-slate-400 mt-0.5">
            Live metrics computed strictly from Cloud Firestore records.
            {hasDemoRecords && includeDemo ? ' Clearly labeled demo records are currently included.' : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {hasDemoRecords && (
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-900/90 border border-slate-800">
              <button
                type="button"
                onClick={() => onToggleIncludeDemo(true)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  includeDemo ? 'bg-slate-800 text-cyan-300' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                All Records (Incl. Demo)
              </button>
              <button
                type="button"
                onClick={() => onToggleIncludeDemo(false)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  !includeDemo ? 'bg-slate-800 text-cyan-300' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Live Only
              </button>
            </div>
          )}

          {!hasDemoRecords && (
            <button
              type="button"
              disabled={seedingDemo}
              onClick={onSeedDemo}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs font-medium text-slate-200 hover:border-cyan-400/60 hover:text-cyan-300 transition-colors whitespace-nowrap"
            >
              <Database className="w-3.5 h-3.5 text-cyan-400" />
              {seedingDemo ? 'Loading Demo Dataset...' : 'Load Labeled Demo Dataset'}
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigate('report-lost')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#EF233C] text-white text-xs font-semibold hover:bg-rose-500 transition-colors whitespace-nowrap"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            Report Lost Item
          </button>

          <button
            type="button"
            onClick={() => onNavigate('report-found')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 transition-colors whitespace-nowrap"
          >
            <SearchCheck className="w-3.5 h-3.5" />
            Report Found Item
          </button>
        </div>
      </div>

      {/* 6 Real KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        {kpis.map((kpi) => (
          <button
            key={kpi.label}
            type="button"
            onClick={() => onNavigate(kpi.tab)}
            className="findora-panel findora-panel-hover rounded-xl p-4 text-left space-y-2"
          >
            <p className="text-xs text-slate-400 truncate">{kpi.label}</p>
            <p className={`text-2xl font-bold font-mono-tabular ${kpi.accent}`}>{kpi.value}</p>
          </button>
        ))}
      </div>

      {/* Centerpiece Interactive Detective Map */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold text-white flex items-center gap-2">
            <MapPin className="w-4 h-4 text-cyan-400" />
            Campus Spatial Intelligence
          </h3>
          <button
            type="button"
            onClick={() => onNavigate('detective-map')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-400 hover:text-cyan-300"
          >
            Expand Full Detective Map
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
        <DetectiveMapView
          lostReports={vLost}
          foundReports={vFound}
          matches={vMatches}
          compact
          onOpenDossier={onOpenDossier}
        />
      </section>

      {/* Bottom 3-Column Operational Feeds */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Recent Found Discoveries */}
        <div className="findora-panel rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">Recent Found Discoveries</h3>
            <button
              type="button"
              onClick={() => onNavigate('report-found')}
              className="text-xs text-cyan-400 hover:text-cyan-300"
            >
              Add Found
            </button>
          </div>
          {recentDiscoveries.length === 0 ? (
            <p className="text-xs text-slate-400 py-4">
              No found reports recorded yet. File a found item report or load the labeled demo dataset to explore matching.
            </p>
          ) : (
            <ul className="divide-y divide-slate-800/80">
              {recentDiscoveries.map((item) => (
                <li key={item.id} className="py-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-100 truncate">
                      {item.itemName}
                      {item.isDemo ? ' (Demo)' : ''}
                    </p>
                    <p className="text-xs text-slate-400 truncate mt-0.5">
                      {item.category} · {item.locationName}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenDossier({ reportId: item.id, sourceType: 'found' })}
                    className="text-xs text-cyan-400 hover:text-cyan-300 whitespace-nowrap shrink-0"
                  >
                    Dossier
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Match Intelligence Preview */}
        <div className="findora-panel rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <GitCompare className="w-4 h-4 text-amber-300" />
              Match Intelligence
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('match-intelligence')}
              className="text-xs text-cyan-400 hover:text-cyan-300"
            >
              View All
            </button>
          </div>
          {topMatches.length === 0 ? (
            <p className="text-xs text-slate-400 py-4">
              No candidate matches generated yet. Open AI Match Intelligence to evaluate active lost and found reports.
            </p>
          ) : (
            <ul className="divide-y divide-slate-800/80">
              {topMatches.map((m) => {
                const lost = lostReports.find((r) => r.id === m.lostReportId);
                return (
                  <li key={m.id} className="py-3 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-100 truncate">
                        {lost?.itemName ?? m.lostReportId}
                        {m.isDemo ? ' (Demo)' : ''}
                      </p>
                      <p className="text-xs text-slate-400 mt-0.5">
                        {m.classification} · {m.confidenceLevel} confidence
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="font-mono-tabular text-sm font-semibold text-amber-300">
                        {m.compatibilityScore}%
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onOpenDossier({
                            reportId: m.lostReportId,
                            sourceType: 'lost',
                            matchId: m.id,
                          })
                        }
                        className="block text-[11px] text-cyan-400 hover:text-cyan-300 mt-0.5"
                      >
                        Compare
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Verified Activity & Recovery Trail */}
        <div className="findora-panel rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              Recent Verified Activity
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('recovery-center')}
              className="text-xs text-cyan-400 hover:text-cyan-300"
            >
              Recoveries
            </button>
          </div>
          {vAudit.length === 0 ? (
            <p className="text-xs text-slate-400 py-4">
              No recorded activity yet. Real actions such as report filings, matches, claims, and human reviews appear here chronologically.
            </p>
          ) : (
            <ul className="divide-y divide-slate-800/80">
              {vAudit.slice(0, 5).map((entry) => (
                <li key={entry.id} className="py-2.5 space-y-0.5">
                  <p className="text-xs text-slate-200 leading-snug">{entry.summary}</p>
                  <p className="text-[11px] text-slate-500 font-mono-tabular">
                    {entry.actorRole} · {formatTimestamp(entry.createdAt)}
                    {entry.isDemo ? ' · Demo' : ''}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};
