import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, sendEmailVerification, signOut, type User } from 'firebase/auth';
import {
  BarChart3,
  Bell,
  FilePlus2,
  FileSearch,
  FolderSearch,
  GitCompare,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  PackageCheck,
  RefreshCw,
  SearchCheck,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';
import { auth } from './firebase.ts';
import type {
  NavSection,
  UserPrivateInfo,
  UserProfile,
  UserRole,
} from './types/findora.ts';
import {
  ensureUserProfile,
  loadWorkspaceData,
  seedDemoDataset,
  type WorkspaceSnapshot,
} from './services/firestoreService.ts';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { FindoraLogo } from './components/FindoraLogo.tsx';
import { AuthScreen } from './components/AuthScreen.tsx';
import { CommandCenterView } from './components/CommandCenterView.tsx';
import { ReportFormView } from './components/ReportFormView.tsx';
import { DetectiveMapView } from './components/DetectiveMapView.tsx';
import { MatchIntelligenceView } from './components/MatchIntelligenceView.tsx';
import { InvestigationsView } from './components/InvestigationsView.tsx';
import { EvidenceDossierView } from './components/EvidenceDossierView.tsx';
import { OwnershipGuardianView } from './components/OwnershipGuardianView.tsx';
import { RecoveryCenterView } from './components/RecoveryCenterView.tsx';
import { NotificationsView } from './components/NotificationsView.tsx';
import { CampusAnalyticsView } from './components/CampusAnalyticsView.tsx';
import { SettingsView } from './components/SettingsView.tsx';

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'command-center', label: 'Command Center', icon: LayoutDashboard },
  { id: 'report-lost', label: 'Report Lost', icon: FilePlus2 },
  { id: 'report-found', label: 'Report Found', icon: SearchCheck },
  { id: 'detective-map', label: 'Live Detective Map', icon: MapPin },
  { id: 'match-intelligence', label: 'AI Match Intelligence', icon: GitCompare },
  { id: 'investigations', label: 'Investigations', icon: FolderSearch },
  { id: 'evidence-dossiers', label: 'Evidence Dossiers', icon: FileSearch },
  { id: 'ownership-guardian', label: 'Ownership Guardian', icon: ShieldCheck },
  { id: 'recovery-center', label: 'Recovery Center', icon: PackageCheck },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'campus-analytics', label: 'Campus Analytics', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const EMPTY_WORKSPACE: WorkspaceSnapshot = {
  lostReports: [],
  foundReports: [],
  matches: [],
  questionSets: [],
  claims: [],
  recoveries: [],
  investigations: [],
  notifications: [],
  auditLogs: [],
};

