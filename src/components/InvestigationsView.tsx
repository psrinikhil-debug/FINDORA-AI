import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FolderPlus,
  Send,
  Sparkles,
} from 'lucide-react';
import {
  INVESTIGATION_STAGES,
  formatTimestamp,
  type FoundReport,
  type InvestigationRecord,
  type LostReport,
  type MatchRecord,
  type UserProfile,
} from '../types/findora.ts';
import { fetchInvestigationAssist } from '../services/apiClient.ts';
import { startInvestigation, updateInvestigationCase } from '../services/firestoreService.ts';

interface InvestigationsViewProps {
  profile: UserProfile;
  lostReports: LostReport[];
  foundReports: FoundReport[];
  matches: MatchRecord[];
  investigations: InvestigationRecord[];
  preselectedLostId?: string | null;
  onRefresh: () => Promise<void>;
}

export const InvestigationsView: React.FC<InvestigationsViewProps> = ({
  profile,
  lostReports,
  foundReports,
  matches,
  investigations,
  preselectedLostId,
  onRefresh,
}) => {
  const [selectedLostId, setSelectedLostId] = useState<string>(
    preselectedLostId || lostReports[0]?.id || '',
  );
  const [activeCaseId, setActiveCaseId] = useState<string>(investigations[0]?.id ?? '');
  const [question, setQuestion] = useState('');
  const [creating, setCreating] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiBrief, setAiBrief] = useState<{
    summary: string;
    missingEvidence: string[];
    conflicts: string[];
    recommendedNextSteps: string[];
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeCase =
    investigations.find((i) => i.id === activeCaseId) ?? investigations[0] ?? null;

  const caseLostReport = activeCase
    ? lostReports.find((r) => r.id === activeCase.lostReportId) ?? null
    : null;

  const caseMatches = activeCase
    ? matches.filter(
        (m) =>
          m.lostReportId === activeCase.lostReportId ||
          activeCase.relatedMatchIds.includes(m.id),
      )
    : [];

  const handleStartCase = async () => {
    const lost = lostReports.find((r) => r.id === selectedLostId);
    if (!lost) {
      setError('Select a lost item report to start an investigation.');
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const linkedMatches = matches
        .filter((m) => m.lostReportId === lost.id)
        .map((m) => m.id);
      const newId = await startInvestigation({
        lostReport: lost,
        ownerId: profile.uid,
        ownerRole: profile.role,
        relatedMatchIds: linkedMatches,
      });
      await onRefresh();
      setActiveCaseId(newId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start investigation.');
    } finally {
      setCreating(false);
    }
  };

  const handleRunAssistant = async () => {
    if (!activeCase || !caseLostReport) return;
    setAiBusy(true);
    setError(null);
    try {
      const candidateSummaries = caseMatches.map((m) => {
        const found = foundReports.find((f) => f.id === m.foundReportId);
        return {
          matchId: m.id,
          compatibilityScore: m.compatibilityScore,
          classification: m.classification,
          confidenceLevel: m.confidenceLevel,
          matchingCharacteristics: m.matchingCharacteristics,
          conflictingCharacteristics: m.conflictingCharacteristics,
          missingEvidence: m.missingEvidence,
          foundItemName: found?.itemName ?? 'Unknown',
          foundLocation: found?.locationName ?? 'Unknown',
        };
      });

      const { brief } = await fetchInvestigationAssist({
        caseCode: activeCase.caseCode,
        lostReport: {
          reportCode: caseLostReport.reportCode,
          reporterId: caseLostReport.reporterId,
          visibility: caseLostReport.visibility,
          itemName: caseLostReport.itemName,
          category: caseLostReport.category,
          primaryColor: caseLostReport.primaryColor,
          brand: caseLostReport.brand,
          material: caseLostReport.material,
          distinctiveFeatures: caseLostReport.distinctiveFeatures,
          locationName: caseLostReport.locationName,
          incidentAt: caseLostReport.incidentAt,
          aiAnalyzed: caseLostReport.aiAnalyzed,
          aiUncertainties: caseLostReport.aiUncertainties,
        },
        candidateMatches: candidateSummaries,
        timeline: activeCase.timeline,
        userQuestion: question.trim() || undefined,
      });

      setAiBrief(brief);

      const nowIso = new Date().toISOString();
      const updatedStages = Array.from(
        new Set([
          ...activeCase.stagesCompleted,
          ...(candidateSummaries.length > 0 ? ['Evidence compared'] : []),
        ]),
      );
      const updatedTimeline = [
        ...activeCase.timeline,
        `${nowIso} | Gemini Investigation Assistant reviewed ${candidateSummaries.length} candidate match(es)`,
      ];

      await updateInvestigationCase(activeCase.id, {
        aiSummary: brief.summary,
        stagesCompleted: updatedStages,
        timeline: updatedTimeline,
      });
      setQuestion('');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gemini Investigation Assistant failed.');
    } finally {
      setAiBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold text-white">Investigation Mode</h2>
          <p className="text-sm text-slate-400 mt-0.5">
            Track verified case milestones chronologically and run the Gemini Investigation Assistant on actual case evidence.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Choose lost report for new investigation"
            value={selectedLostId}
            onChange={(e) => setSelectedLostId(e.target.value)}
            className="px-3 py-2 rounded-lg bg-[#070d1f] border border-slate-700/80 text-xs text-white max-w-[260px]"
          >
            <option value="">Select Lost Report...</option>
            {lostReports.map((r) => (
              <option key={r.id} value={r.id}>
                {r.reportCode} — {r.itemName}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={creating || !selectedLostId}
            onClick={handleStartCase}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 disabled:opacity-60 whitespace-nowrap"
          >
            <FolderPlus className="w-4 h-4" />
            {creating ? 'Creating Case...' : 'Start Investigation'}
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="p-4 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Case List Sidebar */}
        <div className="xl:col-span-4 findora-panel rounded-xl p-4 space-y-3">
          <h3 className="text-xs font-semibold text-slate-300">
            Active &amp; Historical Cases ({investigations.length})
          </h3>
          {investigations.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">
              No investigations started yet. Choose a lost report above and click &ldquo;Start Investigation&rdquo;.
            </p>
          ) : (
            <ul className="space-y-2">
              {investigations.map((inv) => {
                const selected = activeCase?.id === inv.id;
                return (
                  <li key={inv.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveCaseId(inv.id);
                        setAiBrief(null);
                      }}
                      className={`w-full text-left p-3.5 rounded-lg border transition-colors ${
                        selected
                          ? 'bg-cyan-950/35 border-cyan-500/50'
                          : 'bg-[#070d1f] border-slate-800/80 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs font-mono-tabular">
                        <span className="text-cyan-400">
                          {inv.caseCode}
                          {inv.isDemo ? ' · Demo' : ''}
                        </span>
                        <span className="capitalize text-slate-400">{inv.status.replace(/_/g, ' ')}</span>
                      </div>
                      <p className="text-sm font-medium text-white mt-1 truncate">{inv.title}</p>
                      <p className="text-[11px] text-slate-500 mt-1">
                        {inv.stagesCompleted.length} of {INVESTIGATION_STAGES.length} stages completed
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Active Case Detail + Gemini Assistant */}
        <div className="xl:col-span-8 space-y-5">
          {!activeCase ? (
            <div className="findora-panel rounded-xl p-10 text-center text-sm text-slate-400">
              Select an investigation case from the list to inspect its milestone progression, recorded evidence timeline, and Gemini investigation summary.
            </div>
          ) : (
            <>
              <div className="findora-panel rounded-xl p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-mono-tabular text-cyan-400">
                      {activeCase.caseCode} · Linked Report: {caseLostReport?.reportCode ?? activeCase.lostReportId}
                    </p>
                    <h3 className="text-xl font-semibold text-white mt-0.5">{activeCase.title}</h3>
                  </div>
                  <span className="text-xs font-mono-tabular text-slate-400">
                    Opened {formatTimestamp(activeCase.createdAt)}
                  </span>
                </div>

                {/* 7-Stage Pipeline — strictly highlights completed real stages */}
                <div className="space-y-2.5">
                  <p className="text-xs font-semibold text-slate-300">Verified Investigation Stages</p>
                  <ol className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    {INVESTIGATION_STAGES.map((stage, idx) => {
                      const done = activeCase.stagesCompleted.includes(stage);
                      return (
                        <li
                          key={stage}
                          className={`p-3 rounded-lg border text-xs ${
                            done
                              ? 'bg-emerald-950/30 border-emerald-500/40 text-emerald-200'
                              : 'bg-[#070d1f] border-slate-800/80 text-slate-500'
                          }`}
                        >
                          <div className="flex items-center justify-between mb-1">
                            <span className="font-mono-tabular">0{idx + 1}</span>
                            {done && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />}
                          </div>
                          <span className="font-medium leading-snug block">{stage}</span>
                        </li>
                      );
                    })}
                  </ol>
                </div>

                {/* Recorded Event Timeline */}
                <div className="pt-4 border-t border-slate-800/80 space-y-2.5">
                  <p className="text-xs font-semibold text-slate-300">
                    Recorded Activity Timeline ({activeCase.timeline.length} events)
                  </p>
                  <ul className="space-y-2 text-xs text-slate-300">
                    {activeCase.timeline.map((evt, idx) => (
                      <li key={idx} className="font-mono-tabular text-slate-300 leading-relaxed">
                        {evt}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Gemini Investigation Assistant Panel */}
              <div className="findora-panel rounded-xl p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-base font-semibold text-white flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-cyan-400" />
                      Gemini Investigation Assistant
                    </h4>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Grounded strictly in this case&apos;s stored reports, candidate matches, and recorded timeline. Never fabricates sightings or confirms ownership.
                    </p>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="text"
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder="Optional question (e.g., What missing evidence should we confirm before review?)"
                    className="flex-1 px-3.5 py-2.5 rounded-lg bg-[#070d1f] border border-slate-700/80 text-sm text-white placeholder:text-slate-500"
                  />
                  <button
                    type="button"
                    disabled={aiBusy}
                    onClick={handleRunAssistant}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-cyan-500 text-slate-950 font-semibold text-xs hover:bg-cyan-400 disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {aiBusy ? 'Analyzing Case...' : 'Generate Case Brief'}
                  </button>
                </div>

                {activeCase.aiSummary && !aiBrief && (
                  <div className="pt-3 border-t border-slate-800/80 space-y-1.5">
                    <p className="text-xs font-semibold text-cyan-300">Saved AI Investigation Summary</p>
                    <p className="text-sm text-slate-300 leading-relaxed">{activeCase.aiSummary}</p>
                  </div>
                )}

                {aiBrief && (
                  <div className="pt-4 border-t border-slate-800/80 space-y-4 text-xs">
                    <div className="space-y-1">
                      <p className="font-semibold text-cyan-300">Case Summary</p>
                      <p className="text-sm text-slate-200 leading-relaxed">{aiBrief.summary}</p>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div className="space-y-1">
                        <p className="font-semibold text-amber-300">Missing Evidence</p>
                        <ul className="space-y-1 text-slate-300">
                          {aiBrief.missingEvidence.map((item, i) => (
                            <li key={i}>• {item}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="space-y-1">
                        <p className="font-semibold text-rose-400">Highlighted Conflicts</p>
                        <ul className="space-y-1 text-slate-300">
                          {aiBrief.conflicts.length > 0 ? (
                            aiBrief.conflicts.map((item, i) => <li key={i}>• {item}</li>)
                          ) : (
                            <li className="text-slate-500">No conflicts noted</li>
                          )}
                        </ul>
                      </div>
                      <div className="space-y-1">
                        <p className="font-semibold text-emerald-400">Recommended Next Steps</p>
                        <ul className="space-y-1 text-slate-300">
                          {aiBrief.recommendedNextSteps.map((item, i) => (
                            <li key={i}>• {item}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
