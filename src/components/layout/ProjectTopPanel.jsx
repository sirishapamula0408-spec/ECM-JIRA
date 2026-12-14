import { useContext, useEffect, useState } from 'react'
import { Link, useLocation, matchPath } from 'react-router-dom'
import { fetchProjectById } from '../../api/projectApi'
import { useSprints } from '../../context/SprintContext'
import { IssueContext } from '../../context/IssueContext'
import { issueMatchesRef } from '../../utils/issueRef'
import { TopNavIcon } from '../icons/TopNavIcon'
import './ProjectTopPanel.css'
import { sprintsForProject } from '../../utils/sprints'
import { projectViewLabel } from '../../utils/projectBreadcrumb'

// Routes with no project context — the project navigation strip is hidden on these.
// Base entries first, then page routes in alphabetical order.
const HIDDEN_ROUTES = [
  '/',
  '/dashboard',
  '/profile',
  '/issues',
  '/activity',
  '/audit-log',
  '/filters',
  '/members',
  '/portfolio',
  '/report-builder',
  '/teams',
  '/users',
  // JL-491: the workflow editor is workspace-wide (it edits any project's
  // lifecycle), so a project tab strip there only offered unrelated links.
  '/workflow-editor',
]

// JL-192: hidden on exactly these paths, but NOT on their sub-paths. The
// Projects list is the parent of every project route, so listing it above
// (which also hides everything under a route) would strip the tabs from every
// /projects/:projectId page too.
const HIDDEN_EXACT_ROUTES = ['/projects']

