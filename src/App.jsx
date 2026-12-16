import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import Snackbar from '@mui/material/Snackbar'
import Alert from '@mui/material/Alert'

import { fetchIssues } from './api/issueApi'
import { fetchSprints } from './api/sprintApi'
import { fetchDashboard, fetchRoadmap, fetchActivity } from './api/dashboardApi'
import { fetchMembers, fetchProfile } from './api/memberApi'
import { fetchProjects } from './api/projectApi'
import { fetchCurrentUser } from './api/authApi'

import { useAuth } from './context/AuthContext'
import { AuthProvider } from './context/AuthProvider'
import { ThemeProvider } from './context/ThemeProvider'
import { useIssues } from './context/IssueContext'
import { IssueProvider } from './context/IssueProvider'
import { useSprints } from './context/SprintContext'
import { SprintProvider } from './context/SprintProvider'
import { useAppData } from './context/AppDataContext'
import { AppDataProvider } from './context/AppDataProvider'
import { useMembers } from './context/MemberContext'
import { MemberProvider } from './context/MemberProvider'
import { useNotifications } from './context/NotificationContext'
import { NotificationProvider } from './context/NotificationProvider'

import { ErrorBoundary } from './components/common/ErrorBoundary'
import { useFocusMainOnRouteChange } from './hooks/useFocusMainOnRouteChange'
import { MobileBottomNav } from './components/layout/MobileBottomNav'
import { RequireRole } from './components/auth/RequireRole'
import { CreateIssueModal } from './components/issues/CreateIssueModal'
import { CreateProjectModal } from './components/projects/CreateProjectModal'
import { KeyboardShortcutsDialog } from './components/shortcuts/KeyboardShortcutsDialog'
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts'

import { LoginPage } from './pages/LoginPage/LoginPage'
import { ACCEPT_INVITE_PATH, AcceptInvitePage } from './pages/AcceptInvitePage/AcceptInvitePage'
// JL-153: the three layout levels. RootLayout carries the shared top bar;
// JiraLayout and ConfluenceLayout are siblings under it, one per product.
import { RootLayout } from './components/layout/RootLayout'
import { JiraLayout } from './components/layout/JiraLayout'
import { ConfluenceLayout } from './components/layout/ConfluenceLayout'
import { LoadingState } from './components/common/LoadingState'
import { RESET_PASSWORD_PATH, ResetPasswordPage } from './pages/ResetPasswordPage/ResetPasswordPage'
import { NotFoundPage } from './pages/NotFoundPage/NotFoundPage'

// JL-512: lazy-load authenticated page routes so the initial bundle does not
// eagerly pull all 50+ pages (~25k LOC) on first load.
const lazyPage = (loader, name) => lazy(() => loader().then((m) => ({ default: m[name] })))

