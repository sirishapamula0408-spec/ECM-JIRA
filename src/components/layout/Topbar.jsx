import { useState, useEffect, useCallback, useRef } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { useTheme } from '../../context/ThemeContext'
import { useMembers } from '../../context/MemberContext'
import { useNotifications } from '../../context/NotificationContext'
import { usePermissions } from '../../hooks/usePermissions'
import { useRecentIssues } from '../../hooks/useRecentIssues'
import Chip from '@mui/material/Chip'
import CircularProgress from '@mui/material/CircularProgress'
import { searchIssues } from '../../api/issueApi'
import { searchWikiHomePages } from '../../api/wikiSearchApi'
import { useProduct } from '../../context/ProductContext'
// The .svg, matching what the sidebar header used to show — sedin-logo.png
// is a 92-byte placeholder, not the real mark.
import sedinLogo from '../../assets/sedin-logo.svg'
import { fetchWorkspaces, getActiveWorkspaceId, setActiveWorkspaceId, DEFAULT_WORKSPACE_SLUG } from '../../api/workspaceApi'
import './Topbar.css'
import { HeaderPanelIcon } from '../icons/HeaderPanelIcon'
import { AppSwitcher } from '../appswitcher/AppSwitcher'
import { NotificationDropdown } from '../notifications/NotificationDropdown'
import { KeyboardShortcutsDialog } from '../shortcuts/KeyboardShortcutsDialog'
import { displayNameFromEmail } from '../../utils/helpers'
import { avatarStyle } from '../../utils/avatarColour'
import { issueHref } from '../../utils/issueRef'