function FindoraWorkspace() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [preferredRole, setPreferredRole] = useState<UserRole>('student');
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [privateInfo, setPrivateInfo] = useState<UserPrivateInfo | null>(null);
  const [workspace, setWorkspace] = useState<WorkspaceSnapshot>(EMPTY_WORKSPACE);

  const [activeTab, setActiveTab] = useState<NavSection>('command-center');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [includeDemo, setIncludeDemo] = useState(true);
  const [loadingData, setLoadingData] = useState(false);
  const [seedingDemo, setSeedingDemo] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);

  // Contextual cross-view selections
  const [selectedDossier, setSelectedDossier] = useState<{
    reportId: string;
    sourceType: 'lost' | 'found';
    matchId?: string;
  } | null>(null);
  const [preselectedClaimMatchId, setPreselectedClaimMatchId] = useState<string | null>(null);
  const [preselectedInvestigationLostId, setPreselectedInvestigationLostId] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        setProfile(null);
        setPrivateInfo(null);
        setWorkspace(EMPTY_WORKSPACE);
      }
    });
    return unsubscribe;
  }, []);

  const refreshWorkspace = useCallback(
    async (userObj?: User | null, currentProfile?: UserProfile | null) => {
      const targetUser = userObj ?? firebaseUser;
      if (!targetUser || !targetUser.emailVerified) return;

      setLoadingData(true);
      setBannerError(null);
      try {
        let activeProfile = currentProfile ?? profile;
        if (!activeProfile) {
          const ensured = await ensureUserProfile(targetUser, preferredRole);
          activeProfile = ensured.profile;
          setProfile(ensured.profile);
          setPrivateInfo(ensured.privateInfo);
        }
        const data = await loadWorkspaceData(targetUser.uid, activeProfile.role);
        setWorkspace(data);
      } catch (err) {
        setBannerError(err instanceof Error ? err.message : 'Unable to sync Firestore workspace.');
      } finally {
        setLoadingData(false);
      }
    },
    [firebaseUser, profile, preferredRole],
  );

  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    if (!firebaseUser.emailVerified) return;

    let cancelled = false;
    (async () => {
      setLoadingData(true);
      try {
        const ensured = await ensureUserProfile(firebaseUser, preferredRole);
        if (cancelled) return;
        setProfile(ensured.profile);
        setPrivateInfo(ensured.privateInfo);
        const data = await loadWorkspaceData(firebaseUser.uid, ensured.profile.role);
        if (!cancelled) setWorkspace(data);
      } catch (err) {
        if (!cancelled) {
          setBannerError(err instanceof Error ? err.message : 'Failed to load workspace.');
        }
      } finally {
        if (!cancelled) setLoadingData(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, firebaseUser, preferredRole]);

  const handleSeedDemo = async () => {
    if (!firebaseUser || !profile) return;
    setSeedingDemo(true);
    setBannerError(null);
    try {
      await seedDemoDataset(firebaseUser, profile);
      await refreshWorkspace(firebaseUser, profile);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Failed to load demo dataset.');
    } finally {
      setSeedingDemo(false);
    }
  };

  const handleOpenDossier = (target: {
    reportId: string;
    sourceType: 'lost' | 'found';
    matchId?: string;
  }) => {
    setSelectedDossier(target);
    setActiveTab('evidence-dossiers');
    setMobileMenuOpen(false);
  };

  const handleStartClaim = (matchId: string) => {
    setPreselectedClaimMatchId(matchId);
    setActiveTab('ownership-guardian');
    setMobileMenuOpen(false);
  };

  const handleStartInvestigation = (lostReportId: string) => {
    setPreselectedInvestigationLostId(lostReportId);
    setActiveTab('investigations');
    setMobileMenuOpen(false);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen findora-grid-bg flex items-center justify-center">
        <div className="flex flex-col items-center gap-3 text-slate-300">
          <FindoraLogo size={42} />
          <p className="text-sm font-medium">Initializing FINDORA AI...</p>
        </div>
      </div>
    );
  }

  if (!firebaseUser) {
    return <AuthScreen onRolePreference={setPreferredRole} />;
  }

  if (!firebaseUser.emailVerified) {
    return (
      <div className="min-h-screen findora-grid-bg flex items-center justify-center p-6">
        <div className="max-w-md w-full findora-panel rounded-xl p-7 space-y-5 text-center">
          <FindoraLogo size={42} className="mx-auto" />
          <h2 className="text-xl font-semibold text-white">Verify Your Email Address</h2>
          <p className="text-sm text-slate-300 leading-relaxed">
            FINDORA AI security rules require a verified email address before accessing campus lost-and-found records. Check <strong className="text-white">{firebaseUser.email}</strong> for your verification link, then reload.
          </p>
          <div className="flex flex-col sm:flex-row gap-2.5 justify-center">
            <button
              type="button"
              onClick={() => sendEmailVerification(firebaseUser)}
              className="px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 font-semibold text-xs hover:bg-cyan-400"
            >
              Resend Verification Email
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-200 hover:text-white"
            >
              I Verified — Continue
            </button>
            <button
              type="button"
              onClick={() => signOut(auth)}
              className="px-4 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-rose-300 hover:text-rose-200"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  const unreadNotifications = workspace.notifications.filter((n) => !n.isRead).length;
  const activeNavMeta = NAV_ITEMS.find((n) => n.id === activeTab) ?? NAV_ITEMS[0];

  const activeProfile: UserProfile = profile ?? {
    uid: firebaseUser.uid,
    displayName: firebaseUser.displayName || 'Campus Member',
    role: preferredRole,
    isDemo: false,
  };

  return (
    <div className="min-h-screen findora-grid-bg flex text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 border-r border-slate-800/80 bg-[#060b1a]/95 sticky top-0 h-screen">
        <div className="px-5 py-5 border-b border-slate-800/80 flex items-center gap-3">
          <FindoraLogo size={32} />
          <span className="text-lg font-bold tracking-tight text-white whitespace-nowrap">
            FINDORA AI
          </span>
        </div>

        <nav aria-label="Primary navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-900/70 border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'notifications' && unreadNotifications > 0 && (
                  <span className="font-mono-tabular text-xs font-semibold text-rose-400">
                    {unreadNotifications}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800/80 space-y-3">
          <div className="text-xs">
            <p className="font-semibold text-slate-200 truncate">{activeProfile.displayName}</p>
            <p className="text-slate-500 capitalize">{activeProfile.role}</p>
          </div>
          <button
            type="button"
            onClick={() => signOut(auth)}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs font-medium text-slate-300 hover:text-rose-300 hover:border-rose-500/40 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-72 max-w-[85vw] bg-[#060b1a] border-r border-slate-800 flex flex-col h-full">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <FindoraLogo size={28} />
                <span className="font-bold text-white">FINDORA AI</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="p-2 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium ${
                      active
                        ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                        : 'text-slate-300 hover:bg-slate-900'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </span>
                    {item.id === 'notifications' && unreadNotifications > 0 && (
                      <span className="font-mono-tabular text-xs text-rose-400">{unreadNotifications}</span>
                    )}
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-800">
              <button
                type="button"
                onClick={() => signOut(auth)}
                className="w-full py-2.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-200 flex items-center justify-center gap-2"
              >
                <LogOut className="w-4 h-4" />
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-14 px-4 sm:px-6 border-b border-slate-800/80 bg-[#050814]/90 backdrop-blur-md flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-1 rounded-lg text-slate-300 hover:bg-slate-900"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-sm font-medium text-slate-400 hidden sm:inline whitespace-nowrap">
              FINDORA AI /
            </span>
            <h1 className="text-sm font-semibold text-white truncate">{activeNavMeta.label}</h1>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={loadingData}
              onClick={() => refreshWorkspace()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-300 hover:text-cyan-300 hover:border-cyan-500/40 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`} />
              Sync
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1440px] w-full mx-auto">
          {bannerError && (
            <div
              role="alert"
              className="mb-5 p-4 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200"
            >
              {bannerError}
            </div>
          )}

          {activeTab === 'command-center' && (
            <CommandCenterView
              lostReports={workspace.lostReports}
              foundReports={workspace.foundReports}
              matches={workspace.matches}
              claims={workspace.claims}
              recoveries={workspace.recoveries}
              investigations={workspace.investigations}
              auditLogs={workspace.auditLogs}
              includeDemo={includeDemo}
              onToggleIncludeDemo={setIncludeDemo}
              onSeedDemo={handleSeedDemo}
              seedingDemo={seedingDemo}
              onNavigate={setActiveTab}
              onOpenDossier={handleOpenDossier}
            />
          )}

          {activeTab === 'report-lost' && (
            <ReportFormView
              mode="lost"
              profile={activeProfile}
              reports={workspace.lostReports}
              onRefresh={() => refreshWorkspace()}
              onOpenDossier={handleOpenDossier}
            />
          )}

          {activeTab === 'report-found' && (
            <ReportFormView
              mode="found"
              profile={activeProfile}
              reports={workspace.foundReports}
              onRefresh={() => refreshWorkspace()}
              onOpenDossier={handleOpenDossier}
            />
          )}

          {activeTab === 'detective-map' && (
            <div className="space-y-4">
              <div>
                <h2 className="text-2xl font-semibold text-white">Live Detective Map</h2>
                <p className="text-sm text-slate-400 mt-0.5">
                  Interactive campus map with clustered markers, live filters, and unmapped report access. Coordinates are never fabricated.
                </p>
              </div>
              <DetectiveMapView
                lostReports={includeDemo ? workspace.lostReports : workspace.lostReports.filter((r) => !r.isDemo)}
                foundReports={includeDemo ? workspace.foundReports : workspace.foundReports.filter((r) => !r.isDemo)}
                matches={includeDemo ? workspace.matches : workspace.matches.filter((m) => !m.isDemo)}
                onOpenDossier={handleOpenDossier}
              />
            </div>
          )}

          {activeTab === 'match-intelligence' && (
            <MatchIntelligenceView
              profile={activeProfile}
              lostReports={workspace.lostReports}
              foundReports={workspace.foundReports}
              matches={workspace.matches}
              onRefresh={() => refreshWorkspace()}
              onOpenDossier={handleOpenDossier}
              onStartClaim={handleStartClaim}
            />
          )}

          {activeTab === 'investigations' && (
            <InvestigationsView
              profile={activeProfile}
              lostReports={workspace.lostReports}
              foundReports={workspace.foundReports}
              matches={workspace.matches}
              investigations={workspace.investigations}
              preselectedLostId={preselectedInvestigationLostId}
              onRefresh={() => refreshWorkspace()}
            />
          )}

          {activeTab === 'evidence-dossiers' && (
            <EvidenceDossierView
              lostReports={workspace.lostReports}
              foundReports={workspace.foundReports}
              matches={workspace.matches}
              selectedTarget={selectedDossier}
              onSelectTarget={setSelectedDossier}
              onStartClaim={handleStartClaim}
              onStartInvestigation={handleStartInvestigation}
            />
          )}

          {activeTab === 'ownership-guardian' && (
            <OwnershipGuardianView
              profile={activeProfile}
              lostReports={workspace.lostReports}
              foundReports={workspace.foundReports}
              matches={workspace.matches}
              questionSets={workspace.questionSets}
              claims={workspace.claims}
              preselectedMatchId={preselectedClaimMatchId}
              onRefresh={() => refreshWorkspace()}
            />
          )}

          {activeTab === 'recovery-center' && (
            <RecoveryCenterView
              profile={activeProfile}
              lostReports={workspace.lostReports}
              foundReports={workspace.foundReports}
              recoveries={workspace.recoveries}
              onRefresh={() => refreshWorkspace()}
            />
          )}

          {activeTab === 'notifications' && (
            <NotificationsView
              notifications={workspace.notifications}
              onRefresh={() => refreshWorkspace()}
              onNavigate={setActiveTab}
            />
          )}

          {activeTab === 'campus-analytics' && (
            <CampusAnalyticsView
              lostReports={workspace.lostReports}
              foundReports={workspace.foundReports}
              claims={workspace.claims}
              recoveries={workspace.recoveries}
              investigations={workspace.investigations}
              includeDemo={includeDemo}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              profile={activeProfile}
              privateInfo={privateInfo}
              onRefresh={() => refreshWorkspace()}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <FindoraWorkspace />
    </ErrorBoundary>
  );
}
