import React, { useMemo } from 'react';
import {
  FileSearch,
  FolderSearch,
  MapPin,
  ShieldCheck,
} from 'lucide-react';
import {
  formatTimestamp,
  type FoundReport,
  type LostReport,
  type MatchRecord,
} from '../types/findora.ts';
import { ProtectedImage } from './ProtectedImage.tsx';

interface EvidenceDossierViewProps {
  lostReports: LostReport[];
  foundReports: FoundReport[];
  matches: MatchRecord[];
  selectedTarget: { reportId: string; sourceType: 'lost' | 'found'; matchId?: string } | null;
  onSelectTarget: (target: { reportId: string; sourceType: 'lost' | 'found'; matchId?: string }) => void;
  onStartClaim: (matchId: string) => void;
  onStartInvestigation: (lostReportId: string) => void;
}

export const EvidenceDossierView: React.FC<EvidenceDossierViewProps> = ({
  lostReports,
  foundReports,
  matches,
  selectedTarget,
  onSelectTarget,
  onStartClaim,
  onStartInvestigation,
}) => {
  const activeMatch = useMemo(() => {
    if (selectedTarget?.matchId) {
      return matches.find((m) => m.id === selectedTarget.matchId) ?? null;
    }
    if (selectedTarget) {
      return (
        matches.find(
          (m) =>
            m.lostReportId === selectedTarget.reportId || m.foundReportId === selectedTarget.reportId,
        ) ?? null
      );
    }
    return matches[0] ?? null;
  }, [matches, selectedTarget]);

  const activeLost = useMemo(() => {
    if (activeMatch) return lostReports.find((r) => r.id === activeMatch.lostReportId) ?? null;
    if (selectedTarget?.sourceType === 'lost') {
      return lostReports.find((r) => r.id === selectedTarget.reportId) ?? null;
    }
    return lostReports[0] ?? null;
  }, [activeMatch, lostReports, selectedTarget]);

  const activeFound = useMemo(() => {
    if (activeMatch) return foundReports.find((r) => r.id === activeMatch.foundReportId) ?? null;
    if (selectedTarget?.sourceType === 'found') {
      return foundReports.find((r) => r.id === selectedTarget.reportId) ?? null;
    }
    return null;
  }, [activeMatch, foundReports, selectedTarget]);

  const renderReportCard = (report: LostReport | FoundReport | null, kind: 'lost' | 'found') => {
    if (!report) {
      return (
        <div className="findora-panel rounded-xl p-6 flex flex-col items-center justify-center text-center min-h-[320px] space-y-2">
          <FileSearch className="w-7 h-7 text-slate-500" />
          <p className="text-sm font-medium text-slate-300">
            No {kind === 'lost' ? 'Lost' : 'Found'} Item Linked
          </p>
          <p className="text-xs text-slate-500 max-w-xs">
            Select a matched dossier on the left or run the Matching Engine to compare a pair side by side.
          </p>
        </div>
      );
    }

    const features =
      kind === 'lost'
        ? (report as LostReport).distinctiveFeatures ?? []
        : (report as FoundReport).visibleCharacteristics ?? [];

    return (
      <div className="findora-panel rounded-xl p-5 space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className={`text-xs font-mono-tabular ${kind === 'lost' ? 'text-rose-400' : 'text-cyan-400'}`}>
              {kind === 'lost' ? 'LOST ITEM REPORT' : 'FOUND ITEM REPORT'} · {report.reportCode}
              {report.isDemo ? ' · DEMO' : ''}
            </p>
            <h3 className="text-lg font-semibold text-white mt-0.5">{report.itemName}</h3>
          </div>
          <span className="text-xs text-slate-400 capitalize whitespace-nowrap">
            {report.status.replace(/_/g, ' ')}
          </span>
        </div>

        <ProtectedImage
          src={report.photoUrl}
          alt={report.itemName}
          className="w-full h-52 object-cover rounded-lg border border-slate-800"
        />

        {/* Reporter-verified facts */}
        <div className="space-y-2.5 pt-2 border-t border-slate-800/80">
          <p className="text-xs font-semibold text-slate-200">Reported Facts</p>
          <dl className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <dt className="text-slate-500">Category</dt>
              <dd className="text-slate-200">{report.category}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Primary Color</dt>
              <dd className="text-slate-200">{report.primaryColor || 'Not provided'}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Brand / Material</dt>
              <dd className="text-slate-200">
                {report.brand || 'Unconfirmed'} · {report.material || 'Unconfirmed'}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Reported Time</dt>
              <dd className="text-slate-200 font-mono-tabular">{formatTimestamp(report.incidentAt)}</dd>
            </div>
            <div className="col-span-2">
              <dt className="text-slate-500">Location</dt>
              <dd className="text-slate-200 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span>{report.locationName}</span>
                {typeof report.latitude === 'number' && typeof report.longitude === 'number' && (
                  <span className="font-mono-tabular text-slate-500">
                    ({report.latitude.toFixed(4)}, {report.longitude.toFixed(4)})
                  </span>
                )}
              </dd>
            </div>
          </dl>

          <p className="text-xs text-slate-300 leading-relaxed">{report.description}</p>

          {features.length > 0 && (
            <div className="space-y-1">
              <p className="text-xs text-slate-500">
                {kind === 'lost' ? 'Distinctive Features' : 'Visible Characteristics'}
              </p>
              <ul className="text-xs text-slate-300 space-y-0.5">
                {features.map((f, i) => (
                  <li key={i}>• {f}</li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Clearly separated AI observations vs verified facts */}
        <div className="pt-3 border-t border-slate-800/80 space-y-1.5">
          <p className="text-xs font-semibold text-cyan-300">
            AI Visual Observations (Separate from Verified Facts)
          </p>
          {report.aiAnalyzed ? (
            <>
              <p className="text-xs text-slate-300 leading-relaxed">
                {report.aiAnalysisSummary || 'Gemini visual analysis attributes applied to this report.'}
              </p>
              {(report.aiUncertainties ?? []).length > 0 && (
                <div className="text-xs text-amber-300/90 space-y-0.5 pt-1">
                  <p className="font-medium">AI Recorded Uncertainties:</p>
                  <ul className="list-disc list-inside text-slate-400">
                    {(report.aiUncertainties ?? []).map((u, idx) => (
                      <li key={idx}>{u}</li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          ) : (
            <p className="text-xs text-slate-500">
              No Gemini visual analysis attached to this report. All details above are reporter-submitted.
            </p>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold text-white">Evidence Dossiers</h2>
          <p className="text-sm text-slate-400 mt-0.5">
            Side-by-side comparison separating reporter facts, AI visual observations, matching traits, and uncertainties.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {activeLost && (
            <button
              type="button"
              onClick={() => onStartInvestigation(activeLost.id)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs font-medium text-slate-200 hover:border-cyan-400/60 hover:text-cyan-300"
            >
              <FolderSearch className="w-3.5 h-3.5" />
              Open Investigation
            </button>
          )}
          {activeMatch && activeMatch.status !== 'recovered' && activeMatch.status !== 'rejected' && (
            <button
              type="button"
              onClick={() => onStartClaim(activeMatch.id)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              Proceed to Ownership Guardian
            </button>
          )}
        </div>
      </div>

      {/* Dossier Picker Strip */}
      <div className="findora-panel rounded-xl p-4 flex flex-wrap items-center gap-3">
        <span className="text-xs font-medium text-slate-400 whitespace-nowrap">Select Dossier:</span>
        <select
          aria-label="Select matched dossier or individual report"
          value={
            activeMatch
              ? `match:${activeMatch.id}`
              : selectedTarget
                ? `${selectedTarget.sourceType}:${selectedTarget.reportId}`
                : ''
          }
          onChange={(e) => {
            const val = e.target.value;
            if (val.startsWith('match:')) {
              const id = val.slice(6);
              const match = matches.find((m) => m.id === id);
              if (match) {
                onSelectTarget({ reportId: match.lostReportId, sourceType: 'lost', matchId: match.id });
              }
            } else if (val.startsWith('lost:')) {
              onSelectTarget({ reportId: val.slice(5), sourceType: 'lost' });
            } else if (val.startsWith('found:')) {
              onSelectTarget({ reportId: val.slice(6), sourceType: 'found' });
            }
          }}
          className="flex-1 min-w-[260px] px-3 py-2 rounded-lg bg-[#070d1f] border border-slate-700/80 text-sm text-white"
        >
          {matches.length > 0 && (
            <optgroup label="Matched Pairs (Side-by-Side)">
              {matches.map((m) => {
                const l = lostReports.find((r) => r.id === m.lostReportId);
                const f = foundReports.find((r) => r.id === m.foundReportId);
                return (
                  <option key={m.id} value={`match:${m.id}`}>
                    [{m.compatibilityScore}%] {l?.itemName ?? m.lostReportId} ↔ {f?.itemName ?? m.foundReportId}
                  </option>
                );
              })}
            </optgroup>
          )}
          {lostReports.length > 0 && (
            <optgroup label="Lost Item Reports">
              {lostReports.map((r) => (
                <option key={r.id} value={`lost:${r.id}`}>
                  {r.reportCode} — {r.itemName}
                </option>
              ))}
            </optgroup>
          )}
          {foundReports.length > 0 && (
            <optgroup label="Found Item Reports">
              {foundReports.map((r) => (
                <option key={r.id} value={`found:${r.id}`}>
                  {r.reportCode} — {r.itemName}
                </option>
              ))}
            </optgroup>
          )}
        </select>
      </div>

      {/* Match Compatibility Summary Banner when inspecting a pair */}
      {activeMatch && (
        <div className="findora-panel rounded-xl p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
          <div className="lg:col-span-3 space-y-1">
            <p className="text-xs text-slate-400">Compatibility Score</p>
            <p className="text-3xl font-bold font-mono-tabular text-amber-300">
              {activeMatch.compatibilityScore}%
            </p>
            <p className="text-xs text-slate-300">
              {activeMatch.classification} · {activeMatch.confidenceLevel} confidence
            </p>
            <p className="text-xs text-cyan-400 capitalize">
              Verification: {activeMatch.status.replace(/_/g, ' ')}
            </p>
          </div>

          <div className="lg:col-span-9 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="space-y-1">
              <p className="font-semibold text-emerald-400">Matching Evidence</p>
              <ul className="space-y-1 text-slate-300">
                {(activeMatch.matchingCharacteristics ?? []).length > 0 ? (
                  activeMatch.matchingCharacteristics.map((x, i) => <li key={i}>• {x}</li>)
                ) : (
                  <li className="text-slate-500">None recorded</li>
                )}
              </ul>
            </div>
            <div className="space-y-1">
              <p className="font-semibold text-rose-400">Conflicting Evidence</p>
              <ul className="space-y-1 text-slate-300">
                {(activeMatch.conflictingCharacteristics ?? []).length > 0 ? (
                  activeMatch.conflictingCharacteristics.map((x, i) => <li key={i}>• {x}</li>)
                ) : (
                  <li className="text-slate-500">No direct conflicts</li>
                )}
              </ul>
            </div>
            <div className="space-y-1">
              <p className="font-semibold text-amber-300">Location &amp; Time</p>
              <p className="text-slate-300">{activeMatch.locationComparison}</p>
              <p className="text-slate-400">{activeMatch.timeComparison}</p>
            </div>
          </div>
        </div>
      )}

      {/* Side-by-Side Comparison Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        {renderReportCard(activeLost, 'lost')}
        {renderReportCard(activeFound, 'found')}
      </div>
    </div>
  );
};