const SpacesPage = lazyPage(() => import('./pages/SpacesPage/SpacesPage'), 'SpacesPage')
const SpaceViewPage = lazyPage(() => import('./pages/SpacesPage/SpaceViewPage'), 'SpaceViewPage')
const WikiHomePage = lazyPage(() => import('./pages/WikiHomePage/WikiHomePage'), 'WikiHomePage')
const WikiPageViewer = lazyPage(() => import('./pages/WikiHomePage/WikiPageViewer'), 'WikiPageViewer')
const WikiListPage = lazyPage(() => import('./pages/WikiHomePage/WikiListPage'), 'WikiListPage')
const WikiSearchPage = lazyPage(() => import('./pages/WikiHomePage/WikiSearchPage'), 'WikiSearchPage')
const WikiAppsPage = lazyPage(() => import('./pages/WikiHomePage/WikiAppsPage'), 'WikiAppsPage')
const DashboardPage = lazyPage(() => import('./pages/DashboardPage/DashboardPage'), 'DashboardPage')
const BacklogPage = lazyPage(() => import('./pages/BacklogPage/BacklogPage'), 'BacklogPage')
const BoardPage = lazyPage(() => import('./pages/BoardPage/BoardPage'), 'BoardPage')
const ReportsPage = lazyPage(() => import('./pages/ReportsPage/ReportsPage'), 'ReportsPage')
const ReportBuilderPage = lazyPage(() => import('./pages/ReportBuilderPage/ReportBuilderPage'), 'ReportBuilderPage')
const RoadmapPage = lazyPage(() => import('./pages/RoadmapPage/RoadmapPage'), 'RoadmapPage')
const IssueListPage = lazyPage(() => import('./pages/ListPage/IssueListPage'), 'IssueListPage')
const ProfilePage = lazyPage(() => import('./pages/ProfilePage/ProfilePage'), 'ProfilePage')
const IssueDetailPage = lazyPage(() => import('./pages/IssueDetailPage/IssueDetailPage'), 'IssueDetailPage')
const ActiveSprintPage = lazyPage(() => import('./pages/ActiveSprintPage/ActiveSprintPage'), 'ActiveSprintPage')
const ProjectsPage = lazyPage(() => import('./pages/ProjectsPage/ProjectsPage'), 'ProjectsPage')
const ProjectSettingsPage = lazyPage(() => import('./pages/ProjectSettingsPage/ProjectSettingsPage'), 'ProjectSettingsPage')
const WorkflowEditorPage = lazyPage(() => import('./pages/WorkflowEditorPage/WorkflowEditorPage'), 'WorkflowEditorPage')
const TeamsPage = lazyPage(() => import('./pages/TeamsPage/TeamsPage'), 'TeamsPage')
const TeamDirectoryPage = lazyPage(() => import('./pages/TeamDirectoryPage/TeamDirectoryPage'), 'TeamDirectoryPage')
const TeamProfilePage = lazyPage(() => import('./pages/TeamProfilePage/TeamProfilePage'), 'TeamProfilePage')
const FiltersPage = lazyPage(() => import('./pages/FiltersPage/FiltersPage'), 'FiltersPage')
const ProjectSummaryPage = lazyPage(() => import('./pages/ProjectSummaryPage/ProjectSummaryPage'), 'ProjectSummaryPage')
const ActivityFeedPage = lazyPage(() => import('./pages/ActivityFeedPage/ActivityFeedPage'), 'ActivityFeedPage')
const WikiPage = lazyPage(() => import('./pages/WikiPage/WikiPage'), 'WikiPage')
const WebhooksPage = lazyPage(() => import('./pages/WebhooksPage/WebhooksPage'), 'WebhooksPage')
const InboundEmailPage = lazyPage(() => import('./pages/InboundEmailPage/InboundEmailPage'), 'InboundEmailPage')
const SharedDashboardsPage = lazyPage(() => import('./pages/SharedDashboardsPage/SharedDashboardsPage'), 'SharedDashboardsPage')
const CrossProjectBoardPage = lazyPage(() => import('./pages/CrossProjectBoardPage/CrossProjectBoardPage'), 'CrossProjectBoardPage')
const AutomationPage = lazyPage(() => import('./pages/AutomationPage/AutomationPage'), 'AutomationPage')
const UserManagementPage = lazyPage(() => import('./pages/UserManagementPage/UserManagementPage'), 'UserManagementPage')
const AuditLogPage = lazyPage(() => import('./pages/AuditLogPage/AuditLogPage'), 'AuditLogPage')
const BiExportPage = lazyPage(() => import('./pages/BiExportPage/BiExportPage'), 'BiExportPage')
const ReleasesPage = lazyPage(() => import('./pages/ReleasesPage/ReleasesPage'), 'ReleasesPage')
const GoalsPage = lazyPage(() => import('./pages/GoalsPage/GoalsPage'), 'GoalsPage')
const AssetsPage = lazyPage(() => import('./pages/AssetsPage/AssetsPage'), 'AssetsPage')
const QueuesPage = lazyPage(() => import('./pages/QueuesPage/QueuesPage'), 'QueuesPage')
const IncidentsPage = lazyPage(() => import('./pages/IncidentsPage/IncidentsPage'), 'IncidentsPage')
const PortfolioPage = lazyPage(() => import('./pages/PortfolioPage/PortfolioPage'), 'PortfolioPage')
const KnowledgeBasePage = lazyPage(() => import('./pages/KnowledgeBasePage/KnowledgeBasePage'), 'KnowledgeBasePage')
const MarketplacePage = lazyPage(() => import('./pages/MarketplacePage/MarketplacePage'), 'MarketplacePage')
const PortalPage = lazyPage(() => import('./pages/PortalPage/PortalPage'), 'PortalPage')
const AdvancedRoadmapPage = lazyPage(() => import('./pages/AdvancedRoadmapPage/AdvancedRoadmapPage'), 'AdvancedRoadmapPage')
const PluginsPage = lazyPage(() => import('./pages/PluginsPage/PluginsPage'), 'PluginsPage')

