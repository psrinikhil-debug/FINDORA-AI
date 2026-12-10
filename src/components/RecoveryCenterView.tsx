import React, { useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  MapPin,
  PackageCheck,
} from 'lucide-react';
import {
  CAMPUS_LANDMARKS,
  type FoundReport,
  type LostReport,
  type RecoveryRecord,
  type RecoveryStatus,
  type UserProfile,
} from '../types/findora.ts';
import { updateRecoveryCoordination } from '../services/firestoreService.ts';

interface RecoveryCenterViewProps {
  profile: UserProfile;
  lostReports: LostReport[];
  foundReports: FoundReport[];
  recoveries: RecoveryRecord[];
  onRefresh: () => Promise<void>;
}

const PIPELINE_STATUSES: Array<{ key: RecoveryStatus; label: string }> = [
  { key: 'potential_match', label: 'Potential Match' },
  { key: 'verification_pending', label: 'Verification Pending' },
  { key: 'verification_under_review', label: 'Under Review' },
  { key: 'ownership_verified', label: 'Ownership Verified' },
  { key: 'recovery_scheduled', label: 'Recovery Scheduled' },
  { key: 'recovered', label: 'Recovered' },
];

export const RecoveryCenterView: React.FC<RecoveryCenterViewProps> = ({
  profile,
  lostReports,
  foundReports,
  recoveries,
  onRefresh,
}) => {
  const isStaff = profile.role === 'reviewer' || profile.role === 'admin';

  const [locationDraft, setLocationDraft] = useState<Record<string, string>>({});
  const [scheduleDraft, setScheduleDraft] = useState<Record<string, string>>({});
  const [instructionsDraft, setInstructionsDraft] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleUpdateRecovery = async (rec: RecoveryRecord, nextStatus: RecoveryStatus) => {
    setBusyId(rec.id);
    setError(null);
    setNotice(null);
    try {
      await updateRecoveryCoordination({
        recovery: rec,
        reviewerId: profile.uid,
        reviewerRole: profile.role,
        nextStatus,
        recoveryLocation: locationDraft[rec.id] ?? rec.recoveryLocation ?? 'Hyderabad Central Lost-Found Desk',
        scheduledAt: scheduleDraft[rec.id] ?? rec.scheduledAt ?? '',
        instructions:
          instructionsDraft[rec.id] ??
          rec.instructions ??
          'Present valid photo identification at handoff.',
      });
      setNotice(
        nextStatus === 'recovered'
          ? 'Item officially marked recovered following authorized confirmation. Both lost and found reports are now closed as recovered, and an in-app notification was recorded.'
          : 'Recovery handoff schedule updated and in-app notification created.',
      );
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update recovery record.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold text-white">Recovery Center</h2>
        <p className="text-sm text-slate-400 mt-0.5">
          Coordinate verified item handoffs, track real status history, and record authorized recovery confirmations. Updates trigger in-app notifications only.
        </p>
      </div>

      {error && (
        <div role="alert" className="p-4 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div role="status" className="p-4 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-xs text-emerald-200 flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <span>{notice}</span>
        </div>
      )}

      {recoveries.length === 0 ? (
        <div className="findora-panel rounded-xl p-10 text-center space-y-2">
          <PackageCheck className="w-8 h-8 text-cyan-400 mx-auto" />
          <h3 className="text-base font-semibold text-white">No Verified Recoveries Scheduled Yet</h3>
          <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
            Recovery records appear automatically once an authorized human reviewer approves an ownership claim in Ownership Guardian.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {recoveries.map((rec) => {
            const lost = lostReports.find((r) => r.id === rec.lostReportId);
            const found = foundReports.find((r) => r.id === rec.foundReportId);
            const currentIdx = PIPELINE_STATUSES.findIndex((s) => s.key === rec.status);
            const isCompleted = rec.status === 'recovered';

            return (
              <article key={rec.id} className="findora-panel rounded-xl p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-mono-tabular text-cyan-400">
                      Recovery {rec.id} · {lost?.reportCode ?? rec.lostReportId} ↔ {found?.reportCode ?? rec.foundReportId}
                      {rec.isDemo ? ' · Demo' : ''}
                    </p>
                    <h3 className="text-lg font-semibold text-white mt-0.5">
                      {lost?.itemName ?? 'Verified Item Recovery'}
                    </h3>
                  </div>
                  <span
                    className={`text-xs font-semibold capitalize ${
                      isCompleted ? 'text-emerald-400' : 'text-amber-300'
                    }`}
                  >
                    {rec.status.replace(/_/g, ' ')}
                  </span>
                </div>

                {/* Progress Timeline */}
                <ol className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-[11px]">
                  {PIPELINE_STATUSES.map((step, idx) => {
                    const reached = currentIdx >= idx;
                    return (
                      <li
                        key={step.key}
                        className={`p-2.5 rounded-lg border ${
                          reached
                            ? 'bg-emerald-950/30 border-emerald-500/40 text-emerald-200'
                            : 'bg-[#070d1f] border-slate-800/80 text-slate-500'
                        }`}
                      >
                        <span className="font-mono-tabular block text-[10px] mb-0.5">0{idx + 1}</span>
                        <span className="font-medium">{step.label}</span>
                      </li>
                    );
                  })}
                </ol>

                {/* Logistics Details */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3 border-t border-slate-800/80 text-xs">
                  <div className="space-y-1">
                    <p className="text-slate-500 flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-cyan-400" />
                      Recovery Location
                    </p>
                    <p className="text-slate-200 font-medium">{rec.recoveryLocation || 'Not scheduled'}</p>
                  </div>
                  <div className="space-y-1">
                    <p className="text-slate-500 flex items-center gap-1.5">
                      <CalendarClock className="w-3.5 h-3.5 text-cyan-400" />
                      Scheduled Date &amp; Time
                    </p>
                    <p className="text-slate-200 font-mono-tabular">
                      {rec.scheduledAt ? new Date(rec.scheduledAt).toLocaleString() : 'Awaiting schedule'}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <p className="text-slate-500">Handoff Instructions</p>
                    <p className="text-slate-300 leading-relaxed">{rec.instructions}</p>
                  </div>
                </div>

                {/* Staff Scheduling & Authorized Recovery Confirmation */}
                {isStaff && !isCompleted && (
                  <div className="pt-4 border-t border-slate-800/80 space-y-3">
                    <p className="text-xs font-semibold text-cyan-300">
                      Authorized Recovery Coordination Controls
                    </p>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <select
                        aria-label="Recovery handoff location"
                        value={locationDraft[rec.id] ?? rec.recoveryLocation}
                        onChange={(e) =>
                          setLocationDraft((prev) => ({ ...prev, [rec.id]: e.target.value }))
                        }
                        className="px-3 py-2 rounded-lg bg-[#070d1f] border border-slate-700/80 text-xs text-white"
                      >
                        {CAMPUS_LANDMARKS.map((lm) => (
                          <option key={lm.name} value={lm.name}>
                            {lm.name}
                          </option>
                        ))}
                      </select>

                      <input
                        type="datetime-local"
                        aria-label="Scheduled recovery date and time"
                        value={scheduleDraft[rec.id] ?? rec.scheduledAt}
                        onChange={(e) =>
                          setScheduleDraft((prev) => ({ ...prev, [rec.id]: e.target.value }))
                        }
                        className="px-3 py-2 rounded-lg bg-[#070d1f] border border-slate-700/80 text-xs text-white font-mono-tabular"
                      />

                      <input
                        type="text"
                        aria-label="Recovery instructions"
                        value={instructionsDraft[rec.id] ?? rec.instructions}
                        onChange={(e) =>
                          setInstructionsDraft((prev) => ({ ...prev, [rec.id]: e.target.value }))
                        }
                        placeholder="Pickup instructions..."
                        className="px-3 py-2 rounded-lg bg-[#070d1f] border border-slate-700/80 text-xs text-white"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        disabled={busyId === rec.id}
                        onClick={() => handleUpdateRecovery(rec, 'recovery_scheduled')}
                        className="px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 disabled:opacity-60"
                      >
                        Schedule Handoff
                      </button>
                      <button
                        type="button"
                        disabled={busyId === rec.id}
                        onClick={() => handleUpdateRecovery(rec, 'recovered')}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold hover:bg-emerald-400 disabled:opacity-60"
                      >
                        <PackageCheck className="w-4 h-4" />
                        Confirm Item Recovered (Authorized)
                      </button>
                    </div>
                  </div>
                )}

                {/* Status History */}
                <div className="pt-3 border-t border-slate-800/80 space-y-1.5">
                  <p className="text-xs font-semibold text-slate-300">Status History</p>
                  <ul className="space-y-1 text-xs font-mono-tabular text-slate-400">
                    {(rec.statusHistory ?? []).map((entry, idx) => (
                      <li key={idx}>{entry}</li>
                    ))}
                  </ul>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
