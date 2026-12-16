import { useEffect, useState, useCallback } from 'react'
import { NavLink, useNavigate, useLocation, matchPath } from 'react-router-dom'
import { SidebarNavIcon } from '../icons/SidebarNavIcon'
import { fetchProjects } from '../../api/projectApi'
import { PROJECT_CHANGED_EVENT } from '../../utils/projectLogo'
import { usePermissions } from '../../hooks/usePermissions'
import { usePluginContributions } from '../../hooks/usePluginContributions'
import { RESTRICTED_NAV_LABELS } from '../../utils/restrictedNav'
import './Sidebar.css'
import { ProjectAvatar } from '../common/ProjectAvatar'

// JL-277: launch sidebar shows only these sections; flip LAUNCH_SIDEBAR to false to restore the full nav.
// JL-282: Projects kept so the launch sidebar retains an entry point to boards/backlogs.
const LAUNCH_SIDEBAR = true
// JL-436: keep this in step with the nav items below — SidebarNavCoverage.JL436
// fails if an item is neither listed here nor declared deliberately hidden.
// JL-425 renamed 'Team directory' to 'Teams' and the old 'Teams' to 'Members'.
const LAUNCH_NAV = ['Projects', 'Teams', 'Members', 'Users', 'Filters', 'Activity', 'Workflows', 'Audit Log', 'Dashboards', 'Portfolio', 'Report Builder']
const launchFilter = (item) => !LAUNCH_SIDEBAR || LAUNCH_NAV.includes(item.label)

