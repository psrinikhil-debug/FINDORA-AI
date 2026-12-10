import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileSearch,
  GitCompare,
  Play,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  type FoundReport,
  type LostReport,
  type MatchRecord,
  type UserProfile,
} from '../types/findora.ts';
import { evaluateMatchesOnServer } from '../services/apiClient.ts';
import { saveMatchRecord } from '../services/firestoreService.ts';
import type { CandidateMatchResult } from '../services/matchingEngine.ts';

interface MatchIntelligenceViewProps {
  profile: UserProfile;
  lostReports: LostReport[];
  foundReports: FoundReport[];
  matches: MatchRecord[];
  onRefresh: () => Promise<void>;
  onOpenDossier: (target: { reportId: string; sourceType: 'lost' | 'found'; matchId?: string }) => void;
  onStartClaim: (matchId: string) => void;
}

export const MatchIntelligenceView: React.FC<MatchIntelligenceViewProps> = ({
  profile,
  lostReports,
  foundReports,
  matches,
  onRefresh,
  onOpenDossier,
  onStartClaim,
}) => {
  const [running, setRunning] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<CandidateMatchResult[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [classificationFilter, setClassificationFilter] = useState<string>('All');

  const handleRunEngine = async () => {
    setRunning(true);
    setError(null);
    setNotice(null);
    try {
      const existingIds = matches.map((m) => m.id);
      const { candidates: foundCandidates } = await evaluateMatchesOnServer(
        lostReports,
        foundReports,
        existingIds,
        30,
      );
      setCandidates(foundCandidates);
      setNotice(
        foundCandidates.length > 0
          ? `Found ${foundCandidates.length} new candidate match(es) across active reports.`
          : 'No new unmatched pairs exceeded the 30% compatibility threshold.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Matching engine failed.');
    } finally {
      setRunning(false);
    }
  };

  const handlePersistCandidate = async (candidate: CandidateMatchResult) => {
    setSavingId(candidate.matchId);
    setError(null);
    try {
      await saveMatchRecord({
        lostReport: candidate.lostReport,
        foundReport: candidate.foundReport,
        breakdown: candidate.breakdown,
        actorId: profile.uid,
        actorRole: profile.role,
      });
      setCandidates((prev) => prev.filter((c) => c.matchId !== candidate.matchId));
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save match record.');
    } finally {
      setSavingId(null);
    }
  };

  const filteredMatches = matches.filter((m) =>
    classificationFilter === 'All' ? true : m.classification === classificationFilter,
  );

  const scoreTone = (score: number) => {
    if (score >= 75) return 'text-emerald-400';
    if (score >= 52) return 'text-amber-300';
    return 'text-slate-300';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold text-white">AI Match Intelligence</h2>
          <p className="text-sm text-slate-400 mt-0.5">
            Deterministic, explainable scoring across Category (20%), Visual Attributes (30%), Description (20%), Location (15%), and Time (15%) with automatic missing-evidence weight normalization.
          </p>
        </div>

        <button
          type="button"
          disabled={running}
          onClick={handleRunEngine}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-cyan-500 text-slate-950 font-semibold text-sm hover:bg-cyan-400 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
        >
          <Play className="w-4 h-4" />
          {running ? 'Evaluating Active Reports...' : 'Run Matching Engine'}
        </button>
      </div>

      {/* Mandatory disclaimer */}
      <div className="findora-panel rounded-xl p-4 flex items-start gap-3 text-xs text-slate-300">
        <ShieldAlert className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          Compatibility scores reflect structured attribute, text, spatial, and temporal overlap—not direct pixel-to-pixel image similarity. A high score is never proof of ownership; every claim requires private Ownership Guardian verification and human reviewer approval.
        </p>
      </div>

      {error && (
        <div role="alert" className="p-4 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div role="status" className="p-4 rounded-xl bg-cyan-950/40 border border-cyan-500/30 text-xs text-cyan-200 flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
          <span>{notice}</span>
        </div>
      )}

      {/* Unsaved New Candidate Matches */}
      {candidates.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-cyan-300">
            Newly Discovered Candidate Pairs ({candidates.length})
          </h3>
          <div className="grid grid-cols-1 gap-4">
            {candidates.map((cand) => (
              <div key={cand.matchId} className="findora-panel rounded-xl p-5 space-y-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-mono-tabular text-cyan-400">
                      {cand.lostReport.reportCode} ↔ {cand.foundReport.reportCode}
                    </p>
                    <h4 className="text-base font-semibold text-white mt-0.5">
                      {cand.lostReport.itemName} vs. {cand.foundReport.itemName}
                    </h4>
                    <p className="text-xs text-slate-400 mt-1">
                      {cand.breakdown.classification} · {cand.breakdown.confidenceLevel} confidence ·{' '}
                      {cand.breakdown.locationComparison}
                    </p>
                  </div>

                  <div className="flex items-center gap-4">
                    <div className="text-right">
                      <span className={`text-2xl font-bold font-mono-tabular ${scoreTone(cand.breakdown.compatibilityScore)}`}>
                        {cand.breakdown.compatibilityScore}%
                      </span>
                      <p className="text-[11px] text-slate-500">Compatibility</p>
                    </div>
                    <button
                      type="button"
                      disabled={savingId === cand.matchId}
                      onClick={() => handlePersistCandidate(cand)}
                      className="px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 disabled:opacity-60 whitespace-nowrap"
                    >
                      {savingId === cand.matchId ? 'Saving...' : 'Save Match & Notify'}
                    </button>
                  </div>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">{cand.breakdown.explanation}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Persisted Matches */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-semibold text-white flex items-center gap-2">
            <GitCompare className="w-4 h-4 text-amber-300" />
            Saved Match Records ({filteredMatches.length})
          </h3>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-900/90 border border-slate-800">
            {['All', 'Strong Potential Match', 'Possible Match', 'Weak Match'].map((cls) => (
              <button
                key={cls}
                type="button"
                onClick={() => setClassificationFilter(cls)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  classificationFilter === cls
                    ? 'bg-slate-800 text-cyan-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {cls === 'All' ? 'All' : cls.replace(' Potential Match', '').replace(' Match', '')}
              </button>
            ))}
          </div>
        </div>

        {filteredMatches.length === 0 ? (
          <div className="findora-panel rounded-xl p-8 text-center space-y-2">
            <p className="text-sm font-medium text-slate-200">No saved matches in this view</p>
            <p className="text-xs text-slate-400">
              Click &ldquo;Run Matching Engine&rdquo; to scan active lost and found reports for explainable matches.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredMatches.map((m) => {
              const lost = lostReports.find((r) => r.id === m.lostReportId);
              const found = foundReports.find((r) => r.id === m.foundReportId);
              return (
                <article key={m.id} className="findora-panel rounded-xl p-5 space-y-4">
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 font-mono-tabular">
                        <span className="text-rose-400">{lost?.reportCode ?? m.lostReportId}</span>
                        <span>↔</span>
                        <span className="text-cyan-400">{found?.reportCode ?? m.foundReportId}</span>
                        <span>·</span>
                        <span className="capitalize text-slate-300">{m.status.replace(/_/g, ' ')}</span>
                        {m.isDemo && (
                          <>
                            <span>·</span>
                            <span className="text-amber-300">Demo Record</span>
                          </>
                        )}
                      </div>
                      <h4 className="text-lg font-semibold text-white">
                        {lost?.itemName ?? 'Lost Report'} ↔ {found?.itemName ?? 'Found Report'}
                      </h4>
                      <p className="text-xs text-slate-400">
                        {m.classification} · {m.confidenceLevel} confidence · {m.locationComparison} · {m.timeComparison}
                      </p>
                    </div>

                    <div className="flex items-center gap-4 shrink-0">
                      <div className="text-right">
                        <span className={`text-3xl font-bold font-mono-tabular ${scoreTone(m.compatibilityScore)}`}>
                          {m.compatibilityScore}%
                        </span>
                        <p className="text-[11px] text-slate-500">Explainable Score</p>
                      </div>
                    </div>
                  </div>

                  {/* 5 Dimension Score Strip */}
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-2 border-t border-slate-800/80 text-xs">
                    {[
                      { label: 'Category (20%)', val: m.categoryScore },
                      { label: 'Visual (30%)', val: m.visualScore },
                      { label: 'Description (20%)', val: m.descriptionScore },
                      { label: 'Location (15%)', val: m.locationScore },
                      { label: 'Time (15%)', val: m.timeScore },
                    ].map((dim) => (
                      <div key={dim.label} className="space-y-1">
                        <div className="flex justify-between text-slate-400">
                          <span>{dim.label}</span>
                          <span className="font-mono-tabular text-slate-200">{dim.val ?? 0}%</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-slate-900 overflow-hidden">
                          <div
                            className="h-full bg-cyan-400 rounded-full"
                            style={{ width: `${Math.min(100, Math.max(0, dim.val ?? 0))}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Matching / Conflicting / Missing Evidence */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-slate-800/80 text-xs">
                    <div className="space-y-1.5">
                      <p className="font-semibold text-emerald-400">Matching Evidence</p>
                      {(m.matchingCharacteristics ?? []).length === 0 ? (
                        <p className="text-slate-500">None recorded</p>
                      ) : (
                        <ul className="space-y-1 text-slate-300">
                          {m.matchingCharacteristics.map((item, i) => (
                            <li key={i}>• {item}</li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <p className="font-semibold text-rose-400">Conflicting Evidence</p>
                      {(m.conflictingCharacteristics ?? []).length === 0 ? (
                        <p className="text-slate-500">No direct conflicts detected</p>
                      ) : (
                        <ul className="space-y-1 text-slate-300">
                          {m.conflictingCharacteristics.map((item, i) => (
                            <li key={i}>• {item}</li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <p className="font-semibold text-amber-300">Missing Evidence</p>
                      {(m.missingEvidence ?? []).length === 0 ? (
                        <p className="text-slate-500">All primary dimensions present</p>
                      ) : (
                        <ul className="space-y-1 text-slate-400">
                          {m.missingEvidence.map((item, i) => (
                            <li key={i}>• {item}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>

                  <p className="text-xs text-slate-400 leading-relaxed pt-2 border-t border-slate-800/80">
                    {m.explanation}
                  </p>

                  <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        onOpenDossier({
                          reportId: m.lostReportId,
                          sourceType: 'lost',
                          matchId: m.id,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs font-medium text-slate-200 hover:border-cyan-400/60 hover:text-cyan-300"
                    >
                      <FileSearch className="w-3.5 h-3.5" />
                      Open Side-by-Side Dossier
                    </button>

                    {m.status !== 'recovered' && m.status !== 'rejected' && (
                      <button
                        type="button"
                        onClick={() => onStartClaim(m.id)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Verify Ownership
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
