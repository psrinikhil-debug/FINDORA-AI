import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  Lock,
  ShieldCheck,
  ShieldX,
} from 'lucide-react';
import {
  formatTimestamp,
  type FoundReport,
  type LostReport,
  type MatchRecord,
  type OwnershipClaim,
  type UserProfile,
  type VerificationQuestionSet,
} from '../types/findora.ts';
import {
  fetchSecretVerificationAnswers,
  reviewOwnershipClaim,
  saveVerificationQuestionSet,
  submitOwnershipClaim,
} from '../services/firestoreService.ts';

interface OwnershipGuardianViewProps {
  profile: UserProfile;
  lostReports: LostReport[];
  foundReports: FoundReport[];
  matches: MatchRecord[];
  questionSets: VerificationQuestionSet[];
  claims: OwnershipClaim[];
  preselectedMatchId?: string | null;
  onRefresh: () => Promise<void>;
}

export const OwnershipGuardianView: React.FC<OwnershipGuardianViewProps> = ({
  profile,
  lostReports,
  foundReports,
  matches,
  questionSets,
  claims,
  preselectedMatchId,
  onRefresh,
}) => {
  const isStaff = profile.role === 'reviewer' || profile.role === 'admin';
  const [subTab, setSubTab] = useState<'claim' | 'questions' | 'review'>(
    preselectedMatchId ? 'claim' : isStaff ? 'review' : 'claim',
  );

  // Claim Submission state
  const [selectedMatchId, setSelectedMatchId] = useState(preselectedMatchId || matches[0]?.id || '');
  const [claimAnswers, setClaimAnswers] = useState<string[]>(['', '']);
  const [proofNotes, setProofNotes] = useState('');

  // Private Verification Questions Creator state
  const [targetReportId, setTargetReportId] = useState(
    foundReports[0]?.id || lostReports[0]?.id || '',
  );
  const [prompt1, setPrompt1] = useState('');
  const [expected1, setExpected1] = useState('');
  const [prompt2, setPrompt2] = useState('');
  const [expected2, setExpected2] = useState('');

  // Reviewer secret reveal & decision state
  const [revealedSecrets, setRevealedSecrets] = useState<Record<string, string[]>>({});
  const [reviewerNotesMap, setReviewerNotesMap] = useState<Record<string, string>>({});

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const selectedMatch = matches.find((m) => m.id === selectedMatchId) ?? null;
  const activeQuestionSet = selectedMatch
    ? questionSets.find(
        (q) => q.reportId === selectedMatch.foundReportId || q.reportId === selectedMatch.lostReportId,
      ) ?? null
    : null;

  const activePrompts = activeQuestionSet?.prompts ?? [
    'Describe a private or hidden characteristic not visible in the uploaded photograph.',
  ];

  const handleSubmitClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMatch) {
      setError('Select a potential match before submitting an ownership claim.');
      return;
    }
    const filledAnswers = activePrompts.map((_, i) => (claimAnswers[i] ?? '').trim()).filter(Boolean);
    if (filledAnswers.length === 0) {
      setError('Please answer the ownership verification question(s) before submitting.');
      return;
    }

    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      await submitOwnershipClaim({
        match: selectedMatch,
        questionSetId: activeQuestionSet?.id,
        claimantId: profile.uid,
        claimantName: profile.displayName,
        claimantRole: profile.role,
        answers: filledAnswers,
        additionalProofNotes: proofNotes,
      });
      setClaimAnswers(['', '']);
      setProofNotes('');
      setSuccess(
        'Ownership claim submitted securely. An authorized human reviewer must compare your responses against private expected answers before approval.',
      );
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit ownership claim.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveQuestions = async (e: React.FormEvent) => {
    e.preventDefault();
    const prompts = [prompt1.trim(), prompt2.trim()].filter(Boolean);
    const expected = [expected1.trim(), expected2.trim()].filter(Boolean);
    if (!targetReportId || prompts.length === 0 || prompts.length !== expected.length) {
      setError('Select a report and provide matching verification questions and private expected answers.');
      return;
    }

    const isFound = foundReports.some((r) => r.id === targetReportId);
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      await saveVerificationQuestionSet({
        reportId: targetReportId,
        reportType: isFound ? 'found' : 'lost',
        creatorId: profile.uid,
        creatorRole: profile.role,
        prompts,
        expectedAnswers: expected,
      });
      setPrompt1('');
      setExpected1('');
      setPrompt2('');
      setExpected2('');
      setSuccess(
        'Private verification challenges saved. Prompts are shown to claimants while expected answers remain isolated in the protected secrets subcollection.',
      );
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save private verification questions.');
    } finally {
      setBusy(false);
    }
  };

  const handleRevealSecret = async (questionSetId: string) => {
    setError(null);
    try {
      const secret = await fetchSecretVerificationAnswers(questionSetId);
      if (secret) {
        setRevealedSecrets((prev) => ({ ...prev, [questionSetId]: secret.expectedAnswers }));
      } else {
        setError('No private expected answer record was configured for this item.');
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Access denied: only the report creator or an authorized reviewer/admin can inspect private answers.',
      );
    }
  };

  const handleReviewDecision = async (
    claim: OwnershipClaim,
    decision: 'verification_under_review' | 'ownership_verified' | 'rejected',
  ) => {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      await reviewOwnershipClaim({
        claim,
        reviewerId: profile.uid,
        reviewerRole: profile.role,
        decision,
        reviewerNotes: reviewerNotesMap[claim.id] ?? '',
      });
      setSuccess(
        decision === 'ownership_verified'
          ? 'Ownership verified by human reviewer. A recovery coordination record has been created in Recovery Center.'
          : `Claim status updated to ${decision.replace(/_/g, ' ')}.`,
      );
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update claim review decision.');
    } finally {
      setBusy(false);
    }
  };

  const ownReports = [
    ...foundReports.filter((r) => r.reporterId === profile.uid || isStaff),
    ...lostReports.filter((r) => r.reporterId === profile.uid || isStaff),
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold text-white">Ownership Guardian</h2>
          <p className="text-sm text-slate-400 mt-0.5">
            Zero-leak ownership verification. Private answers are protected by Firestore rules, and only authorized human reviewers can approve claims.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-900/90 border border-slate-800">
          <button
            type="button"
            onClick={() => setSubTab('claim')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              subTab === 'claim' ? 'bg-cyan-500 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Submit Claim
          </button>
          <button
            type="button"
            onClick={() => setSubTab('questions')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              subTab === 'questions' ? 'bg-cyan-500 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Configure Challenges
          </button>
          <button
            type="button"
            onClick={() => setSubTab('review')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              subTab === 'review' ? 'bg-cyan-500 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Human Review Queue ({claims.length})
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="p-4 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div role="status" className="p-4 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-xs text-emerald-200 flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <span>{success}</span>
        </div>
      )}

      {/* SUBTAB 1: SUBMIT OWNERSHIP CLAIM */}
      {subTab === 'claim' && (
        <form onSubmit={handleSubmitClaim} className="findora-panel rounded-xl p-6 space-y-5 max-w-3xl">
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-white">Submit Ownership Proof</h3>
            <p className="text-xs text-slate-400">
              Expected answers are never exposed to claimants. Your answers will be reviewed strictly by an authorized campus reviewer.
            </p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="claim-match-select" className="block text-xs font-medium text-slate-300">
              Select Matched Item Pair *
            </label>
            <select
              id="claim-match-select"
              value={selectedMatchId}
              onChange={(e) => setSelectedMatchId(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#070d1f] border border-slate-700/80 text-sm text-white"
            >
              <option value="">Choose a match...</option>
              {matches.map((m) => {
                const l = lostReports.find((r) => r.id === m.lostReportId);
                const f = foundReports.find((r) => r.id === m.foundReportId);
                return (
                  <option key={m.id} value={m.id}>
                    [{m.compatibilityScore}%] {l?.itemName ?? m.lostReportId} ↔ {f?.itemName ?? m.foundReportId}
                  </option>
                );
              })}
            </select>
          </div>

          <div className="space-y-4 pt-2 border-t border-slate-800/80">
            {activePrompts.map((promptText, idx) => (
              <div key={idx} className="space-y-1.5">
                <label className="block text-xs font-medium text-cyan-300">
                  Challenge {idx + 1}: {promptText}
                </label>
                <input
                  type="text"
                  required
                  value={claimAnswers[idx] ?? ''}
                  onChange={(e) => {
                    const next = [...claimAnswers];
                    next[idx] = e.target.value;
                    setClaimAnswers(next);
                  }}
                  placeholder="Enter your private verification response..."
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#070d1f] border border-slate-700/80 text-sm text-white"
                />
              </div>
            ))}

            <div className="space-y-1.5">
              <label htmlFor="claim-proof-notes" className="block text-xs font-medium text-slate-300">
                Additional Ownership Proof Details (Optional)
              </label>
              <textarea
                id="claim-proof-notes"
                rows={3}
                value={proofNotes}
                onChange={(e) => setProofNotes(e.target.value)}
                placeholder="Describe any unique purchase receipts, engraving, wallpaper, or non-visible detail..."
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#070d1f] border border-slate-700/80 text-sm text-white"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={busy || !selectedMatch}
            className="px-5 py-2.5 rounded-lg bg-cyan-500 text-slate-950 font-semibold text-sm hover:bg-cyan-400 disabled:opacity-60"
          >
            {busy ? 'Submitting Claim...' : 'Submit Ownership Claim for Human Review'}
          </button>
        </form>
      )}

      {/* SUBTAB 2: CONFIGURE PRIVATE VERIFICATION QUESTIONS */}
      {subTab === 'questions' && (
        <form onSubmit={handleSaveQuestions} className="findora-panel rounded-xl p-6 space-y-5 max-w-3xl">
          <div className="flex items-start gap-2.5">
            <Lock className="w-4 h-4 text-cyan-400 shrink-0 mt-1" />
            <div>
              <h3 className="text-base font-semibold text-white">Create Private Verification Challenges</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Questions are stored in <code className="font-mono-tabular text-slate-300">verificationQuestions</code> while expected answers are isolated in <code className="font-mono-tabular text-slate-300">secrets/expected</code>.
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="vq-report" className="block text-xs font-medium text-slate-300">
              Target Item Report *
            </label>
            <select
              id="vq-report"
              value={targetReportId}
              onChange={(e) => setTargetReportId(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#070d1f] border border-slate-700/80 text-sm text-white"
            >
              <option value="">Select one of your reports...</option>
              {ownReports.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.reportCode} — {r.itemName}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">Challenge Question 1 *</label>
              <input
                type="text"
                required
                value={prompt1}
                onChange={(e) => setPrompt1(e.target.value)}
                placeholder="e.g., What unique sticker is on the inside flap?"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#070d1f] border border-slate-700/80 text-sm text-white"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-rose-300">Private Expected Answer 1 *</label>
              <input
                type="text"
                required
                value={expected1}
                onChange={(e) => setExpected1(e.target.value)}
                placeholder="Stored securely for reviewer comparison only"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#070d1f] border border-slate-700/80 text-sm text-white"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">Challenge Question 2 (Optional)</label>
              <input
                type="text"
                value={prompt2}
                onChange={(e) => setPrompt2(e.target.value)}
                placeholder="e.g., Describe any engraved initials"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#070d1f] border border-slate-700/80 text-sm text-white"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-rose-300">Private Expected Answer 2</label>
              <input
                type="text"
                value={expected2}
                onChange={(e) => setExpected2(e.target.value)}
                placeholder="Stored securely for reviewer comparison only"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#070d1f] border border-slate-700/80 text-sm text-white"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={busy || !targetReportId}
            className="px-5 py-2.5 rounded-lg bg-cyan-500 text-slate-950 font-semibold text-sm hover:bg-cyan-400 disabled:opacity-60"
          >
            {busy ? 'Encrypting & Saving...' : 'Save Private Verification Challenges'}
          </button>
        </form>
      )}

      {/* SUBTAB 3: HUMAN REVIEW QUEUE & CLAIM STATUSES */}
      {subTab === 'review' && (
        <div className="space-y-4">
          {!isStaff && (
            <div className="findora-panel rounded-xl p-4 text-xs text-slate-300">
              Your account role is <strong className="text-white capitalize">{profile.role}</strong>. You can track the status of your own claims below, while approval/rejection controls and protected expected answers are enforced by Firestore rules exclusively for Authorized Reviewers and Campus Administrators.
            </div>
          )}

          {claims.length === 0 ? (
            <div className="findora-panel rounded-xl p-8 text-center text-sm text-slate-400">
              No ownership verification claims recorded yet.
            </div>
          ) : (
            claims.map((claim) => {
              const lost = lostReports.find((r) => r.id === claim.lostReportId);
              const found = foundReports.find((r) => r.id === claim.foundReportId);
              const qSet = claim.questionSetId
                ? questionSets.find((q) => q.id === claim.questionSetId)
                : questionSets.find((q) => q.reportId === claim.foundReportId);
              const secretAnswers = qSet ? revealedSecrets[qSet.id] : undefined;
              const isTerminal =
                claim.status === 'ownership_verified' || claim.status === 'rejected';

              return (
                <article key={claim.id} className="findora-panel rounded-xl p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-mono-tabular text-cyan-400">
                        Claim {claim.id} · Submitted by {claim.claimantName} · {formatTimestamp(claim.createdAt)}
                      </p>
                      <h4 className="text-base font-semibold text-white mt-0.5">
                        {lost?.itemName ?? claim.lostReportId} ↔ {found?.itemName ?? claim.foundReportId}
                      </h4>
                    </div>
                    <span className="text-xs font-semibold capitalize text-amber-300">
                      {claim.status.replace(/_/g, ' ')}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-3 border-t border-slate-800/80 text-xs">
                    <div className="space-y-2">
                      <p className="font-semibold text-slate-200">Claimant Submitted Answers</p>
                      <ol className="space-y-2 text-slate-300">
                        {claim.answers.map((ans, idx) => (
                          <li key={idx} className="p-2.5 rounded-lg bg-[#070d1f] border border-slate-800/80">
                            <span className="block text-[11px] text-slate-500">
                              Q{idx + 1}: {qSet?.prompts[idx] ?? 'Ownership verification response'}
                            </span>
                            <span className="block text-slate-100 mt-0.5">{ans}</span>
                          </li>
                        ))}
                      </ol>
                      {claim.additionalProofNotes && (
                        <p className="text-slate-400">Notes: {claim.additionalProofNotes}</p>
                      )}
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <p className="font-semibold text-rose-300">Protected Expected Answers</p>
                        {isStaff && qSet && !secretAnswers && (
                          <button
                            type="button"
                            onClick={() => handleRevealSecret(qSet.id)}
                            className="inline-flex items-center gap-1 text-xs text-cyan-400 hover:text-cyan-300"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Inspect Protected Answers
                          </button>
                        )}
                      </div>

                      {secretAnswers ? (
                        <ol className="space-y-2 text-slate-300">
                          {secretAnswers.map((exp, idx) => (
                            <li key={idx} className="p-2.5 rounded-lg bg-rose-950/25 border border-rose-500/30">
                              <span className="block text-[11px] text-rose-300">Expected Answer {idx + 1}</span>
                              <span className="block text-white mt-0.5">{exp}</span>
                            </li>
                          ))}
                        </ol>
                      ) : (
                        <div className="p-3.5 rounded-lg bg-[#070d1f] border border-slate-800/80 text-slate-400">
                          {isStaff
                            ? qSet
                              ? 'Click "Inspect Protected Answers" to fetch isolated expected answers for authorized comparison.'
                              : 'No pre-configured secret challenge was attached to this report.'
                            : 'Isolated from claimant view by Firestore security rules.'}
                        </div>
                      )}
                    </div>
                  </div>

                  {claim.reviewerNotes && (
                    <p className="text-xs text-slate-300 pt-2 border-t border-slate-800/80">
                      Reviewer Decision Notes: {claim.reviewerNotes}
                    </p>
                  )}

                  {isStaff && !isTerminal && (
                    <div className="pt-3 border-t border-slate-800/80 space-y-3">
                      <input
                        type="text"
                        value={reviewerNotesMap[claim.id] ?? ''}
                        onChange={(e) =>
                          setReviewerNotesMap((prev) => ({ ...prev, [claim.id]: e.target.value }))
                        }
                        placeholder="Enter reviewer verification notes (recorded in audit trail)..."
                        className="w-full px-3.5 py-2 rounded-lg bg-[#070d1f] border border-slate-700/80 text-xs text-white"
                      />
                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleReviewDecision(claim, 'verification_under_review')}
                          className="px-3.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs font-medium text-slate-200 hover:border-cyan-400/60"
                        >
                          Mark Under Review
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleReviewDecision(claim, 'ownership_verified')}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold hover:bg-emerald-400"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          Approve Ownership (Human Verified)
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleReviewDecision(claim, 'rejected')}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-500"
                        >
                          <ShieldX className="w-3.5 h-3.5" />
                          Reject Claim
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
