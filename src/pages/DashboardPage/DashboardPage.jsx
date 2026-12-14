import { useState, useCallback, useRef, useEffect, useMemo } from 'react'
import Chip from '@mui/material/Chip'
import { useIssues } from '../../context/IssueContext'
import { useAppData } from '../../context/AppDataContext'
import { useMembers } from '../../context/MemberContext'
import { useSprints } from '../../context/SprintContext'
import { fetchProjects } from '../../api/projectApi'
import { FilterChip } from '../../components/filters/FilterChip'
import { GadgetWrapper } from '../../components/dashboard/GadgetWrapper'
import { AddGadgetModal } from '../../components/dashboard/AddGadgetModal'
import { GadgetConfigModal } from '../../components/dashboard/GadgetConfigModal'
import { PieChartGadget } from '../../components/dashboard/gadgets/PieChartGadget'
import { DonutChartGadget } from '../../components/dashboard/gadgets/DonutChartGadget'
import { BarChartGadget } from '../../components/dashboard/gadgets/BarChartGadget'
import { FilterResultsGadget } from '../../components/dashboard/gadgets/FilterResultsGadget'
import { ActivityStreamGadget } from '../../components/dashboard/gadgets/ActivityStreamGadget'
import { SprintHealthGadget } from '../../components/dashboard/gadgets/SprintHealthGadget'
import { useDashboardLayout } from '../../hooks/useDashboardLayout'
import { ISSUE_STATUSES, PRIORITIES, ISSUE_TYPES } from '../../constants'
import './DashboardPage.css'
import { usePageTitle } from '../../hooks/usePageTitle'

const GADGET_COMPONENTS = {
  pie: PieChartGadget,
  donut: DonutChartGadget,
  bar: BarChartGadget,
  filterResults: FilterResultsGadget,
  activityStream: ActivityStreamGadget,
  sprintHealth: SprintHealthGadget,
}

