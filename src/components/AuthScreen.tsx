import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  LogIn,
  Mail,
  Shield,
  UserPlus,
} from 'lucide-react';
import { auth, googleProvider } from '../firebase.ts';
import type { UserRole } from '../types/findora.ts';
import { FindoraLogo } from './FindoraLogo.tsx';

interface AuthScreenProps {
  onRolePreference: (role: UserRole) => void;
}

const WORKFLOW_STEPS = [
  'Report Lost or Found Item',
  'Gemini Visual Analysis',
  'Explainable Matching Engine',
  'Evidence Dossier Comparison',
  'Private Ownership Guardian',
  'Human-Verified Recovery',
];

export const AuthScreen: React.FC<AuthScreenProps> = ({ onRolePreference }) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [roleChoice, setRoleChoice] = useState<'student' | 'finder'>('student');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    onRolePreference(roleChoice);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
      setError(msg.replace(/^Firebase:\s*/i, ''));
    } finally {
      setBusy(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    onRolePreference(roleChoice);

    try {
      if (mode === 'register') {
        if (displayName.trim().length < 2) {
          throw new Error('Please enter your display name (at least 2 characters).');
        }
        if (password.length < 8) {
          throw new Error('Password must be at least 8 characters long.');
        }
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await updateProfile(cred.user, { displayName: displayName.trim() });
        await sendEmailVerification(cred.user);
        setNotice(
          'Account created. A verification link has been sent to your email address—verify your email to unlock full database access.',
        );
      } else {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      }
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Authentication failed.';
      if (raw.includes('operation-not-allowed')) {
        setError(
          'Email/Password sign-in is not yet enabled in your Firebase Console. Use "Continue with Google" now, or enable Email/Password under Firebase Console > Authentication > Sign-in method.',
        );
      } else {
        setError(raw.replace(/^Firebase:\s*/i, ''));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen findora-grid-bg flex flex-col justify-center px-6 py-12">
      <div className="max-w-5xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
        {/* Left intelligence briefing panel */}
        <div className="lg:col-span-7 flex flex-col justify-between py-4 space-y-8">
          <div className="space-y-6">
            <div className="flex items-center gap-3.5">
              <FindoraLogo size={44} />
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-white">FINDORA AI</h1>
                <p className="text-sm text-cyan-300 font-medium">Lost something? Let AI find it.</p>
              </div>
            </div>

            <div className="space-y-4 max-w-xl">
              <h2 className="text-3xl sm:text-4xl font-semibold text-white leading-tight">
                Campus lost-and-found intelligence built on verifiable evidence.
              </h2>
              <p className="text-base text-slate-300 leading-relaxed">
                Analyze item photographs with Gemini visual detection, surface explainable matches across campus zones, protect hidden ownership proofs, and coordinate human-verified recoveries.
              </p>
            </div>
          </div>

          <div className="findora-panel rounded-xl p-6 space-y-4">
            <h3 className="text-sm font-semibold text-slate-200">End-to-End Investigation Pipeline</h3>
            <ol className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm text-slate-300">
              {WORKFLOW_STEPS.map((step, index) => (
                <li key={step} className="flex items-baseline gap-2.5">
                  <span className="font-mono-tabular text-xs font-semibold text-cyan-400">
                    0{index + 1}.
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
            <div className="pt-3 border-t border-slate-800/80 flex items-start gap-2.5 text-xs text-slate-400">
              <Shield className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
              <span>
                Private verification answers are isolated from claimants. Algorithmic match scores never substitute for authorized human ownership approval.
              </span>
            </div>
          </div>
        </div>

        {/* Right sign-in / registration card */}
        <div className="lg:col-span-5 findora-panel rounded-xl p-7 sm:p-8 flex flex-col justify-between space-y-6">
          <div className="space-y-6">
            <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 pb-4">
              <h3 className="text-lg font-semibold text-white">
                {mode === 'login' ? 'Sign In to Command Center' : 'Create Campus Account'}
              </h3>
              <div className="flex items-center gap-1 p-1 bg-slate-900/90 rounded-lg border border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError(null);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    mode === 'login'
                      ? 'bg-cyan-500 text-slate-950 font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Login
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError(null);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    mode === 'register'
                      ? 'bg-cyan-500 text-slate-950 font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Register
                </button>
              </div>
            </div>

            {/* Primary Google Sign-In */}
            <button
              type="button"
              disabled={busy}
              onClick={handleGoogleSignIn}
              className="w-full py-3 px-4 rounded-lg bg-white text-slate-950 font-semibold text-sm hover:bg-slate-100 disabled:opacity-60 transition-colors flex items-center justify-center gap-2.5"
            >
              <LogIn className="w-4 h-4" />
              {busy ? 'Authenticating...' : 'Continue with Google'}
            </button>

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-slate-800" />
              <span className="mx-3 text-xs text-slate-500">or use campus email</span>
              <div className="flex-grow border-t border-slate-800" />
            </div>

            {error && (
              <div
                role="alert"
                className="p-3.5 rounded-lg bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs flex items-start gap-2.5 leading-relaxed"
              >
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {notice && (
              <div
                role="status"
                className="p-3.5 rounded-lg bg-emerald-950/60 border border-emerald-500/40 text-emerald-200 text-xs flex items-start gap-2.5 leading-relaxed"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>{notice}</span>
              </div>
            )}

            <form onSubmit={handleEmailAuth} className="space-y-4">
              {mode === 'register' && (
                <>
                  <div className="space-y-1.5">
                    <label htmlFor="auth-name" className="block text-xs font-medium text-slate-300">
                      Full Name
                    </label>
                    <input
                      id="auth-name"
                      type="text"
                      required
                      maxLength={100}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Alex Rivera"
                      className="w-full px-3.5 py-2.5 rounded-lg bg-[#070d1f] border border-slate-700/80 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="auth-role" className="block text-xs font-medium text-slate-300">
                      Account Role
                    </label>
                    <select
                      id="auth-role"
                      value={roleChoice}
                      onChange={(e) => setRoleChoice(e.target.value as 'student' | 'finder')}
                      className="w-full px-3.5 py-2.5 rounded-lg bg-[#070d1f] border border-slate-700/80 text-sm text-white focus:border-cyan-400"
                    >
                      <option value="student">Student / Campus Member</option>
                      <option value="finder">Finder / Good Samaritan</option>
                    </select>
                    <p className="text-xs text-slate-500">
                      Reviewer and Campus Administrator roles are assigned strictly by authorized administrators.
                    </p>
                  </div>
                </>
              )}

              <div className="space-y-1.5">
                <label htmlFor="auth-email" className="block text-xs font-medium text-slate-300">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                  <input
                    id="auth-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="student@university.edu"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-lg bg-[#070d1f] border border-slate-700/80 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="auth-password" className="block text-xs font-medium text-slate-300">
                  Password
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                  <input
                    id="auth-password"
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-lg bg-[#070d1f] border border-slate-700/80 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 px-4 rounded-lg bg-cyan-500 text-slate-950 font-semibold text-sm hover:bg-cyan-400 disabled:opacity-60 transition-colors flex items-center justify-center gap-2"
              >
                {mode === 'login' ? <LogIn className="w-4 h-4" /> : <UserPlus className="w-4 h-4" />}
                {busy
                  ? 'Processing...'
                  : mode === 'login'
                    ? 'Sign In with Email'
                    : 'Register Account'}
              </button>
            </form>
          </div>

          <p className="text-xs text-slate-500 pt-2 border-t border-slate-800/80">
            Protected by Firebase Authentication, Firestore security rules, and server-side ID token verification.
          </p>
        </div>
      </div>
    </div>
  );
};