export function Topbar({ onCreate, hasProjects, collapsed, onToggleSidebar }) {
  /*
   * JL-153: the bar is shared chrome, and the ACTIVE PRODUCT fills the slots
   * that differ — brand, name, search target, Create. Supplied by RootLayout
   * from the one registry in appSwitcherApps.js, never worked out here by
   * testing location.pathname, which is what let the Jira issue tabs and the
   * JQL placeholder leak onto /wiki in the first place.
   */
  const product = useProduct()
  const isPageSearch = product?.searchKind === 'pages'
  const { authUser: currentUser, handleLogout } = useAuth()
  const { theme, onThemeChange } = useTheme()
  const { profile, currentMember } = useMembers()
  // JL-295: gate the global Create button on canCreateIssueAnywhere (workspace
  // rank OR any project role >= Member) — canCreateIssue without a projectId
  // only reflects workspace rank and hides Create from project Members/Leads
  // who are workspace Viewers.
  const { canCreateIssueAnywhere, workspaceRole } = usePermissions()
  const { unreadCount } = useNotifications()
  const navigate = useNavigate()
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false)
  const [isThemeMenuOpen, setIsThemeMenuOpen] = useState(false)
  const [isNotifOpen, setIsNotifOpen] = useState(false)
  const [isHelpOpen, setIsHelpOpen] = useState(false)
  const handleCloseNotif = useCallback(() => setIsNotifOpen(false), [])
  // JL-298: sun icon toggles between light/dark themes.
  const toggleTheme = useCallback(() => {
    onThemeChange(theme === 'dark' ? 'light' : 'dark')
  }, [onThemeChange, theme])
  const email = String(currentUser?.email || '').trim()
  const fullName = String(displayNameFromEmail(email) || profile?.full_name || 'User')
  const avatarText = (fullName || 'U').trim().charAt(0).toUpperCase() || 'U'
  // JL-386: the signed-in user's own avatar colour, derived from their identity
  // like everyone else's so they recognise themselves across pages.
  const ownAvatarStyle = avatarStyle(currentUser)

  // JL-75 — global quick-search
  const [searchTerm, setSearchTerm] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [searchOpen, setSearchOpen] = useState(false)
  const [searching, setSearching] = useState(false)
  const searchWrapRef = useRef(null)
  const searchInputRef = useRef(null)

  // JL-503: Ctrl+K / Cmd+K focuses global search & opens the quick-jump palette
  useEffect(() => {
    function handleCommandShortcut(e) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        searchInputRef.current?.focus()
        setSearchOpen(true)
      }
    }
    window.addEventListener('keydown', handleCommandShortcut)
    return () => window.removeEventListener('keydown', handleCommandShortcut)
  }, [])

  // JL-163 — recently viewed issues, shown when the search box is focused and empty
  const { recentIssues } = useRecentIssues()

  useEffect(() => {
    const term = searchTerm.trim()
    if (!term) {
      setSearchResults([])
      setSearching(false)
      return undefined
    }
    setSearching(true)
    let cancelled = false
    // JQL-lite queries contain an operator; otherwise treat as free text.
    const isJql = /[a-zA-Z_]+\s*(!=|=|~)/.test(term)
    const timer = setTimeout(async () => {
      try {
        /*
         * Searching from the wiki must NOT run a JQL query — that is the whole
         * point of the product split. Different endpoint, different result
         * shape, and the wiki one is permission-filtered server-side.
         */
        const results = isPageSearch
          ? (await searchWikiHomePages(term, { limit: 8 }))?.items
          : await searchIssues(isJql ? { jql: term } : { q: term })
        if (!cancelled) {
          setSearchResults(Array.isArray(results) ? results.slice(0, 8) : [])
          setSearchOpen(true)
        }
      } catch {
        if (!cancelled) setSearchResults([])
      } finally {
        if (!cancelled) setSearching(false)
      }
    }, 300)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [searchTerm, isPageSearch])

  const handleSelectResult = useCallback(
    (row) => {
      setSearchOpen(false)
      setSearchTerm('')
      navigate(isPageSearch ? `/wiki/pages/${row.id}` : issueHref(row))
    },
    [navigate, isPageSearch],
  )

  // JL-73 — workspace indicator / switcher
  const [workspaces, setWorkspaces] = useState([])
  const [activeWorkspaceId, setActiveWorkspaceIdState] = useState(getActiveWorkspaceId() || '')
  useEffect(() => {
    let cancelled = false
    fetchWorkspaces()
      .then((rows) => {
        if (cancelled || !Array.isArray(rows)) return
        setWorkspaces(rows)
        // Default the selector to the stored id, else the first workspace.
        const stored = getActiveWorkspaceId()
        const valid = stored && rows.some((w) => String(w.id) === String(stored))
        const nextId = valid ? stored : rows[0] ? String(rows[0].id) : ''
        setActiveWorkspaceIdState(nextId)
        if (nextId && nextId !== stored) setActiveWorkspaceId(nextId)
      })
      .catch(() => { /* workspaces are best-effort; ignore */ })
    return () => { cancelled = true }
  }, [])

  const handleWorkspaceChange = useCallback((e) => {
    const id = e.target.value
    setActiveWorkspaceIdState(id)
    setActiveWorkspaceId(id)
    // Re-fetch app data under the newly selected workspace context.
    window.location.reload()
  }, [])

  // JL-503: removed the 1-second ticking clock so the header no longer re-renders every second.

  return (
    <header className="topbar">
      <div className="topbar-left">
        {/* JL-153: THE sidebar-collapse control. There is exactly one in the
            product and it lives here, acting on whichever product sidebar is
            mounted below. It used to live inside the Jira sidebar, and
            Confluence Lite grew a second one of its own — two controls for one
            piece of state, which disagree the moment either is used. */}
        <button
          type="button"
          className="icon-btn topbar-collapse"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-expanded={!collapsed}
          onClick={onToggleSidebar}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="4" width="18" height="16" rx="2" />
            <line x1="9" y1="4" x2="9" y2="20" />
          </svg>
        </button>

        {/* JL-151: the app switcher, immediately right of the collapse control
            and left of the product name — the position Atlassian gives it. */}
        <AppSwitcher />

        {/* JL-153: brand and product name come from the ACTIVE PRODUCT, and
            the link goes to that product's own home. This is what makes the
            bar read as "Confluence Lite" on a wiki page instead of silently
            claiming you are still in the tracker. */}
        {product && (
          <Link className="topbar-brand" to={product.homePath} aria-label={`${product.productName} home`}>
            <img src={sedinLogo} alt="" className="topbar-brand-logo" aria-hidden="true" />
            <span className="topbar-brand-name">{product.productName}</span>
          </Link>
        )}
        {/* JL-445: only render the switcher when there is something to switch
            TO. With a single workspace this was a label plus a dropdown holding
            one option - about 200px of header offering no choice - and it
            squeezed the search field, which is the control people actually use.

            Gated rather than deleted, deliberately. JL-73 built multi-tenant
            support and this is the ONLY place in the app that calls
            setActiveWorkspaceId, so removing the markup would strand a second
            workspace with no way to reach it. "> 1" hides it today and brings
            it back by itself the moment one is created. */}
        {workspaces.length > 1 && (
          <label className="topbar-workspace" title="Switch workspace">
            <span className="topbar-workspace-icon" aria-hidden="true">Workspace</span>
            <select
              className="topbar-workspace-select"
              value={activeWorkspaceId}
              onChange={handleWorkspaceChange}
              aria-label="Active workspace"
            >
              {/* JL-297: clearly mark the seeded default workspace */}
              {workspaces.map((w) => (
                <option key={w.id} value={String(w.id)}>
                  {w.slug === DEFAULT_WORKSPACE_SLUG ? `${w.name} (default)` : w.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <div
          className="topbar-search-wrap"
          ref={searchWrapRef}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setSearchOpen(false)
          }}
        >
          <input
            ref={searchInputRef}
            className="search"
            role="combobox"
            aria-expanded={searchOpen}
            aria-controls="topbar-search-listbox"
            aria-autocomplete="list"
            placeholder={product?.searchPlaceholder || 'Search (⌘K)'}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            onFocus={() => { if (searchResults.length || recentIssues.length) setSearchOpen(true) }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setSearchOpen(false)
                e.currentTarget.blur()
              }
            }}
            aria-label={product?.searchLabel || 'Search'}
          />
          {searching && <CircularProgress size={16} className="topbar-search-spinner" />}
          {/* Recently viewed ISSUES — a Jira affordance. The wiki has its own
              Recent list in its sidebar and must not offer issues here. */}
          {!isPageSearch && searchOpen && !searchTerm.trim() && recentIssues.length > 0 && (
            <div id="topbar-search-listbox" className="topbar-search-results" role="listbox" aria-label="Recently viewed issues">
              <div className="topbar-search-section-label">Recent</div>
              {recentIssues.map((issue) => (
                <button
                  key={issue.id}
                  type="button"
                  role="option"
                  aria-selected="false"
                  className="topbar-search-item"
                  onClick={() => handleSelectResult(issue)}
                >
                  <span className="topbar-search-key">{issue.key}</span>
                  <span className="topbar-search-title">{issue.title}</span>
                </button>
              ))}
            </div>
          )}
          {searchOpen && searchTerm.trim() && (
            <div id="topbar-search-listbox" className="topbar-search-results" role="listbox">
              {searchResults.length === 0 && !searching && (
                <div className="topbar-search-empty">
                  {isPageSearch ? 'No matching pages' : 'No matching issues'}
                </div>
              )}
              {searchResults.map((row) => (
                <button
                  key={row.id}
                  type="button"
                  role="option"
                  aria-selected="false"
                  className="topbar-search-item"
                  onClick={() => handleSelectResult(row)}
                >
                  {/* A page has no issue key and no status; it has a Space.
                      Same row, different facts — not a second component. */}
                  <span className="topbar-search-key">{isPageSearch ? row.space_key : row.key}</span>
                  <span className="topbar-search-title">{row.title}</span>
                  <span className="topbar-search-status">
                    {isPageSearch ? (row.space_name || 'No space') : row.status}
                  </span>
                </button>
              ))}

              {/* JL-110: the bar shows the first few hits; the results PAGE is
                  where the rest live, with the space filter and paging. Only
                  offered in the wiki — Jira has its own search surfaces. */}
              {isPageSearch && searchResults.length > 0 && (
                <button
                  type="button"
                  className="topbar-search-item topbar-search-all"
                  onClick={() => {
                    const q = searchTerm.trim()
                    setSearchOpen(false)
                    setSearchTerm('')
                    navigate(`/wiki/search?q=${encodeURIComponent(q)}`)
                  }}
                >
                  See all results for “{searchTerm.trim()}”
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="top-actions top-actions-jira">
        {canCreateIssueAnywhere && (
          /* JL-153: Create makes an ISSUE in Jira and a PAGE in the wiki.
             Jira's opens a modal owned by App.jsx; the wiki declares a real
             address instead (product.createPath), so it is deep-linkable and
             needs no callback threaded up past the layout that owns the page.
             Driven by the product descriptor, not by reading the URL. */
          <button
            className="btn btn-primary create-btn"
            type="button"
            onClick={() => (product?.createPath ? navigate(product.createPath) : onCreate())}
            disabled={!product?.createPath && !hasProjects}
            title={!product?.createPath && !hasProjects ? 'No project access' : undefined}
          >
            <span className="plus-create-content">
              <span className="plus-create-symbol">+</span>
              <span>Create</span>
            </span>
          </button>
        )}
        <div className="topbar-notif-wrap" style={{ position: 'relative' }}>
          <button
            className="icon-btn icon-badge"
            type="button"
            aria-label="Notifications"
            aria-haspopup="dialog"
            aria-expanded={isNotifOpen}
            title="Notifications"
            onClick={() => setIsNotifOpen((c) => !c)}
          >
            <HeaderPanelIcon name="notifications" />
            {unreadCount > 0 && <span className="dot notif-count-dot">{unreadCount > 9 ? '9+' : unreadCount}</span>}
            {unreadCount === 0 && <span className="dot" style={{ display: 'none' }} />}
          </button>
          <NotificationDropdown open={isNotifOpen} onClose={handleCloseNotif} />
        </div>
        <button className="icon-btn" type="button" aria-label="Help" title="Help" onClick={() => setIsHelpOpen(true)}>
          <HeaderPanelIcon name="help" />
        </button>
        <button
          className="icon-btn"
          type="button"
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          aria-pressed={theme === 'dark'}
          title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          onClick={toggleTheme}
        >
          <HeaderPanelIcon name={theme === 'dark' ? 'sun' : 'theme'} />
        </button>
        <div
          className="topbar-user-wrap"
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) {
              setIsThemeMenuOpen(false)
              setIsUserMenuOpen(false)
            }
          }}
        >
          <button
            className="avatar avatar-btn"
            type="button"
            style={ownAvatarStyle}
            aria-label="Open user menu"
            aria-haspopup="menu"
            aria-expanded={isUserMenuOpen}
            title="Open user menu"
            onClick={() => setIsUserMenuOpen((current) => !current)}
          >
            {avatarText}
          </button>
          {isUserMenuOpen && (
            <div
              className="topbar-user-menu"
              role="menu"
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setIsThemeMenuOpen(false)
                  setIsUserMenuOpen(false)
                }
              }}
            >
              <div className="topbar-user-header">
                <span className="avatar topbar-user-avatar" style={ownAvatarStyle}>{avatarText}</span>
                <div>
                  <strong>{fullName}</strong>
                  <small>{email || 'user@example.com'}</small>
                  {workspaceRole && (
                    <Chip
                      label={currentMember?.isOwner ? 'Owner' : workspaceRole}
                      size="small"
                      color={workspaceRole === 'Admin' ? 'primary' : workspaceRole === 'Member' ? 'default' : 'warning'}
                      sx={{ mt: 0.5, height: 20, fontSize: 'var(--font-size-sm)' }}
                    />
                  )}
                </div>
              </div>

              {/* JL-298: Profile and "Account settings" both routed to /profile
                  (redundant). Profile is the account page in this app, so the
                  duplicate item was removed and Profile kept. */}
              <button className="topbar-user-item" type="button" role="menuitem" onClick={() => { setIsUserMenuOpen(false); navigate('/profile') }}>
                <span className="topbar-user-item-icon"><HeaderPanelIcon name="profile" /></span>
                Profile
              </button>

              {/* JL-298: the theme options previously rendered as an absolutely
                  positioned flyout inside a container with overflow:hidden, so
                  they were clipped and never visible. Render them inline instead. */}
              <div className="topbar-user-submenu-wrap">
                <button
                  className="topbar-user-item"
                  type="button"
                  role="menuitem"
                  aria-haspopup="menu"
                  aria-expanded={isThemeMenuOpen}
                  onClick={() => setIsThemeMenuOpen((current) => !current)}
                >
                  <span className="topbar-user-item-icon"><HeaderPanelIcon name="theme" /></span>
                  Theme
                  <span className="topbar-user-item-arrow" aria-hidden="true">{isThemeMenuOpen ? '⌄' : '›'}</span>
                </button>
                {isThemeMenuOpen && (
                  <div className="topbar-user-submenu topbar-user-submenu--inline" role="menu">
                    <button className="topbar-user-item topbar-user-subitem" type="button" role="menuitemradio" aria-checked={theme === 'light'} onClick={() => { onThemeChange('light'); setIsThemeMenuOpen(false); setIsUserMenuOpen(false) }}>
                      Light {theme === 'light' ? '✓' : ''}
                    </button>
                    <button className="topbar-user-item topbar-user-subitem" type="button" role="menuitemradio" aria-checked={theme === 'dark'} onClick={() => { onThemeChange('dark'); setIsThemeMenuOpen(false); setIsUserMenuOpen(false) }}>
                      Dark {theme === 'dark' ? '✓' : ''}
                    </button>
                  </div>
                )}
              </div>

              {/* JL-459: "Open Quickstart" removed. There is no quickstart
                  feature — the label promised guided onboarding and the button
                  opened the general Knowledge Base. JL-298 had already had to
                  repoint it once (it originally opened /dashboard), which is a
                  sign the item never had a destination of its own.

                  Nothing is stranded: /knowledge-base is in the sidebar, so the
                  page it went to is still one click away. That is why this could
                  simply be deleted, unlike JL-456's Wiki tab which was its
                  page's only link and needed a replacement first. */}

              <div className="topbar-user-divider" />

              {/* JL-298: a "Switch account" item that just called handleLogout was
                  deceptive — this app has no multi-account switching. It was
                  removed rather than silently logging the user out. Log out below
                  is the only session-ending action. */}
              {/* JL-201: log out to the home address. Logout used to leave the URL
                  as it was, so the next login happened on that page and could
                  never land on the Projects list. */}
              <button className="topbar-user-item" type="button" role="menuitem" onClick={() => { setIsUserMenuOpen(false); handleLogout(); navigate('/', { replace: true }) }}>
                <span className="topbar-user-item-icon"><HeaderPanelIcon name="logout" /></span>
                Log out
              </button>
            </div>
          )}
        </div>
      </div>
      {/* JL-298: the question-mark icon opens the keyboard-shortcuts / help dialog. */}
      <KeyboardShortcutsDialog open={isHelpOpen} onClose={() => setIsHelpOpen(false)} />
    </header>
  )
}
