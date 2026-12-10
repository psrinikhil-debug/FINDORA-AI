import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Bell,
  FilePlus2,
  FileSearch,
  FolderSearch,
  GitCompare,
  LayoutDashboard,
  MapPin,
  Menu,
  PackageCheck,
  RefreshCw,
  SearchCheck,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { NavSection, UserProfile } from './types/findora.ts';
import {
  loadWorkspaceData,
  seedDemoDataset,
  type WorkspaceSnapshot,
} from './services/firestoreService.ts';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { FindoraLogo } from './components/FindoraLogo.tsx';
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

const OPERATOR_PROFILE_STORAGE_KEY = 'findora_operator_profile_v1';

const DEFAULT_OPERATOR_PROFILE: UserProfile = {
  uid: 'findora_operator',
  displayName: 'FINDORA Operator',
  role: 'admin',
  department: 'Hyderabad Lost & Found Command',
  isDemo: false,
};

function loadSavedProfile(): UserProfile {
  try {
    const raw = window.localStorage.getItem(OPERATOR_PROFILE_STORAGE_KEY);
    if (!raw) return DEFAULT_OPERATOR_PROFILE;
    const parsed = JSON.parse(raw) as Partial<UserProfile>;
    return {
      uid: typeof parsed.uid === 'string' && parsed.uid ? parsed.uid : DEFAULT_OPERATOR_PROFILE.uid,
      displayName:
        typeof parsed.displayName === 'string' && parsed.displayName.trim()
          ? parsed.displayName.trim()
          : DEFAULT_OPERATOR_PROFILE.displayName,
      role:
        parsed.role === 'student' ||
        parsed.role === 'finder' ||
        parsed.role === 'reviewer' ||
        parsed.role === 'admin'
          ? parsed.role
          : 'admin',
      department:
        typeof parsed.department === 'string'
          ? parsed.department
          : DEFAULT_OPERATOR_PROFILE.department,
      isDemo: false,
    };
  } catch {
    return DEFAULT_OPERATOR_PROFILE;
  }
}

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
  const [profile, setProfile] = useState<UserProfile>(() => loadSavedProfile());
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

  const handleUpdateProfile = (next: UserProfile) => {
    setProfile(next);
    try {
      window.localStorage.setItem(OPERATOR_PROFILE_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors in restricted contexts
    }
  };

  const refreshWorkspace = useCallback(async () => {
    setLoadingData(true);
    setBannerError(null);
    try {
      const data = await loadWorkspaceData();
      setWorkspace(data);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to sync Firestore workspace.');
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoadingData(true);
      try {
        const data = await loadWorkspaceData();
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
  }, []);

  const handleSeedDemo = async () => {
    setSeedingDemo(true);
    setBannerError(null);
    try {
      await seedDemoDataset(profile);
      await refreshWorkspace();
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

  const unreadNotifications = workspace.notifications.filter((n) => !n.isRead).length;
  const activeNavMeta = NAV_ITEMS.find((n) => n.id === activeTab) ?? NAV_ITEMS[0];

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

        <div className="p-4 border-t border-slate-800/80">
          <div className="text-xs">
            <p className="font-semibold text-slate-200 truncate">{profile.displayName}</p>
            <p className="text-slate-500 capitalize">{profile.role}</p>
          </div>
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
            <div className="p-4 border-t border-slate-800 text-xs">
              <p className="font-semibold text-slate-200 truncate">{profile.displayName}</p>
              <p className="text-slate-500 capitalize">{profile.role}</p>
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
              profile={profile}
              reports={workspace.lostReports}
              onRefresh={() => refreshWorkspace()}
              onOpenDossier={handleOpenDossier}
            />
          )}

          {activeTab === 'report-found' && (
            <ReportFormView
              mode="found"
              profile={profile}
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
              profile={profile}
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
              profile={profile}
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
              profile={profile}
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
              profile={profile}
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
              profile={profile}
              onUpdateProfile={handleUpdateProfile}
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
