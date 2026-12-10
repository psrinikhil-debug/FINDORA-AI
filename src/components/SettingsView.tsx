import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Shield, UserCog } from 'lucide-react';
import type { UserPrivateInfo, UserProfile, UserRole } from '../types/findora.ts';
import { grantRoleToUser, updateUserProfileDetails } from '../services/firestoreService.ts';
import { fetchServerHealth } from '../services/apiClient.ts';

interface SettingsViewProps {
  profile: UserProfile;
  privateInfo: UserPrivateInfo | null;
  onRefresh: () => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  profile,
  privateInfo,
  onRefresh,
}) => {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [department, setDepartment] = useState(profile.department ?? '');
  const [phone, setPhone] = useState(privateInfo?.phone ?? '');
  const [campusId, setCampusId] = useState(privateInfo?.campusId ?? '');

  // Admin role assignment
  const [targetUid, setTargetUid] = useState('');
  const [targetRole, setTargetRole] = useState<UserRole>('reviewer');

  const [health, setHealth] = useState<{
    status: string;
    geminiConfigured: boolean;
    firebaseProjectConfigured: boolean;
    storageMode: string;
  } | null>(null);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    fetchServerHealth()
      .then((h) => setHealth(h))
      .catch(() => setHealth(null));
  }, []);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await updateUserProfileDetails(profile.uid, {
        displayName,
        department,
        phone,
        campusId,
        email: privateInfo?.email,
      });
      setNotice('Profile and isolated private contact details updated.');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleAssignRole = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await grantRoleToUser(profile.uid, targetUid, targetRole);
      setNotice(`Assigned role "${targetRole}" to user ${targetUid}.`);
      setTargetUid('');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Role update failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="text-2xl font-semibold text-white">Settings &amp; Access Governance</h2>
        <p className="text-sm text-slate-400 mt-0.5">
          Manage your operational profile, isolated private contact details, and role-based access policies.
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

      <form onSubmit={handleSaveProfile} className="findora-panel rounded-xl p-6 space-y-4">
        <h3 className="text-base font-semibold text-white">Account Profile &amp; Isolated PII</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="space-y-1.5">
            <label htmlFor="set-name" className="block text-slate-300">Display Name</label>
            <input
              id="set-name"
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#070d1f] border border-slate-700/80 text-sm text-white"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="set-dept" className="block text-slate-300">Campus Department / Affiliation</label>
            <input
              id="set-dept"
              type="text"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#070d1f] border border-slate-700/80 text-sm text-white"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="set-phone" className="block text-slate-300">Private Phone (Isolated in private/info)</label>
            <input
              id="set-phone"
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Never displayed on public reports"
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#070d1f] border border-slate-700/80 text-sm text-white"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="set-campus-id" className="block text-slate-300">Campus ID (Isolated in private/info)</label>
            <input
              id="set-campus-id"
              type="text"
              value={campusId}
              onChange={(e) => setCampusId(e.target.value)}
              placeholder="Optional"
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#070d1f] border border-slate-700/80 text-sm text-white"
            />
          </div>
        </div>

        <div className="pt-2 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
          <span className="font-mono-tabular">
            UID: {profile.uid} · Assigned Role: <strong className="text-cyan-300 capitalize">{profile.role}</strong>
          </span>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 rounded-lg bg-cyan-500 text-slate-950 font-semibold text-xs hover:bg-cyan-400 disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save Profile'}
          </button>
        </div>
      </form>

      {profile.role === 'admin' && (
        <form onSubmit={handleAssignRole} className="findora-panel rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <UserCog className="w-4 h-4 text-cyan-400" />
            <h3 className="text-base font-semibold text-white">Campus Administrator — Role Assignment</h3>
          </div>
          <p className="text-xs text-slate-400">
            Grant Authorized Reviewer or Campus Administrator privileges by writing to the trusted <code className="font-mono-tabular text-slate-300">admins/{'{uid}'}</code> registry enforced by Firestore security rules.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input
              type="text"
              required
              value={targetUid}
              onChange={(e) => setTargetUid(e.target.value)}
              placeholder="Target Firebase User UID"
              className="md:col-span-2 px-3.5 py-2 rounded-lg bg-[#070d1f] border border-slate-700/80 text-xs text-white font-mono-tabular"
            />
            <select
              aria-label="Role to assign"
              value={targetRole}
              onChange={(e) => setTargetRole(e.target.value as UserRole)}
              className="px-3.5 py-2 rounded-lg bg-[#070d1f] border border-slate-700/80 text-xs text-white"
            >
              <option value="reviewer">Authorized Reviewer</option>
              <option value="admin">Campus Administrator</option>
            </select>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-lg bg-slate-900 border border-cyan-500/40 text-xs font-semibold text-cyan-300 hover:bg-cyan-950/40"
          >
            Assign Role
          </button>
        </form>
      )}

      {/* Backend Configuration Verification */}
      <div className="findora-panel rounded-xl p-6 space-y-3">
        <div className="flex items-center gap-2">
          <Shield className="w-4 h-4 text-emerald-400" />
          <h3 className="text-base font-semibold text-white">Backend Service Verification</h3>
        </div>
        {health ? (
          <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div>
              <dt className="text-slate-500">Gemini Server API</dt>
              <dd className={health.geminiConfigured ? 'text-emerald-400 font-medium' : 'text-amber-300 font-medium'}>
                {health.geminiConfigured ? 'Configured on server' : 'Missing GEMINI_API_KEY secret'}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Firebase Project Config</dt>
              <dd className={health.firebaseProjectConfigured ? 'text-emerald-400 font-medium' : 'text-rose-400 font-medium'}>
                {health.firebaseProjectConfigured ? 'Connected' : 'Not configured'}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Evidence Storage Mode</dt>
              <dd className="text-slate-200 font-mono-tabular">{health.storageMode}</dd>
            </div>
          </dl>
        ) : (
          <p className="text-xs text-slate-400">Checking backend health endpoint...</p>
        )}
      </div>
    </div>
  );
};