import './styles/variables.css'
import './styles/theme.css'
import './styles/layout.css'
import './styles/shared.css'
import './styles/interactions.css'
import './pages/NotFoundPage/NotFoundPage.css'

/*
 * JL-187 (fosasoft): one editor for creating and editing a page, loaded on
 * demand — TipTap and its extensions are ~0.5 MB a reader never needs.
 *
 * ONE element instance for both routes, so when /wiki/new turns into
 * /wiki/pages/:id/edit after the first autosave, React keeps the mounted
 * editor (and the text in it) instead of starting a fresh one.
 */
const WikiPageEditor = lazy(() =>
  import('./pages/WikiHomePage/WikiPageEditor').then((m) => ({ default: m.WikiPageEditor })),
)
const PAGE_EDITOR = (
  <Suspense fallback={<LoadingState label="Loading editor…" variant="skeleton" rows={6} />}>
    <WikiPageEditor />
  </Suspense>
)

function AppContent() {
  const { isAuthenticated } = useAuth()
  const { loadIssues } = useIssues()
  const { loadSprints } = useSprints()
  const { loadAppData, setAppLoading, setAppError, loading, error } = useAppData()
  const { loadProfile, loadMembers, loadCurrentMember } = useMembers()
  const { loadNotifications } = useNotifications()
  const navigate = useNavigate()
  const location = useLocation()
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false)
  const [showCreate, setShowCreate] = useState(false)
  const [showShortcuts, setShowShortcuts] = useState(false)
  const [showCreateProject, setShowCreateProject] = useState(false)
  const [projectRefreshKey, setProjectRefreshKey] = useState(0)
  const [hasProjects, setHasProjects] = useState(true)
  const [permissionSnackbar, setPermissionSnackbar] = useState({ open: false, message: '' })

  // Listen for 403 permission denied events from the API client
  useEffect(() => {
    function handlePermissionDenied(event) {
      setPermissionSnackbar({
        open: true,
        message: event.detail?.message || 'You do not have permission to perform this action',
      })
    }
    window.addEventListener('permission-denied', handlePermissionDenied)
    return () => window.removeEventListener('permission-denied', handlePermissionDenied)
  }, [])

  const handleCloseSnackbar = useCallback(() => {
    setPermissionSnackbar((prev) => ({ ...prev, open: false }))
  }, [])

  // JL-164 — global keyboard shortcuts (power-user navigation)
  const focusGlobalSearch = useCallback(() => {
    const searchInput = document.querySelector('input.search')
    if (searchInput) searchInput.focus()
  }, [])

  // JL-220 — after client-side navigation, move focus to <main> so
  // keyboard/screen-reader users land on the new page content.
  useFocusMainOnRouteChange()

  useKeyboardShortcuts({
    enabled: isAuthenticated,
    onCreate: () => setShowCreate(true),
    onFocusSearch: focusGlobalSearch,
    onNavigate: navigate,
    onShowHelp: () => setShowShortcuts(true),
  })

  // JL-512: drop the 2 discarded fetches (fetchReports, fetchWorkflows) and
  // isolate per-slice failures with Promise.allSettled + a retryable loader.
  const loadBootstrap = useCallback(() => {
    if (!isAuthenticated) return
    setAppLoading(true)
    setAppError('')
    Promise.allSettled([
      fetchDashboard(),
      fetchIssues(),
      fetchRoadmap(),
      fetchSprints(),
      fetchProfile(),
      fetchMembers(),
      fetchActivity(),
      fetchProjects(),
      fetchCurrentUser(),
    ])
      .then((results) => {
        const [
          dashboardRes, issuesRes, roadmapRes, sprintsRes,
          profileRes, membersRes, activityRes, projectsRes, currentUserRes,
        ] = results
        const firstError = results.find((r) => r.status === 'rejected')
        loadAppData({
          dashboard: dashboardRes.status === 'fulfilled' ? dashboardRes.value : null,
          roadmap: roadmapRes.status === 'fulfilled' ? roadmapRes.value : null,
          activity: activityRes.status === 'fulfilled' ? activityRes.value : null,
        })
        if (issuesRes.status === 'fulfilled') loadIssues(issuesRes.value)
        if (sprintsRes.status === 'fulfilled') loadSprints(sprintsRes.value)
        if (profileRes.status === 'fulfilled') loadProfile(profileRes.value)
        if (membersRes.status === 'fulfilled') loadMembers(membersRes.value)
        if (currentUserRes.status === 'fulfilled') loadCurrentMember(currentUserRes.value)
        if (projectsRes.status === 'fulfilled') {
          setHasProjects(Array.isArray(projectsRes.value) && projectsRes.value.length > 0)
        }
        loadNotifications()
        if (firstError) {
          setAppError(firstError.reason?.message || 'Some workspace data failed to load.')
        }
      })
      .finally(() => setAppLoading(false))
  }, [isAuthenticated, loadAppData, loadIssues, loadSprints, loadProfile, loadMembers, loadCurrentMember, setAppLoading, setAppError, loadNotifications])

  useEffect(() => {
    loadBootstrap()
  }, [loadBootstrap])

  // JL-361: the invitation email links here. It has to resolve for a signed-out
  // invitee (they have no account yet), so it is checked ahead of the login
  // gate — and handled here rather than in the <Routes> below, which only ever
  // renders for an authenticated session.
  if (location.pathname === ACCEPT_INVITE_PATH) return <AcceptInvitePage />

  // JL-370: the password-reset email links here. Same deal as the invite link
  // above — the visitor has no session (they cannot sign in, that is the whole
  // point), so the route must be checked ahead of the login gate; the <Routes>
  // table below only ever renders for an authenticated session.
  if (location.pathname === RESET_PASSWORD_PATH) return <ResetPasswordPage />

  if (!isAuthenticated) return <LoginPage />

  return (
    <>
      {/*
        JL-153 — three layout levels, replacing chrome that used to be
        unconditional JSX above <Routes>. That shape meant EVERY route in the
        app rendered inside Jira's sidebar, top bar and issue tabs — including
        Confluence Lite, which is the bug this fixes.

          RootLayout        the shared top bar only
            JiraLayout      Jira sidebar + issue tabs, Jira routes only
            ConfluenceLayout  Confluence sidebar, /wiki/* only

        The two product layouts are SIBLINGS. Neither can be reached from
        inside the other, so "exactly one product sidebar is mounted" is a
        property of the route tree rather than a rule each component has to
        remember.
      */}
      <Suspense fallback={<LoadingState label="Loading page…" variant="skeleton" rows={6} />}>
      <Routes>
        <Route
          element={(
            <RootLayout
              collapsed={isSidebarCollapsed}
              onToggleSidebar={() => setIsSidebarCollapsed((c) => !c)}
              onCreate={() => setShowCreate(true)}
              hasProjects={hasProjects}
            />
          )}
        >
          {/* ── Confluence Lite ─────────────────────────────────────────
              Declared BEFORE the Jira layout so /wiki/* is claimed by its own
              product rather than falling through to Jira's catch-all. */}
          <Route path="/wiki" element={<ConfluenceLayout collapsed={isSidebarCollapsed} onToggleSidebar={() => setIsSidebarCollapsed((c) => !c)} />}>
            <Route index element={<Navigate to="/wiki/home" replace />} />
            <Route path="home" element={<WikiHomePage />} />
            <Route path="new" element={PAGE_EDITOR} />
            <Route path="pages/:pageId" element={<WikiPageViewer />} />
            <Route path="pages/:pageId/edit" element={PAGE_EDITOR} />
            <Route path="recent" element={<WikiListPage />} />
            <Route path="starred" element={<WikiListPage />} />
            <Route path="search" element={<WikiSearchPage />} />
            <Route path="apps" element={<WikiAppsPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>

          {/* JL-65/JL-80: Spaces are cross-project by design, so the
              directory is top-level rather than inside a project shell.
              JL-155: it is top-level *within Confluence Lite*, though — it
              sat under the Jira layout, which put Jira chrome around the
              page that creates Spaces and around every wiki link that
              points at it. Same layout element as /wiki, so moving between
              the two does not remount the shell or refetch the sidebar. */}
          <Route path="/spaces" element={<ConfluenceLayout collapsed={isSidebarCollapsed} onToggleSidebar={() => setIsSidebarCollapsed((c) => !c)} />}>
            <Route index element={<SpacesPage />} />
            {/* JL-162: one Space and the pages in it. Addressed by KEY
                (/spaces/ENG) because a key is what people say and type —
                the same reasoning as JL-148 for issue URLs. */}
            <Route path=":spaceKey" element={<SpaceViewPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>

          {/* ── JIRA Lite ───────────────────────────────────────────────
              `loading` and `error` are JIRA's app data (issues, sprints,
              projects), so the gate lives with the product that needs it.
              Confluence Lite fetches its own and must not wait on the
              tracker's. */}
          <Route
            element={(
              <JiraLayout
                collapsed={isSidebarCollapsed}
                onCreateProject={() => setShowCreateProject(true)}
                projectRefreshKey={projectRefreshKey}
                hasProjects={hasProjects}
                loading={loading}
                error={error}
                onRetry={loadBootstrap}
              />
            )}
          >
            <Route path="/" element={hasProjects ? <DashboardPage /> : <Navigate to="/projects" replace />} />
            <Route path="/dashboard" element={hasProjects ? <DashboardPage /> : <Navigate to="/projects" replace />} />
            <Route path="/backlog" element={hasProjects ? <BacklogPage /> : <Navigate to="/projects" replace />} />
            <Route path="/board" element={hasProjects ? <BoardPage /> : <Navigate to="/projects" replace />} />
            <Route path="/active-sprint" element={hasProjects ? <ActiveSprintPage /> : <Navigate to="/projects" replace />} />
            <Route path="/reports" element={hasProjects ? <ReportsPage /> : <Navigate to="/projects" replace />} />
            <Route path="/report-builder" element={hasProjects ? <ReportBuilderPage /> : <Navigate to="/projects" replace />} />
            <Route path="/roadmap" element={hasProjects ? <RoadmapPage /> : <Navigate to="/projects" replace />} />
            <Route path="/projects" element={<ProjectsPage onCreateProject={() => setShowCreateProject(true)} projectRefreshKey={projectRefreshKey} onProjectDeleted={() => setProjectRefreshKey((k) => k + 1)} />} />
            <Route path="/projects/:projectId" element={hasProjects ? <ProjectSummaryPage /> : <Navigate to="/projects" replace />} />
            <Route path="/projects/:projectId/settings" element={hasProjects ? <ProjectSettingsPage /> : <Navigate to="/projects" replace />} />
            <Route path="/projects/:projectId/board" element={hasProjects ? <BoardPage /> : <Navigate to="/projects" replace />} />
            <Route path="/projects/:projectId/backlog" element={hasProjects ? <BacklogPage /> : <Navigate to="/projects" replace />} />
            <Route path="/projects/:projectId/reports" element={hasProjects ? <ReportsPage /> : <Navigate to="/projects" replace />} />
            <Route path="/projects/:projectId/roadmap" element={hasProjects ? <RoadmapPage /> : <Navigate to="/projects" replace />} />
            <Route path="/projects/:projectId/active-sprint" element={hasProjects ? <ActiveSprintPage /> : <Navigate to="/projects" replace />} />
            <Route path="/projects/:projectId/list" element={hasProjects ? <IssueListPage /> : <Navigate to="/projects" replace />} />
            <Route path="/list" element={hasProjects ? <IssueListPage /> : <Navigate to="/projects" replace />} />
            {/* JL-254: /workflows historically served the issue-list UI (a mis-named
                route that collided with the real workflow editor). Redirect it to the
                properly-named /list view to avoid breaking any existing bookmarks. */}
            <Route path="/workflows" element={<Navigate to="/list" replace />} />
            <Route path="/workflow-editor" element={hasProjects ? <WorkflowEditorPage /> : <Navigate to="/projects" replace />} />
            <Route path="/filters" element={hasProjects ? <FiltersPage /> : <Navigate to="/projects" replace />} />
            <Route path="/portfolio" element={hasProjects ? <PortfolioPage /> : <Navigate to="/projects" replace />} />
            <Route path="/knowledge-base" element={<KnowledgeBasePage />} />
            <Route path="/advanced-roadmap" element={hasProjects ? <AdvancedRoadmapPage /> : <Navigate to="/projects" replace />} />
            {/* JL-425: the member directory lives at /members. It used to be
                /teams, which meant "user list" while /teams/:teamId meant "a
                team" — two unrelated things behind one name. That collision
                hid the whole team directory for a day (JL-436), so the page is
                named for what it is. Still Admin/Owner-only (JL-227). */}
            <Route
              path="/members"
              element={(
                <RequireRole permission="canManageMembers" fallback={<Navigate to="/" replace />}>
                  <TeamsPage />
                </RequireRole>
              )}
            />
            <Route
              path="/users"
              element={(
                <RequireRole permission="canManageUsers" fallback={<Navigate to="/" replace />}>
                  <UserManagementPage />
                </RequireRole>
              )}
            />
            {/* JL-419/JL-425: /teams is now the Atlassian-style team directory,
                consistent with /teams/:teamId below. Open to every workspace
                member — teams are not an admin feature. */}
            <Route path="/teams" element={<TeamDirectoryPage />} />
            <Route path="/teams/:teamId" element={<TeamProfilePage />} />
            {/* JL-425: keep old links working rather than 404ing them. */}
            <Route path="/teams-directory" element={<Navigate to="/teams" replace />} />
            <Route path="/profile" element={<ProfilePage />} />
            {/* JL-148: /browse/JL-63 is the canonical issue URL, matching
                Atlassian. It is what every link in the app now builds. */}
            <Route path="/browse/:issueId" element={hasProjects ? <IssueDetailPage /> : <Navigate to="/projects" replace />} />
            {/* The legacy path, kept registered so links already shared —
                /issues/402 and /issues/JL-63 alike — still resolve. Same
                component, same param; the page accepts either form. */}
            <Route path="/issues/:issueId" element={hasProjects ? <IssueDetailPage /> : <Navigate to="/projects" replace />} />
            <Route path="/activity" element={hasProjects ? <ActivityFeedPage /> : <Navigate to="/projects" replace />} />
            <Route path="/shared-dashboards" element={hasProjects ? <SharedDashboardsPage /> : <Navigate to="/projects" replace />} />
            <Route path="/cross-project-boards" element={hasProjects ? <CrossProjectBoardPage /> : <Navigate to="/projects" replace />} />
            <Route path="/webhooks" element={hasProjects ? <WebhooksPage /> : <Navigate to="/projects" replace />} />
            <Route path="/marketplace" element={<MarketplacePage />} />
            <Route path="/inbound-email" element={hasProjects ? <InboundEmailPage /> : <Navigate to="/projects" replace />} />
            <Route path="/audit-log" element={<AuditLogPage />} />
            <Route path="/bi-export" element={<BiExportPage />} />
            <Route path="/projects/:projectId/wiki" element={hasProjects ? <WikiPage /> : <Navigate to="/projects" replace />} />
            <Route path="/automation" element={hasProjects ? <AutomationPage /> : <Navigate to="/projects" replace />} />
            <Route path="/projects/:projectId/automation" element={hasProjects ? <AutomationPage /> : <Navigate to="/projects" replace />} />
            <Route path="/releases" element={hasProjects ? <ReleasesPage /> : <Navigate to="/projects" replace />} />
            <Route path="/projects/:projectId/releases" element={hasProjects ? <ReleasesPage /> : <Navigate to="/projects" replace />} />
            <Route path="/queues" element={hasProjects ? <QueuesPage /> : <Navigate to="/projects" replace />} />
            <Route path="/projects/:projectId/queues" element={hasProjects ? <QueuesPage /> : <Navigate to="/projects" replace />} />
            <Route path="/incidents" element={<IncidentsPage />} />
            <Route path="/goals" element={hasProjects ? <GoalsPage /> : <Navigate to="/projects" replace />} />
            <Route path="/plugins" element={<PluginsPage />} />
            <Route path="/projects/:projectId/goals" element={hasProjects ? <GoalsPage /> : <Navigate to="/projects" replace />} />
            <Route path="/assets" element={<AssetsPage />} />
            <Route path="/portal" element={<PortalPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Route>
      </Routes>
      </Suspense>
      <MobileBottomNav onCreate={() => setShowCreate(true)} hasProjects={hasProjects} />
      {showCreate && <CreateIssueModal onClose={() => setShowCreate(false)} />}
      <KeyboardShortcutsDialog open={showShortcuts} onClose={() => setShowShortcuts(false)} />
      {showCreateProject && <CreateProjectModal onClose={() => setShowCreateProject(false)} onProjectCreated={() => { setProjectRefreshKey((k) => k + 1); setHasProjects(true) }} />}
      <Snackbar
        open={permissionSnackbar.open}
        autoHideDuration={5000}
        onClose={handleCloseSnackbar}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert onClose={handleCloseSnackbar} severity="warning" variant="filled" sx={{ width: '100%' }}>
          {permissionSnackbar.message}
        </Alert>
      </Snackbar>
    </>
  )
}

function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <ThemeProvider>
          <IssueProvider>
            <SprintProvider>
              <AppDataProvider>
                <MemberProvider>
                  <NotificationProvider>
                    <AppContent />
                  </NotificationProvider>
                </MemberProvider>
              </AppDataProvider>
            </SprintProvider>
          </IssueProvider>
        </ThemeProvider>
      </AuthProvider>
    </ErrorBoundary>
  )
}

export default App