export function Sidebar({ collapsed, onCreateProject, projectRefreshKey, hasProjects }) {
  const { canCreateProject, canManageUsers, canManageMembers, hasRestrictedNav } = usePermissions()
  // JL-196: a Member/Viewer who is not a project admin sees only Dashboard and
  // Projects; the route guard in JiraLayout blocks the rest by URL too.
  const navFilter = (item) => !hasRestrictedNav || RESTRICTED_NAV_LABELS.includes(item.label)
  // JL-145: declarative plugin nav-item contributions, rendered as safe links.
  const { contributions: pluginNavItems } = usePluginContributions('nav-item')
  const navigate = useNavigate()
  const location = useLocation()
  const [isSpacesMenuOpen, setIsSpacesMenuOpen] = useState(false)
  const [projectsExpanded, setProjectsExpanded] = useState(false)
  const [projects, setProjects] = useState([])

  // Detect current project context from URL
  const projectMatch = matchPath('/projects/:projectId/*', location.pathname)
  const activeProjectId = projectMatch?.params?.projectId

  // Auto-expand when navigating to a project route.
  // JL-407: done during render rather than in an effect, so the tree is already
  // open in the commit that navigates instead of opening one render later.
  // `seenProjectId` tracks the raw value including undefined, which keeps parity
  // with the effect this replaced on all four transitions: mount inside a
  // project expands; A→B expands; leaving a project route does nothing (so a
  // manual collapse survives); and re-entering a project you had collapsed
  // expands again, because leaving reset the tracked value to undefined.
  const [seenProjectId, setSeenProjectId] = useState(undefined)
  if (activeProjectId !== seenProjectId) {
    setSeenProjectId(activeProjectId)
    if (activeProjectId) setProjectsExpanded(true)
  }

  // Fetch projects when expanded
  const loadProjects = useCallback(() => {
    fetchProjects()
      .then((data) => setProjects(Array.isArray(data) ? data : []))
      .catch(() => {})
  }, [])

  useEffect(() => {
    if (projectsExpanded && projects.length === 0) loadProjects()
  }, [projectsExpanded, loadProjects, projects.length])

  // Re-fetch projects when a new project is created.
  // JL-407: this one stays an effect. Its substance is the `loadProjects()`
  // fetch, which cannot move into render, and the expand is part of the same
  // "a project was just created" response. Splitting the expand out into the
  // render-adjust above would scatter one behaviour across two mechanisms
  // keyed on two different triggers. The real fix is for the parent to call
  // back instead of bumping a counter, which is a change to App.jsx and the
  // create-project flow, not to this line.
  useEffect(() => {
    if (projectRefreshKey > 0) {
      loadProjects()
      // eslint-disable-next-line react-hooks/set-state-in-effect -- see above
      setProjectsExpanded(true)
    }
  }, [projectRefreshKey, loadProjects])

  // A project's details (its logo) changed elsewhere — re-fetch so the list
  // shows it without a page reload. Only when the list has been loaded at all.
  useEffect(() => {
    const onChanged = () => { if (projects.length > 0) loadProjects() }
    window.addEventListener(PROJECT_CHANGED_EVENT, onChanged)
    return () => window.removeEventListener(PROJECT_CHANGED_EVENT, onChanged)
  }, [projects.length, loadProjects])

  const [spacesHidden, setSpacesHidden] = useState(() => {
    try {
      return window.localStorage.getItem('jira_spaces_hidden') === '1'
    } catch {
      return false
    }
  })
  useEffect(() => {
    try {
      window.localStorage.setItem('jira_spaces_hidden', spacesHidden ? '1' : '0')
    } catch {
      // Ignore storage errors.
    }
  }, [spacesHidden])

  const primaryItems = [
    { label: 'Recent', path: '/backlog', icon: 'recent' },
    { label: 'Projects', path: '/projects', icon: 'spaces', hasInlineActions: true },
  ].filter(launchFilter).filter(navFilter)

  const productItems = [
    // JL-419/JL-425: the Atlassian-style team directory. Open to every
    // workspace member — teams are not an admin feature. JL-425 gave this the
    // plain 'Teams' name and moved the member directory to 'Members', so the
    // label and the route finally describe the same thing.
    { label: 'Teams', path: '/teams', icon: 'teams' },
    /* JL-80 put a 'Knowledge' entry here, pointing at /spaces. It is gone:
       Spaces belong to Confluence Lite, and since JL-153 that product has its
       own sidebar carrying them. Listing them in the JIRA nav as well put one
       product's navigation inside the other, which is the boundary JL-153
       exists to draw.

       The /spaces ROUTE is untouched and still reachable — from the wiki
       sidebar's Spaces section and from the home page's create actions. */
    // JL-425: the workspace member directory, renamed from 'Teams' because
    // that is not what it is. Admin/Owner-only (JL-227).
    ...(canManageMembers ? [{ label: 'Members', path: '/members', icon: 'teams' }] : []),
    // User Management is Admin/Owner-only (JL-195)
    ...(canManageUsers ? [{ label: 'Users', path: '/users', icon: 'teams' }] : []),
    { label: 'Workflows', path: '/workflow-editor', icon: 'workflow' },
    { label: 'Activity', path: '/activity', icon: 'activity' },
    { label: 'Webhooks', path: '/webhooks', icon: 'workflow' },
    { label: 'Inbound Email', path: '/inbound-email', icon: 'workflow' },
    { label: 'Audit Log', path: '/audit-log', icon: 'audit' },
    { label: 'Automation', path: '/automation', icon: 'workflow' },
    { label: 'Marketplace', path: '/marketplace', icon: 'dashboards' },
    { label: 'Releases', path: '/releases', icon: 'recent' },
    { label: 'Goals', path: '/goals', icon: 'dashboards' },
    { label: 'Assets', path: '/assets', icon: 'spaces' },
    { label: 'Knowledge Base', path: '/knowledge-base', icon: 'dashboards' },
    { label: 'Help Center', path: '/portal', icon: 'dashboards' },
    { label: 'Queues', path: '/queues', icon: 'filters' },
    { label: 'Incidents', path: '/incidents', icon: 'workflow' },
    { label: 'Apps', path: '/plugins', icon: 'dashboards' },
    { label: 'BI Export', path: '/bi-export', icon: 'dashboards' },
  ].filter(launchFilter).filter(navFilter)

  const utilityItems = [
    { label: 'Filters', path: '/filters', icon: 'filters' },
    { label: 'Dashboards', path: '/dashboard', icon: 'dashboards' },
    { label: 'Portfolio', path: '/portfolio', icon: 'dashboards' },
    { label: 'Report Builder', path: '/report-builder', icon: 'dashboards' },
    { label: 'Advanced Roadmap', path: '/advanced-roadmap', icon: 'roadmap' },
    { label: 'Shared Dashboards', path: '/shared-dashboards', icon: 'dashboards' },
    { label: 'Cross-Project Boards', path: '/cross-project-boards', icon: 'dashboards' },
  ].filter(launchFilter).filter(navFilter)

  return (
    <aside className="sidebar" role="navigation" aria-label="Sidebar">
      {/* JL-153: the brand and the sidebar-collapse control used to live here,
          in a `.sidebar-top` header. Both moved to the shared top bar: the
          brand because the bar now names the ACTIVE PRODUCT ("ECM JIRA LITE" /
          "Confluence Lite"), and the collapse control because there must be
          exactly one of it, acting on whichever product sidebar is mounted.
          Confluence Lite had grown a second one, which is the duplicate this
          removes. */}

      {primaryItems.length > 0 && (
      <div className="sidebar-nav-group" role="group" aria-label="Main navigation">
        {primaryItems.filter((item) => !(spacesHidden && item.label === 'Projects')).map((item) => {
          if (item.label === 'Projects') {
            return (
              <div key={item.path} className="sidebar-projects-section">
                <div className={`nav${location.pathname.startsWith('/projects') ? ' active' : ''}`}>
                  <button
                    type="button"
                    className="sidebar-caret-btn"
                    onClick={(e) => { e.stopPropagation(); setProjectsExpanded((c) => !c); loadProjects() }}
                    aria-label={projectsExpanded ? 'Collapse projects' : 'Expand projects'}
                    aria-expanded={projectsExpanded}
                    aria-controls="sidebar-project-list"
                  >
                    <span className={`sidebar-caret${projectsExpanded ? ' sidebar-caret--open' : ''}`} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="sidebar-projects-toggle"
                    onClick={() => { navigate('/projects'); setProjectsExpanded(true); loadProjects() }}
                    title={collapsed ? item.label : undefined}
                  >
                    <span className="nav-icon" aria-hidden="true">
                      <SidebarNavIcon name={item.icon} />
                    </span>
                    {!collapsed && <span className="nav-label">{item.label}</span>}
                  </button>
                  {!collapsed && (
                    <span className="nav-trailing nav-trailing-actions" onClick={(event) => event.preventDefault()}>
                      {canCreateProject && (
                        <button
                          className="inline-action-btn"
                          type="button"
                          aria-label="Create project"
                          onClick={(event) => {
                            event.preventDefault()
                            event.stopPropagation()
                            if (onCreateProject) onCreateProject()
                          }}
                        >
                          +
                        </button>
                      )}
                      <span
                        className="spaces-menu-wrap"
                        onBlur={(event) => {
                          if (!event.currentTarget.contains(event.relatedTarget)) {
                            setIsSpacesMenuOpen(false)
                          }
                        }}
                      >
                        <button
                          className="inline-action-btn"
                          type="button"
                          aria-label="Projects actions"
                          onClick={(event) => {
                            event.preventDefault()
                            event.stopPropagation()
                            setIsSpacesMenuOpen((current) => !current)
                          }}
                        >
                          ...
                        </button>
                        {isSpacesMenuOpen && (
                          <div className="spaces-menu" role="menu">
                            <button
                              className="spaces-menu-item"
                              type="button"
                              onClick={(event) => {
                                event.preventDefault()
                                event.stopPropagation()
                                setIsSpacesMenuOpen(false)
                                navigate('/projects')
                              }}
                            >
                              Manage projects
                            </button>
                            <button
                              className="spaces-menu-item"
                              type="button"
                              onClick={(event) => {
                                event.preventDefault()
                                event.stopPropagation()
                                setSpacesHidden(true)
                                setIsSpacesMenuOpen(false)
                              }}
                            >
                              Hide from sidebar
                            </button>
                          </div>
                        )}
                      </span>
                    </span>
                  )}
                </div>
                {/* Collapsible project list */}
                {projectsExpanded && !collapsed && (
                  <div className="sidebar-project-list" id="sidebar-project-list">
                    {[...projects].sort((a, b) => b.id - a.id).slice(0, 4).map((project) => (
                      <NavLink
                        key={project.id}
                        className={`sidebar-project-item${String(project.id) === activeProjectId ? ' sidebar-project-item--active' : ''}`}
                        to={`/projects/${project.id}/board`}
                      >
                        <ProjectAvatar project={project} className="sidebar-project-avatar" />
                        <span className="sidebar-project-name">{project.name}</span>
                        <span className="sidebar-project-key">{project.key}</span>
                      </NavLink>
                    ))}
                    {projects.length > 4 && (
                      <NavLink className="sidebar-project-list-more" to="/projects">
                        More projects...
                      </NavLink>
                    )}
                  </div>
                )}
              </div>
            )
          }
          const isDisabled = !hasProjects && item.label !== 'Projects'
          return isDisabled ? (
            <span key={item.path} className="nav nav-disabled" role="link" aria-disabled="true" title={collapsed ? item.label : 'No project access'}>
              <span className="nav-icon" aria-hidden="true">
                <SidebarNavIcon name={item.icon} />
              </span>
              {!collapsed && <span className="nav-label">{item.label}</span>}
            </span>
          ) : (
            <NavLink
              key={item.path}
              className={({ isActive }) => (isActive ? 'nav active' : 'nav')}
              to={item.path}
              title={collapsed ? item.label : undefined}
            >
              <span className="nav-icon" aria-hidden="true">
                <SidebarNavIcon name={item.icon} />
              </span>
              {!collapsed && <span className="nav-label">{item.label}</span>}
            </NavLink>
          )
        })}
      </div>
      )}

      {primaryItems.length > 0 && !collapsed && spacesHidden && (
        <button className="btn btn-ghost restore-spaces-btn" type="button" onClick={() => setSpacesHidden(false)}>
          Show Projects
        </button>
      )}

      {primaryItems.length > 0 && <div className="sidebar-divider" />}

      {productItems.length > 0 && (
      <div className="sidebar-nav-group" role="group" aria-label="Workspace tools">
        {productItems.map((item) => {
          const isAllowed = hasProjects || item.label === 'Teams' || item.label === 'Members' || item.label === 'Users'
          return isAllowed ? (
            <NavLink
              key={`${item.label}-${item.path}`}
              className={({ isActive }) => (isActive ? 'nav active' : 'nav')}
              to={item.path}
              title={collapsed ? item.label : undefined}
            >
              <span className="nav-icon" aria-hidden="true">
                <SidebarNavIcon name={item.icon} />
              </span>
              {!collapsed && <span className="nav-label">{item.label}</span>}
            </NavLink>
          ) : (
            <span key={`${item.label}-${item.path}`} className="nav nav-disabled" role="link" aria-disabled="true" title="No project access">
              <span className="nav-icon" aria-hidden="true">
                <SidebarNavIcon name={item.icon} />
              </span>
              {!collapsed && <span className="nav-label">{item.label}</span>}
            </span>
          )
        })}
      </div>
      )}

      <div className="sidebar-box">
        <div className="sidebar-nav-group" role="group" aria-label="Views and dashboards">
          {utilityItems.map((item) => hasProjects ? (
            <NavLink
              key={`${item.label}-${item.path}`}
              className={({ isActive }) => (isActive ? 'nav active' : 'nav')}
              to={item.path}
              title={collapsed ? item.label : undefined}
            >
              <span className="nav-icon" aria-hidden="true">
                <SidebarNavIcon name={item.icon} />
              </span>
              {!collapsed && <span className="nav-label">{item.label}</span>}
            </NavLink>
          ) : (
            <span key={`${item.label}-${item.path}`} className="nav nav-disabled" role="link" aria-disabled="true" title="No project access">
              <span className="nav-icon" aria-hidden="true">
                <SidebarNavIcon name={item.icon} />
              </span>
              {!collapsed && <span className="nav-label">{item.label}</span>}
            </span>
          ))}
        </div>
      </div>

      {/* JL-145: plugin-contributed nav items (declarative, safe links only) — hidden while LAUNCH_SIDEBAR is on (JL-277) */}
      {!LAUNCH_SIDEBAR && !hasRestrictedNav && pluginNavItems.length > 0 && (
        <>
          <div className="sidebar-divider" />
          <div className="sidebar-nav-group" role="group" aria-label="App navigation">
            {pluginNavItems.map((item) => {
              const isExternal = typeof item.url === 'string' && /^https?:\/\//i.test(item.url)
              const href = item.url || item.target || '#'
              const content = (
                <>
                  <span className="nav-icon" aria-hidden="true">{item.icon || '🧩'}</span>
                  {!collapsed && <span className="nav-label">{item.label}</span>}
                </>
              )
              return isExternal ? (
                <a
                  key={item.manifestId ? `${item.manifestId}-${item.id}` : item.id}
                  className="nav"
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={collapsed ? item.label : undefined}
                >
                  {content}
                </a>
              ) : (
                <NavLink
                  key={item.manifestId ? `${item.manifestId}-${item.id}` : item.id}
                  className={({ isActive }) => (isActive ? 'nav active' : 'nav')}
                  to={href}
                  title={collapsed ? item.label : undefined}
                >
                  {content}
                </NavLink>
              )
            })}
          </div>
        </>
      )}

    </aside>
  )
}