export function ProjectTopPanel({ hasProjects }) {
  const location = useLocation()
  // JL-407: the fetched name is stored *with the id it belongs to*, and the
  // displayed name is derived by matching that id against the current URL. This
  // replaced a bare `projectName` string plus a synchronous `setProjectName('')`
  // at the top of the effect. Two things improve: the effect no longer sets
  // state during the render pass that scheduled it, and — the real bug — moving
  // from project A to project B used to leave A's name in the header until B's
  // request came back, because the clear only ran when projectId went falsy. A
  // name that does not belong to the project in the URL is now simply not shown.
  //
  // JL-191: `failed` records a request that came back with no name, so the
  // crumb can fall back instead of waiting forever.
  const [fetched, setFetched] = useState({ id: null, name: '', failed: false })

  /*
   * JL-460: the Active sprints tab is only offered when there is a started
   * sprint to look at. Without one the tab led to ActiveSprintPage's "No active
   * sprints" empty state — a tab promising content its destination cannot give.
   *
   * The invariant is "the tab appears exactly when the page has something to
   * show", so the predicate matches ActiveSprintPage's. JL-165 scoped BOTH to
   * the project in the URL (sprintsForProject): sprints used to be global, the
   * page showed started sprints from any project, and this tab followed suit
   * deliberately rather than disagreeing with the page.
   *
   * Reading from context rather than fetching means the tab reappears the
   * moment a sprint is started, with no reload.
   */
  const { sprints } = useSprints()

  // Detect project context from URL
  const projectMatch = matchPath('/projects/:projectId/*', location.pathname)
  const projectId = projectMatch?.params?.projectId
  // An issue page (/browse/KEY, /issues/:id) has no project in its URL, but
  // the issue belongs to one. Without this the tabs there pointed at the
  // unscoped /list, /backlog and /reports, which a restricted Member or Viewer
  // may not open (JL-196), so clicking List from an issue landed on the
  // Dashboard. The tabs follow the issue's project; the breadcrumb does not,
  // because the issue page draws its own.
  const issues = useContext(IssueContext)?.issues || []
  const issueMatch = matchPath('/browse/:issueRef', location.pathname) || matchPath('/issues/:issueRef', location.pathname)
  const issueRef = issueMatch?.params?.issueRef
  const issueProjectId = issueRef ? issues.find((issue) => issueMatchesRef(issue, issueRef))?.projectId : null
  const tabProjectId = projectId || (issueProjectId != null ? String(issueProjectId) : undefined)
  // JL-165: "Active sprints" is offered when THIS project has one running,
  // not when any project in the system does.
  const hasActiveSprint = sprintsForProject(sprints, tabProjectId).some((s) => s?.isStarted)

  // Fetch project name when project context is detected
  useEffect(() => {
    if (!projectId) return
    let active = true
    fetchProjectById(projectId)
      .then((data) => { if (active) setFetched({ id: projectId, name: data?.name || '', failed: !data?.name }) })
      .catch(() => { if (active) setFetched({ id: projectId, name: '', failed: true }) })
    return () => { active = false }
  }, [projectId])

  // JL-191: the breadcrumb no longer waits for the name. It used to render only
  // once the name had arrived, so it popped in late and, if the request failed,
  // never appeared at all.
  const fetchedThis = Boolean(projectId) && fetched.id === projectId
  const projectName = fetchedThis ? fetched.name : ''
  const projectLoading = Boolean(projectId) && !fetchedThis
  const projectCrumb = projectName || (projectLoading ? '…' : `Project ${projectId}`)
  const currentViewLabel = projectViewLabel(location.pathname, projectId)

  // Build nav items — prefix with project path when a project is active
  const prefix = tabProjectId ? `/projects/${tabProjectId}` : ''

  // JL-456: Timeline and Wiki were removed from this strip to shorten it.
  //
  // Their ROUTES are untouched — /projects/:id/roadmap and /projects/:id/wiki
  // still render, and VIEW_LABELS (utils/projectBreadcrumb.js) still names them in the breadcrumb, so
  // a bookmark keeps working. Only the tabs are gone.
  //
  // Both keep a way in from the project pages: Roadmap already had quick-action
  // buttons on ProjectDetailPage and ProjectSummaryPage, and JL-456 added a Wiki
  // one beside them. That mattered — this tab was the ONLY link to the wiki in
  // the whole app, so deleting it outright would have stranded JL-48 (pages,
  // versions, search, issue links, and server/routes/wiki.js) behind a URL
  // nobody could reach by clicking.
  const items = [
    { id: 'summary', label: 'Summary', path: tabProjectId ? `/projects/${tabProjectId}` : '/dashboard', icon: 'summary' },
    { id: 'backlog', label: 'Backlog', path: `${prefix}/backlog`, icon: 'backlog' },
    // JL-491: the board had no tab, so the only way onto it was the sidebar.
    // Jira's order: Summary, Backlog, Board. `${prefix}/board` is also the
    // unscoped /board, which JL-405 keeps showing this strip.
    { id: 'board', label: 'Board', path: `${prefix}/board`, icon: 'board' },
    // JL-460: only when a sprint is actually started. Sprints are started from
    // the Backlog, so hiding this costs no route to creating one.
    ...(hasActiveSprint
      ? [{ id: 'active-sprints', label: 'Active sprints', path: `${prefix}/active-sprint`, icon: 'active-sprints' }]
      : []),
    { id: 'reports', label: 'Reports', path: `${prefix}/reports`, icon: 'reports' },
    { id: 'list', label: 'List', path: tabProjectId ? `${prefix}/list` : '/list', icon: 'list' },
    // JL-222: project-scoped tabs (only shown when inside a project)
    // JL-488: Releases had no link anywhere (the launch sidebar hides it), so
    // nobody, Release Monitors included, could find the page or its release check.
    ...(tabProjectId
      ? [{ id: 'releases', label: 'Releases', path: `${prefix}/releases`, icon: 'releases' },
        { id: 'settings', label: 'Settings', path: `${prefix}/settings`, icon: 'settings' }]
      : []),
  ]

  const isPathActive = (path, id) => {
    if (!tabProjectId) {
      if (id === 'summary') return location.pathname === '/dashboard'
      return location.pathname === path || location.pathname.startsWith(path + '/')
    }
    // Project-scoped: Summary is only active on exact project path
    if (id === 'summary') {
      return location.pathname === `/projects/${tabProjectId}`
    }
    return location.pathname === path || location.pathname.startsWith(path + '/')
  }

  // Hide the navigation ribbon on pages with no project context
  // A trailing slash ("/projects/") is the same page.
  const normalizedPath = location.pathname.length > 1 ? location.pathname.replace(/\/+$/, '') : location.pathname
  const isHiddenRoute = HIDDEN_EXACT_ROUTES.includes(normalizedPath) || HIDDEN_ROUTES.some(
    (route) => location.pathname === route || (route !== '/' && location.pathname.startsWith(`${route}/`)),
  )
  if (isHiddenRoute || !hasProjects) return null

  return (
    <div className="project-top-panel-wrapper">
      {/* Breadcrumbs — shown when inside a project. JL-191: real links (so
          middle-click / open-in-new-tab work), and the last crumb is the
          current page. */}
      {projectId && (
        <nav className="project-breadcrumbs" aria-label="Breadcrumb">
          <Link className="project-breadcrumb-link" to="/projects">Projects</Link>
          <span className="project-breadcrumb-sep" aria-hidden="true">/</span>
          <Link
            className={`project-breadcrumb-link${projectLoading ? ' is-loading' : ''}`}
            to={`/projects/${projectId}`}
            aria-busy={projectLoading || undefined}
            aria-label={projectLoading ? 'Loading project' : undefined}
          >
            {projectCrumb}
          </Link>
          {currentViewLabel && (
            <>
              <span className="project-breadcrumb-sep" aria-hidden="true">/</span>
              <span className="project-breadcrumb-current" aria-current="page">{currentViewLabel}</span>
            </>
          )}
        </nav>
      )}

      {/* Navigation tabs */}
      <nav className="backlog-top-panel app-project-top-panel" aria-label="Project Views">
        {items.map((item) => {
          // JL-491: a plain Link with aria-current from isPathActive — the
          // same rule that draws the underline. NavLink decided aria-current
          // by prefix match, so Summary (/projects/6) also claimed to be the
          // current page on /projects/6/board.
          const active = isPathActive(item.path, item.id)
          return (
            <Link
              key={item.id}
              className={`backlog-top-item${active ? ' active' : ''}`}
              to={item.path}
              aria-current={active ? 'page' : undefined}
            >
              <span className="backlog-top-icon" aria-hidden="true"><TopNavIcon name={item.icon} /></span>
              {item.label}
            </Link>
          )
        })}
      </nav>
    </div>
  )
}