export function DashboardPage() {
  usePageTitle('Dashboard')
  const { issues } = useIssues()
  const { activity } = useAppData()
  const { profile } = useMembers()
  // Aliased to keep the context records distinct from the derived filter-bar
  // options (JL-366: the filter now also resolves names from these records).
  const { sprints: sprintRecords } = useSprints()
  const sprintList = useMemo(() => (Array.isArray(sprintRecords) ? sprintRecords : []), [sprintRecords])
  const currentUserName = profile?.full_name || ''
  const issueList = Array.isArray(issues) ? issues : []
  const activityList = Array.isArray(activity) ? activity : []

  const {
    title, gadgets, setTitle, addGadget, removeGadget,
    updateGadgetConfig, updateGadgetSize, updateGadgetTitle, reorderGadgets,
  } = useDashboardLayout()

  // Global filters.
  // JL-407: declared *above* the projects effect, which defaults
  // `filters.project` to the first project. It used to sit below, so the effect
  // closed over `setFilters` before its own `const` — legal only because the
  // effect body is deferred past the whole render. It read as a plain
  // use-before-declaration and would become a TDZ crash the day that call moved
  // anywhere synchronous.
  const [filters, setFilters] = useState({
    project: 'All',
    issueType: 'All',
    priority: 'All',
    status: 'All',
    assignee: 'All',
    sprint: 'All',
  })

  // Fetch projects for the filter and default to the first project
  const [projectList, setProjectList] = useState([])
  const [, setProjectsLoaded] = useState(false)
  useEffect(() => {
    fetchProjects()
      .then((data) => {
        if (Array.isArray(data) && data.length > 0) {
          setProjectList(data)
          setFilters((f) => ({ ...f, project: String(data[0].id) }))
        }
        setProjectsLoaded(true)
      })
      .catch(() => { setProjectsLoaded(true) })
  }, [])

  // "My open issues" quick filter: issues assigned to the current user that are not Done
  const [showMyOpenOnly, setShowMyOpenOnly] = useState(false)

  const setFilter = (key, value) => {
    if (key === 'project') {
      setFilters((f) => ({ ...f, project: value, assignee: 'All', sprint: 'All' }))
      return
    }
    setFilters((f) => ({ ...f, [key]: value }))
  }
  const clearFilter = (key) => setFilters((f) => ({ ...f, [key]: 'All' }))

  // Issues scoped to selected project (for deriving assignees/sprints)
  const projectIssues = issueList.filter((i) => filters.project === 'All' || String(i.projectId) === filters.project)

  // Derive unique values from the selected project's issues
  const assignees = Array.from(new Set(projectIssues.map((i) => i.assignee).filter(Boolean))).sort()

  // JL-366: issues carry `sprintId` (number | null), never a `sprint` name —
  // the old `i.sprint` read was always undefined, so the Sprint chip had no
  // options and the filter was dead. Resolve each issue's sprintId against the
  // sprint records from SprintContext to label the options, and filter by id
  // (see filteredIssues below): sprint names are neither unique nor stable
  // across renames, so the id is the only safe key.
  const sprintNameById = useMemo(() => {
    const map = new Map()
    for (const s of sprintList) map.set(String(s.id), s.name)
    return map
  }, [sprintList])
  const usedSprintIds = Array.from(new Set(
    projectIssues.map((i) => i.sprintId).filter((id) => id !== null && id !== undefined),
  ))
  const sprintFilterOptions = usedSprintIds
    // A sprint id can outlive its record (deleted sprint, context still
    // loading) — fall back to a generic label rather than dropping the option.
    .map((id) => ({ value: String(id), label: sprintNameById.get(String(id)) ?? `Sprint ${id}` }))
    .sort((a, b) => a.label.localeCompare(b.label))
  // JL-366: backlog issues have sprintId === null. Offer an explicit
  // "No sprint" option instead of silently excluding them: without it, every
  // sprint selection hides backlog items with no way to see *only* them, and
  // a filter that can never isolate unplanned work is half-dead. 'none' is a
  // safe sentinel because real values are numeric-string ids.
  if (projectIssues.some((i) => i.sprintId === null || i.sprintId === undefined)) {
    sprintFilterOptions.push({ value: 'none', label: 'No sprint' })
  }

  // Build project filter options from fetched projects
  const projectOptions = projectList.map((p) => ({ value: String(p.id), label: p.name }))

  // Apply global filters
  const filteredIssues = issueList.filter((item) => {
    if (filters.project !== 'All' && String(item.projectId) !== filters.project) return false
    if (filters.issueType !== 'All' && item.issueType !== filters.issueType) return false
    if (filters.priority !== 'All' && item.priority !== filters.priority) return false
    if (filters.status !== 'All' && item.status !== filters.status) return false
    if (filters.assignee !== 'All' && item.assignee !== filters.assignee) return false
    // JL-366: match on sprintId (issues have no `sprint` name field). The
    // 'none' sentinel selects backlog issues (sprintId === null).
    if (filters.sprint !== 'All') {
      if (filters.sprint === 'none') {
        if (item.sprintId !== null && item.sprintId !== undefined) return false
      } else if (String(item.sprintId) !== filters.sprint) {
        return false
      }
    }
    if (showMyOpenOnly && (item.assignee !== currentUserName || item.status === 'Done')) return false
    return true
  })

  const filteredActivity = activityList.filter((item) => {
    if (filters.assignee === 'All') return true
    return String(item.actor || '').toLowerCase() === String(filters.assignee || '').toLowerCase()
  })

  // JL-346: the Sprint Burndown gadget now plots the real /api/reports/burndown
  // series, so it needs a sprint id. Prefer the one pinned in the gadget's
  // config; otherwise fall back to the currently started sprint. When neither
  // exists the gadget renders its "no active sprint" state.
  const sprintOptions = useMemo(
    () => sprintList.map((s) => ({ value: String(s.id), label: s.name })),
    [sprintList],
  )
  const activeSprintId = useMemo(() => {
    const started = sprintList.find((s) => s.isStarted)
    return started ? started.id : null
  }, [sprintList])

  const resolveSprintId = (gadgetConfig) => {
    const pinned = Number(gadgetConfig?.sprintId)
    if (Number.isInteger(pinned) && pinned > 0) return pinned
    return activeSprintId
  }

  // Modals
  const [showAddModal, setShowAddModal] = useState(false)
  const [configGadget, setConfigGadget] = useState(null)
  const [maximizedId, setMaximizedId] = useState(null)

  // Dashboard title editing
  const [isEditingTitle, setIsEditingTitle] = useState(false)
  const [titleDraft, setTitleDraft] = useState(title)

  const handleTitleSave = () => {
    if (titleDraft.trim()) setTitle(titleDraft.trim())
    setIsEditingTitle(false)
  }

  // Drag and drop
  const dragIndexRef = useRef(null)
  const [dragOverIndex, setDragOverIndex] = useState(null)

  const handleDragStart = useCallback((index) => (e) => {
    dragIndexRef.current = index
    e.dataTransfer.effectAllowed = 'move'
    // Firefox (and some browsers) refuse to start an HTML5 drag unless the
    // drag data is populated. Without this, dropping never fired and reorder
    // silently did nothing (JL-299).
    try {
      e.dataTransfer.setData('text/plain', String(index))
    } catch {
      /* jsdom / older browsers may not implement setData */
    }
  }, [])

  const handleDragOver = useCallback((index) => (e) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    setDragOverIndex(index)
  }, [])

  const handleDrop = useCallback((index) => (e) => {
    e.preventDefault()
    const from = dragIndexRef.current
    if (from !== null && from !== index) {
      reorderGadgets(from, index)
    }
    dragIndexRef.current = null
    setDragOverIndex(null)
  }, [reorderGadgets])

  const handleDragEnd = useCallback(() => {
    dragIndexRef.current = null
    setDragOverIndex(null)
  }, [])

  // Config save handler
  const handleConfigSave = (id, newTitle, newConfig) => {
    updateGadgetTitle(id, newTitle)
    updateGadgetConfig(id, newConfig)
  }

  // Render gadget content
  const renderGadgetContent = (gadget) => {
    const Component = GADGET_COMPONENTS[gadget.type]
    if (!Component) return <div className="gadget-unknown">Unknown gadget type: {gadget.type}</div>

    const props = { issues: filteredIssues, config: gadget.config }
    if (gadget.type === 'activityStream') {
      props.activity = filteredActivity
      // JL-495: the gadget fetches its own feed in the dashboard's scope.
      props.projectId = filters.project === 'All' ? null : filters.project
      props.actor = filters.assignee === 'All' ? null : filters.assignee
    }
    // JL-336: the pie/donut legends link into the issue list, so they need the
    // dashboard's project scope. 'All' means "no single project" — the legend
    // then links to the unscoped /list route instead of /projects/:id/list.
    if (gadget.type === 'pie' || gadget.type === 'donut') {
      props.projectId = filters.project === 'All' ? null : filters.project
    }
    // JL-346: real burndown data is per-sprint, so hand the gadget a sprint id.
    if (gadget.type === 'sprintHealth') {
      props.sprintId = resolveSprintId(gadget.config)
    }
    return <Component {...props} />
  }

  const hasActiveFilters = showMyOpenOnly || Object.entries(filters).some(([key, v]) => key !== 'project' && v !== 'All')

  return (
    /* JL-154: `page-viewport` is the SAME opt-out the List and Board pages
       use (JL-399/JL-401) — the page element itself does not scroll, and the
       scrolling is delegated to a bespoke inner region, here the gadget grid.
       Reused rather than re-implemented: a second mechanism doing this would
       be a second set of rules to keep in step with layout.css. */
    <section className="page dashboard-page page-viewport">
      {/* Dashboard header */}
      <div className="dashboard-header">
        <div className="dashboard-title-area">
          {isEditingTitle ? (
            <input
              className="dashboard-title-input"
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={handleTitleSave}
              onKeyDown={(e) => { if (e.key === 'Enter') handleTitleSave(); if (e.key === 'Escape') setIsEditingTitle(false) }}
              autoFocus
            />
          ) : (
            <h1 className="dashboard-title" onClick={() => { setTitleDraft(title); setIsEditingTitle(true) }}>
              {title}
              <svg className="dashboard-title-edit" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.4">
                <path d="M11.5 1.5l3 3L5 14H2v-3L11.5 1.5z" />
              </svg>
            </h1>
          )}
        </div>
        <div className="dashboard-actions">
          <button className="btn btn-primary" onClick={() => setShowAddModal(true)}>
            <span className="plus-create-content">
              <span className="plus-create-symbol">+</span> Add Gadget
            </span>
          </button>
        </div>
      </div>

      {/* Global filter bar */}
      <div className="dashboard-filters">
        <Chip
          label="My open issues"
          size="small"
          clickable
          variant={showMyOpenOnly ? 'filled' : 'outlined'}
          color={showMyOpenOnly ? 'primary' : 'default'}
          onClick={() => setShowMyOpenOnly((current) => !current)}
          aria-pressed={showMyOpenOnly}
        />
        <FilterChip
          label="Project"
          value={filters.project}
          options={projectOptions}
          onChange={(v) => setFilter('project', v)}
          onClear={() => {}}
          hideClear
        />
        <FilterChip
          label="Type"
          value={filters.issueType}
          options={['All', ...ISSUE_TYPES.map((t) => ({ value: t, label: t }))]}
          onChange={(v) => setFilter('issueType', v)}
          onClear={() => clearFilter('issueType')}
        />
        <FilterChip
          label="Priority"
          value={filters.priority}
          options={['All', ...PRIORITIES]}
          onChange={(v) => setFilter('priority', v)}
          onClear={() => clearFilter('priority')}
        />
        <FilterChip
          label="Status"
          value={filters.status}
          options={['All', ...ISSUE_STATUSES.map((s) => ({ value: s, label: s }))]}
          onChange={(v) => setFilter('status', v)}
          onClear={() => clearFilter('status')}
        />
        <FilterChip
          label="Assignee"
          value={filters.assignee}
          options={['All', ...assignees]}
          onChange={(v) => setFilter('assignee', v)}
          onClear={() => clearFilter('assignee')}
        />
        <FilterChip
          label="Sprint"
          value={filters.sprint}
          options={['All', ...sprintFilterOptions]}
          onChange={(v) => setFilter('sprint', v)}
          onClear={() => clearFilter('sprint')}
        />
        {hasActiveFilters && (
          <button className="btn btn-ghost dashboard-clear-filters" onClick={() => { setShowMyOpenOnly(false); setFilters((f) => ({ ...f, issueType: 'All', priority: 'All', status: 'All', assignee: 'All', sprint: 'All' })) }}>
            Clear all
          </button>
        )}
      </div>

      {/* Gadget grid */}
      {gadgets.length === 0 ? (
        <div className="dashboard-empty">
          <h3>No gadgets yet</h3>
          <p>Click "Add Gadget" to get started with your custom dashboard.</p>
          <button className="btn btn-primary" onClick={() => setShowAddModal(true)}>Add Gadget</button>
        </div>
      ) : (
        <div className="dashboard-grid">
          {gadgets.map((gadget, index) => (
            <GadgetWrapper
              key={gadget.id}
              gadget={gadget}
              onRemove={() => removeGadget(gadget.id)}
              onConfig={() => setConfigGadget(gadget)}
              onResize={(size) => updateGadgetSize(gadget.id, size)}
              onDragStart={handleDragStart(index)}
              onDragOver={handleDragOver(index)}
              onDrop={handleDrop(index)}
              onDragEnd={handleDragEnd}
              isDragOver={dragOverIndex === index}
              isMaximized={maximizedId === gadget.id}
              onMaximize={() => setMaximizedId((prev) => (prev === gadget.id ? null : gadget.id))}
            >
              {renderGadgetContent(gadget)}
            </GadgetWrapper>
          ))}
        </div>
      )}

      {/* Modals */}
      {showAddModal && (
        <AddGadgetModal onAdd={addGadget} onClose={() => setShowAddModal(false)} />
      )}
      {configGadget && (
        <GadgetConfigModal
          gadget={configGadget}
          sprintOptions={sprintOptions}
          onSave={handleConfigSave}
          onClose={() => setConfigGadget(null)}
        />
      )}
    </section>
  )
}
