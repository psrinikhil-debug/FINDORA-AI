import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Shield } from 'lucide-react';
import type { UserProfile, UserRole } from '../types/findora.ts';
import { fetchServerHealth } from '../services/apiClient.ts';

interface SettingsViewProps {
  profile: UserProfile;
  onUpdateProfile: (next: UserProfile) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  profile,
  onUpdateProfile,
}) => {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [department, setDepartment] = useState(profile.department ?? '');
  const [role, setRole] = useState<UserRole>(profile.role);

  const [health, setHealth] = useState<{
    status: string;
    geminiConfigured: boolean;
    firebaseProjectConfigured: boolean;
    storageMode: string;
  } | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    fetchServerHealth()
      .then((h) => setHealth(h))
      .catch(() => setHealth(null));
  }, []);

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const cleanName = displayName.trim();
    if (cleanName.length < 2) {
      setError('Display name must be at least 2 characters.');
      return;
    }

    onUpdateProfile({
      ...profile,
      displayName: cleanName.slice(0, 100),
      department: department.trim().slice(0, 120),
      role,
    });
    setNotice('Workspace operator profile updated.');
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="text-2xl font-semibold text-white">Settings &amp; Workspace Preferences</h2>
        <p className="text-sm text-slate-400 mt-0.5">
          Configure your operator display details, active workspace role, and verify backend service status.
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
        <h3 className="text-base font-semibold text-white">Operator Profile</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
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
            <label htmlFor="set-dept" className="block text-slate-300">Department / Desk</label>
            <input
              id="set-dept"
              type="text"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#070d1f] border border-slate-700/80 text-sm text-white"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="set-role" className="block text-slate-300">Workspace Role</label>
            <select
              id="set-role"
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#070d1f] border border-slate-700/80 text-sm text-white"
            >
              <option value="admin">Administrator (Full Access)</option>
              <option value="reviewer">Authorized Reviewer</option>
              <option value="student">Student / Reporter</option>
              <option value="finder">Finder</option>
            </select>
          </div>
        </div>

        <div className="pt-2 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
          <span className="font-mono-tabular">
            Operator ID: {profile.uid} · Active Role: <strong className="text-cyan-300 capitalize">{profile.role}</strong>
          </span>
          <button
            type="submit"
            className="px-5 py-2 rounded-lg bg-cyan-500 text-slate-950 font-semibold text-xs hover:bg-cyan-400"
          >
            Save Preferences
          </button>
        </div>
      </form>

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
