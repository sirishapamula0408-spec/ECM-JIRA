import { useMemo, useEffect, useState, useRef, useCallback, lazy, Suspense } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { ISSUE_PATH_PREFIX, issueHref, issueMatchesRef, issueRefOf } from '../../utils/issueRef'
import { useIssues } from '../../context/IssueContext'
import { useMembers } from '../../context/MemberContext'
import { useSprints } from '../../context/SprintContext'
import { useAuth } from '../../context/AuthContext'
import { fetchIssueById, fetchComments, createComment, updateComment, deleteComment, fetchSubtasks, createSubtask, getIssueHistory, fetchEpicChildren, fetchIssues, addReaction, REACTION_EMOJIS, cloneIssue } from '../../api/issueApi'
import { fetchProjectById } from '../../api/projectApi'
import { fetchWatchers, watchIssue, unwatchIssue } from '../../api/watcherApi'
import VoteButton from '../../components/issues/VoteButton'
import { LinkedPages } from '../../components/wiki/LinkedPages'
import { fetchIssueApprovals, submitApproval, checkApproval } from '../../api/approvalApi'
import { fetchProjectLabels, createLabel, fetchIssueLabels, setIssueLabels } from '../../api/labelApi'
import LabelPicker from '../../components/issues/LabelPicker'
import { ImpedimentFlagToggle } from '../../components/issues/ImpedimentFlag'
import { ReleaseVerdict } from '../../components/releases/ReleaseVerdict'
import { fetchProjectComponents, fetchIssueComponents } from '../../api/componentApi'
import { fetchProjectReleases, fetchIssueVersions, setIssueVersions } from '../../api/releaseApi'
import { fetchAttachments, deleteAttachment, downloadAttachment } from '../../api/attachmentApi'
import { fetchIssueLinks, createIssueLink, deleteIssueLink, LINK_TYPES } from '../../api/issueLinkApi'
import { fetchWorklogs, logWork, setEstimate } from '../../api/worklogApi'
import { fetchIssueCustomFields, setIssueCustomField, createCustomField, deleteCustomField } from '../../api/customFieldApi'
import { fetchSecurityLevels, setIssueSecurityLevel } from '../../api/securityLevelApi'
import { usePermissions } from '../../hooks/usePermissions'
import { useAttachmentDropZone } from '../../hooks/useAttachmentDropZone'
import { usePluginContributions } from '../../hooks/usePluginContributions'
import { useRecentIssues } from '../../hooks/useRecentIssues'
import { useProjectMembers } from '../../hooks/useProjectMembers'
import { timeAgo } from '../../utils/timeAgo'
import { getRealtimeClient } from '../../services/realtimeClient'
import { MentionInput, MentionText } from '../../components/mentions/MentionInput'
import { SmartText } from '../../components/common/SmartText'
import { useConfirm } from '../../components/common/useConfirm'
import { Button, Snackbar, Alert, Menu, MenuItem, ListItemIcon } from '@mui/material'
import MoreHorizIcon from '@mui/icons-material/MoreHoriz'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import PrintIcon from '@mui/icons-material/Print'
import { buildIssuePrintHtml, openPrintWindow } from '../../utils/printDocument'
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'
import { CopyButton } from '../../components/common/CopyButton'
import SwapVertIcon from '@mui/icons-material/SwapVert'
// JL-284: lazy-load the rich-text editor so its heavy editor dependency stays
// out of the static import graph. It only mounts when a permitted user edits the
// description, keeping the page (and its read-only Viewer view) light to load.
const TipTapEditor = lazy(() =>
  import('../../components/editor/TipTapEditor').then((m) => ({ default: m.TipTapEditor })),
)
// JL-359: sanitizeHtml now comes from utils/sanitizeHtml — the single
// sanitizer in the codebase. editorContent keeps only the pure text helpers.
import { looksLikeHtml, isEmptyDoc } from '../../utils/editorContent'
import { sanitizeHtml } from '../../utils/sanitizeHtml'
import './IssueDetailPage.css'
import { avatarStyle } from '../../utils/avatarColour'
import { ISSUE_STATUSES, PRIORITIES, ISSUE_TYPES } from '../../constants'
import { usePageTitle } from '../../hooks/usePageTitle'
import { sprintsForProject } from '../../utils/sprints'

// JL-321: Atlassian-style issue-type icon \u2014 a colored rounded square with a
// white glyph, using Jira's colour coding (Story green, Task blue, Bug red,
// Epic purple, Sub-task blue). Shows a tooltip (title) with the type name.
const TYPE_ATLAS = {
  Epic:       { color: '#904EE2', label: 'Epic' },
  Story:      { color: '#63BA3C', label: 'Story' },
  Bug:        { color: '#E5493A', label: 'Bug' },
  Task:       { color: '#4BADE8', label: 'Task' },
  'Sub-task': { color: '#4BADE8', label: 'Sub-task' },
}

function TypeGlyph({ type }) {
  switch (type) {
    case 'Epic':
      return <path d="M8.7 3 5 9h2.3l-.8 4L11 6.5H8.1z" fill="#fff" />
    case 'Story':
      return <path d="M5.4 4h5.2a.6.6 0 0 1 .6.6v7.6l-3.2-2-3.2 2V4.6A.6.6 0 0 1 5.4 4z" fill="#fff" />
    case 'Bug':
      return <circle cx="8" cy="8" r="3.1" fill="#fff" />
    case 'Sub-task':
      return <path d="M4.6 5.6h6.8M4.6 8h6.8M4.6 10.4h4" stroke="#fff" strokeWidth="1.3" strokeLinecap="round" fill="none" />
    case 'Task':
    default:
      return <path d="M4.7 8.2 6.9 10.4 11.3 5.9" stroke="#fff" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  }
}

export function IssueTypeIcon({ type, size = 16 }) {
  const meta = TYPE_ATLAS[type] || TYPE_ATLAS.Task
  return (
    <span className="id-type-icon" title={meta.label} aria-label={meta.label} role="img">
      <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
        <rect x="1" y="1" width="14" height="14" rx="3" fill={meta.color} />
        <TypeGlyph type={type} />
      </svg>
    </span>
  )
}

const PRIORITY_ICON = {
  High:   { icon: '\u2191', color: '#ff5630', bg: '#ffebe6' },
  Medium: { icon: '\u2194', color: '#ff991f', bg: '#fff7e6' },
  Low:    { icon: '\u2193', color: '#36b37e', bg: '#e3fcef' },
}

/* ---- Copy issue link button (JL-161; shared CopyButton since JL-238) ---- */
export function CopyIssueLinkButton({ issueId }) {
  // JL-148: issueId is the issue's key where it has one, so the copied link is
  // the shareable https://host/browse/JL-63 rather than an internal row id.
  // Built from ISSUE_PATH_PREFIX so it cannot drift from what the app links to.
  const url = `${window.location.origin}${ISSUE_PATH_PREFIX}/${issueId}`
  return <CopyButton value={url} title="Copy issue link" sx={{ ml: 0.5 }} />
}

/* JL-354: <input type="date"> only accepts a bare YYYY-MM-DD, but the API may
   return a full ISO timestamp. Shared by the load effect and the inline-edit
   cancel handlers so a cancelled date edit restores exactly what was shown. */
const toDateInput = (v) => (v ? String(v).slice(0, 10) : '')
/* JL-354: story points are a nullable number rendered into a text input —
   null/undefined must become '' (not the string "null"). Shared by the load
   effect, the field's onOpen seed, and its cancel handler. */
const toStoryPointsInput = (v) => (v === null || v === undefined ? '' : String(v))

/* ---- Inline editable field (JIRA click-to-edit pattern) ---- */
function InlineField({ editing, onOpen, onClose, onCancel, display, children, canEdit = true }) {
  // JL-284: read-only sidebar field for Viewers — show the value, no click-to-edit.
  if (!canEdit) {
    return (
      <div className="id-inline-display id-inline-display--readonly">
        {display}
      </div>
    )
  }
  if (editing) {
    return (
      <div className="id-inline-editor">
        {children}
        <div className="id-inline-actions">
          <button className="id-inline-save" type="button" onClick={onClose} title="Confirm" aria-label="Confirm">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
          </button>
          {/* JL-354: ✕ must ABANDON the edit. Most call sites pass a persisting
              onClose (saveDueDate, handleSaveEstimate, …), so wiring Cancel to
              onClose silently committed the draft and wrote a history entry.
              onCancel falls back to onClose for fields that keep no draft
              (selects/pickers that persist on change) — for those, closing is
              the whole of cancelling. */}
          <button className="id-inline-cancel" type="button" onClick={onCancel || onClose} title="Cancel" aria-label="Cancel">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>
      </div>
    )
  }
  return (
    <div className="id-inline-display" onClick={onOpen} title="Click to edit">
      {display}
    </div>
  )
}

export function IssueDetailPage() {
  const { confirm, confirmDialog } = useConfirm()
  const { issues, handleMove, handleUpdate, handleDelete, handleCreate, reloadIssues } = useIssues()
  const { members, profile } = useMembers()
  const { sprints } = useSprints()
  const { authUser } = useAuth()
  // JL-145: declarative issue-panel plugin contributions (rendered as safe links).
  const { contributions: pluginIssuePanels } = usePluginContributions('issue-panel')
  const { issueId } = useParams()
  const navigate = useNavigate()
  /*
   * JL-148: the route param is a key (JL-63) or a numeric id (402), and both
   * reach this page — from /issues/:issueId and from the /browse/:issueId
   * alias. Nothing below needs a numeric id derived from the URL: every
   * handler already reads issue.id from the loaded issue, which is what makes
   * accepting a key here a two-line change rather than a sweep.
   */
  const existing = issues.find((item) => issueMatchesRef(item, issueId))
  const [fetchedIssue, setFetchedIssue] = useState(null)
  const [projectName, setProjectName] = useState('')
  const [commentText, setCommentText] = useState('')
  const [comments, setComments] = useState([])
  const [, setCommentsLoading] = useState(false)
  const [editingCommentId, setEditingCommentId] = useState(null)
  const [editingCommentText, setEditingCommentText] = useState('')
  const [activityTab, setActivityTab] = useState('All')
  // JL-217: activity feed sort order ('newest' | 'oldest'), persisted across sessions
  const [activitySortOrder, setActivitySortOrder] = useState(() => {
    try { return localStorage.getItem('activitySortOrder') === 'oldest' ? 'oldest' : 'newest' } catch { return 'newest' }
  })
  const [isEditing, setIsEditing] = useState(false)
  const [editDesc, setEditDesc] = useState('')
  const [workLogs, setWorkLogs] = useState([])
  const [workLogTime, setWorkLogTime] = useState('')
  const [workLogDesc, setWorkLogDesc] = useState('')
  const [showWorkLogForm, setShowWorkLogForm] = useState(false)
  const [timeSummary, setTimeSummary] = useState({ estimateText: null, spentText: null, remainingText: null, percent: null })
  const [estimateInput, setEstimateInput] = useState('')
  const [customFields, setCustomFields] = useState([])
  // JL-131: issue-level security schemes
  const [securityLevels, setSecurityLevels] = useState([])
  const [securityLevelId, setSecurityLevelId] = useState(null)
  const [showAddField, setShowAddField] = useState(false)
  const [newField, setNewField] = useState({ name: '', fieldType: 'text', options: '', formula: '', cascade: '' })
  const [activityOpen, setActivityOpen] = useState(true)
  const [isWatching, setIsWatching] = useState(false)
  const [watcherCount, setWatcherCount] = useState(0)
  const [cloning, setCloning] = useState(false) // JL-158: clone-in-progress guard
  const [deleting, setDeleting] = useState(false) // JL-228: delete-in-progress guard
  // JL-446: anchor for the action-row overflow menu. MUI Menu rather than the
  // hand-rolled `.board-menu` pattern BoardPage uses — that one has no keyboard
  // navigation, no focus trap and no Escape, and muiTheme.js already styles
  // MuiMenu/MuiMenuItem, so this inherits the app's radius, shadow and sizing.
  const [moreAnchor, setMoreAnchor] = useState(null)
  const closeMore = useCallback(() => setMoreAnchor(null), [])
  // JL-446: the DETAILS rail printed "None" four times — Epic, Labels, Fix
  // Versions, Affects Versions — each taking a full row to report an absence.
  // They now hide until asked for. A field holding a value ALWAYS shows, so
  // this can never conceal real data; the toggle says how many are hidden so
  // it is not a mystery either.
  const [showEmptyFields, setShowEmptyFields] = useState(false)
  const [approvals, setApprovals] = useState([])
  // JL-360: the approval gate for a prospective transition. `approvalTarget` is the
  // status being checked; `approvalGate` is the server's verdict (required, quorum
  // progress, whether this user may approve). Without this the user only ever saw
  // an opaque 409 when a gated transition was refused.
  const [approvalTarget, setApprovalTarget] = useState('Done')
  const [approvalGate, setApprovalGate] = useState(null)
  const [subtasks, setSubtasks] = useState([])
  const [subtaskProgress, setSubtaskProgress] = useState({ total: 0, done: 0, percent: 0 })
  const [showSubtaskForm, setShowSubtaskForm] = useState(false)
  const [subtaskTitle, setSubtaskTitle] = useState('')
  // JL-76: Epic hierarchy — children of this Epic, its rollup, and a picker catalog
  const [epicChildren, setEpicChildren] = useState([])
  const [epicRollup, setEpicRollup] = useState({ total: 0, done: 0, percent: 0 })
  const [epicOptions, setEpicOptions] = useState([]) // available Epics in this project
  // JL-149: the breadcrumb's "+ Add parent" affordance opens an inline picker
  // rather than sending the user to the sidebar to find the Epic field.
  const [addingParent, setAddingParent] = useState(false)
  const [parentQuery, setParentQuery] = useState('')
  const [creatingParent, setCreatingParent] = useState(false)
  const [attachments, setAttachments] = useState([])
  const fileInputRef = useRef(null)
  const [links, setLinks] = useState([])
  const [showLinkDialog, setShowLinkDialog] = useState(false)
  // JL-300: post-success feedback — scroll the updated panel into view, show a
  // success snackbar, and briefly highlight the newly added row.
  const subtaskPanelRef = useRef(null)
  const linksPanelRef = useRef(null)
  const highlightTimerRef = useRef(null)
  const [successToast, setSuccessToast] = useState({ open: false, message: '' })
  const [highlightedRow, setHighlightedRow] = useState(null) // { kind: 'subtask' | 'link', id }
  useEffect(() => () => clearTimeout(highlightTimerRef.current), [])

  function showSuccessFeedback(panelRef, message, highlight) {
    panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    setSuccessToast({ open: true, message })
    if (highlight?.id) {
      setHighlightedRow(highlight)
      clearTimeout(highlightTimerRef.current)
      highlightTimerRef.current = setTimeout(() => setHighlightedRow(null), 2500)
    }
  }
  const [linkType, setLinkType] = useState(LINK_TYPES[0])
  const [linkSearch, setLinkSearch] = useState('')
  const [linkTargetId, setLinkTargetId] = useState('')

  // Inline edit state — which field is open
  const [editingField, setEditingField] = useState(null)
  // Labels — persisted per-issue assignments + project label catalog
  const [labels, setLabels] = useState([]) // [{id,name,color}] assigned to this issue
  const [projectLabels, setProjectLabels] = useState([]) // catalog for the issue's project

  // JL-112: Fix/Affects versions — project release catalog + this issue's assignments
  const [projectReleases, setProjectReleases] = useState([]) // [{id,name,status}]
  const [fixVersions, setFixVersions] = useState([]) // [{id,name,status}]
  const [affectsVersions, setAffectsVersions] = useState([])
  const [labelInput, setLabelInput] = useState('')

  // Components (JL-111) — structured per-project components assigned to this issue
  const [issueComponents, setIssueComponents] = useState([]) // [{id,name,...}] assigned
  const [projectComponents, setProjectComponents] = useState([]) // catalog for the project
  // JL-77: expanded field local state (synced from issue, persisted on edit)
  const [dueDate, setDueDate] = useState('')
  const [startDate, setStartDate] = useState('')
  const [environment, setEnvironment] = useState('')
  const [resolution, setResolution] = useState('')
  const [components, setComponents] = useState('')
  // JL-126: story points local state
  const [storyPoints, setStoryPoints] = useState('')
  // Change history log (tracked from sidebar edits)
  const [changeHistory, setChangeHistory] = useState([])
  // JL-136: real-time presence — distinct users currently viewing this issue
  const [viewers, setViewers] = useState([])

  // Logged-in user display name
  const currentUserName = profile?.full_name || authUser?.email || 'You'
  const currentUserInitials = currentUserName.slice(0, 2).toUpperCase()
  // JL-386: own avatar colour, derived from the signed-in identity.
  const currentUserAvatarStyle = avatarStyle(authUser || currentUserName)

  // JL-321: always fetch the full issue (even when a lighter copy exists in the
  // context list) so detail-only fields — parentKey, fix/affects versions — are
  // available; the context copy still wins for shared fields via the merge below.
  useEffect(() => {
    if (!issueId) return
    // JL-148: fetch by the raw ref. GET /api/issues/:idOrKey resolves a key or
    // an id, so the client does not need a lookup round trip of its own.
    fetchIssueById(issueId).then(setFetchedIssue).catch(() => setFetchedIssue(null))
  }, [issueId])

  // JL-321: overlay the context copy on the fully-fetched issue so detail-only
  // fields (e.g. parentKey for the sub-task breadcrumb, fix/affects versions)
  // survive, while context/optimistic updates still win for shared fields.
  const issue = existing ? { ...fetchedIssue, ...existing } : fetchedIssue

  /*
   * JL-149 — what the breadcrumb should show as this issue's parent.
   *
   * Two different columns carry "parent" depending on the type, which is why
   * the crumb previously appeared for sub-tasks only:
   *   Sub-task          -> parent_id, resolved by the API into parentKey
   *   Story/Task/Bug    -> epic_id, resolved here against the loaded epic list
   *   Epic              -> neither, and it may not be given one
   *
   * Returns null when there is no parent to show, which is also what enables
   * the "+ Add parent" affordance below it.
   */
  const canHaveParent = Boolean(issue) && issue.issueType !== 'Epic'

  /*
   * JL-149: the Epics offered as a parent — most RECENT first, which is what
   * Atlassian shows and what a picker is actually used for: the epic you just
   * made, or the one the team is working in now, not the oldest in the project.
   * createdAt descending, with the id as a tiebreak for rows that predate it.
   *
   * epicOptions is already scoped to this issue's project by the loader; this
   * only orders and filters it.
   */
  const parentCandidates = useMemo(() => {
    const q = parentQuery.trim().toLowerCase()
    return [...epicOptions]
      .sort((a, b) => {
        const at = a.createdAt ? Date.parse(a.createdAt) : 0
        const bt = b.createdAt ? Date.parse(b.createdAt) : 0
        return bt - at || (b.id - a.id)
      })
      .filter((e) => !q
        || String(e.key || '').toLowerCase().includes(q)
        || String(e.title || '').toLowerCase().includes(q))
      .slice(0, 50)
  }, [epicOptions, parentQuery])
  const parentCrumb = (() => {
    if (!issue) return null
    if (issue.parentId) return { id: issue.parentId, key: issue.parentKey }
    if (issue.epicId) {
      // epicOptions is loaded for exactly the types that can have an Epic; a
      // miss degrades to the id rather than hiding the relationship.
      const epic = epicOptions.find((e) => e.id === issue.epicId)
      return { id: issue.epicId, key: epic?.key }
    }
    return null
  })()

  // JL-446: how many DETAILS rows are currently hidden for being empty.
  // Derived from the SAME conditions the four gates use, so the toggle can
  // never claim to hide more or fewer than it actually does.
  //
  // It has to live BELOW `issue`, not up with the useState calls: `issue` is a
  // const, so reading it earlier in the component body is a temporal-dead-zone
  // error ("Cannot access 'issue' before initialization") that ESLint does not
  // flag and only shows up when the page actually renders.
  //
  // Epic never applies to an Epic or a Sub-task, matching its own gate.
  const epicFieldApplies = issue?.issueType !== 'Epic' && issue?.issueType !== 'Sub-task'
  const emptyFieldCount =
    (epicFieldApplies && !issue?.epicId ? 1 : 0) +
    (labels.length === 0 ? 1 : 0) +
    (fixVersions.length === 0 ? 1 : 0) +
    (affectsVersions.length === 0 ? 1 : 0)

  // JL-233: dynamic tab title, e.g. "JL-233 · Fix login bug" (blank until the issue loads)
  usePageTitle(issue ? `${issue.key || `IT-${issue.id}`} · ${issue.title}` : '')

  const {
    isAdmin,
    canEditIssue,
    canDeleteIssue,
    canCreateIssue,
    canAddComment,
    canLogWork,
    canAddAttachment,
    canLinkIssues,
    canVerifyRelease,
  } = usePermissions(issue?.projectId)
  // The Assignee picker offers the people who can work on this issue: its
  // project team minus read-only roles (project Viewer, Release Monitor), not
  // the whole workspace. The user-picker custom field still lists everyone.
  const { assignable: projectTeam } = useProjectMembers(issue?.projectId)

  // JL-216 — drag-and-drop + paste-to-attach; reuses the base64 upload path.
  const {
    isDragging: isAttachDragging,
    uploading: attachUploading,
    uploadFiles: uploadAttachmentFiles,
    dropZoneProps: attachDropZoneProps,
  } = useAttachmentDropZone({
    issueId: issue?.id,
    enabled: canAddAttachment,
    onUploaded: (saved) => setAttachments((prev) => [saved, ...prev]),
  })

  // JL-163 — record this issue in the recently viewed list
  const { addRecent } = useRecentIssues()
  useEffect(() => {
    if (!issue?.id) return
    addRecent({ id: issue.id, key: issue.key || `IT-${issue.id}`, title: issue.title })
  }, [issue?.id, issue?.key, issue?.title, addRecent])

  useEffect(() => {
    if (!issue?.projectId) { setProjectName(''); return }
    fetchProjectById(issue.projectId)
      .then((data) => setProjectName(data?.name || ''))
      .catch(() => setProjectName(''))
  }, [issue?.projectId])

  // Fetch comments for this issue
  useEffect(() => {
    if (!issue?.id) return
    setCommentsLoading(true)
    fetchComments(issue.id)
      .then((data) => setComments(Array.isArray(data) ? data : []))
      .catch(() => setComments([]))
      .finally(() => setCommentsLoading(false))
  }, [issue?.id])

  // JL-136: real-time collaboration — join this issue's room, show who's
  // viewing, and live-refresh comments/issue on broadcast updates. Degrades
  // gracefully: if the socket never connects, nothing here throws.
  useEffect(() => {
    if (!issue?.id) return undefined
    const room = `issue:${issue.id}`
    let client
    try {
      client = getRealtimeClient()
    } catch {
      return undefined
    }
    client.join(room)
    const off = client.on((msg) => {
      if (!msg || msg.room !== room) return // ignore other rooms / connection acks
      if (msg.type === 'presence') {
        setViewers(Array.isArray(msg.users) ? msg.users : [])
      } else if (msg.type === 'update') {
        // Refresh the affected data. Keep it simple + resilient.
        fetchComments(issue.id).then((data) => setComments(Array.isArray(data) ? data : [])).catch(() => {})
        if (msg.entity === 'issue') {
          fetchIssueById(issue.id).then((fresh) => { if (fresh) setFetchedIssue(fresh) }).catch(() => {})
          reloadHistory()
        }
      }
    })
    return () => {
      off()
      client.leave(room)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [issue?.id])

  // Load watchers
  useEffect(() => {
    if (!issue?.id) return
    fetchWatchers(issue.id)
      .then((data) => { setIsWatching(data.isWatching); setWatcherCount(data.count) })
      .catch(() => {})
  }, [issue?.id])

  // Load approvals
  useEffect(() => {
    if (!issue?.id) return
    fetchIssueApprovals(issue.id)
      .then((data) => setApprovals(Array.isArray(data) ? data : []))
      .catch(() => {})
  }, [issue?.id])

  // JL-360: load the approval gate for issue.status -> approvalTarget. Re-runs on
  // a status change so the panel reflects the transition the user can make NEXT.
  const reloadApprovalGate = useCallback(() => {
    const fromStatus = issue?.status
    // A no-op transition is never gated — don't ask the server about it.
    if (!issue?.id || !approvalTarget || approvalTarget === fromStatus) {
      setApprovalGate(null)
      return
    }
    checkApproval(issue.id, approvalTarget)
      .then((data) => setApprovalGate(data || null))
      .catch(() => setApprovalGate(null))
  }, [issue?.id, issue?.status, approvalTarget])

  useEffect(() => { reloadApprovalGate() }, [reloadApprovalGate])

  // JL-360: keep the target out of sync with the current status (the picker omits
  // it), e.g. after a successful move into the status we were checking.
  useEffect(() => {
    if (issue?.status && approvalTarget === issue.status) {
      const next = ISSUE_STATUSES.find((s) => s !== issue.status)
      if (next) setApprovalTarget(next)
    }
  }, [issue?.status, approvalTarget])

  // JL-82: load the persisted per-issue change history (server-backed audit log)
  function reloadHistory() {
    if (!issue?.id) return
    getIssueHistory(issue.id)
      .then((rows) => {
        const mapped = (Array.isArray(rows) ? rows : []).map((h) => {
          const from = h.oldValue == null || h.oldValue === '' ? 'None' : h.oldValue
          const to = h.newValue == null || h.newValue === '' ? 'None' : h.newValue
          const ts = h.changedAt ? new Date(h.changedAt).getTime() : 0
          return {
            id: `ch-${h.id}`,
            type: 'history',
            author: h.actor || 'system',
            text: `changed ${h.field} from "${from}" to "${to}"`,
            time: h.changedAt
              ? new Date(h.changedAt).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' })
              : 'Just now',
            sortKey: ts,
          }
        })
        setChangeHistory(mapped)
      })
      .catch(() => {})
  }
  useEffect(() => {
    reloadHistory()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [issue?.id])

  // Load labels assigned to this issue
  useEffect(() => {
    if (!issue?.id) return
    fetchIssueLabels(issue.id)
      .then((data) => setLabels(Array.isArray(data) ? data : []))
      .catch(() => setLabels([]))
  }, [issue?.id])

  // Load the project's label catalog (for the picker)
  useEffect(() => {
    if (!issue?.projectId) { setProjectLabels([]); return }
    fetchProjectLabels(issue.projectId)
      .then((data) => setProjectLabels(Array.isArray(data) ? data : []))
      .catch(() => setProjectLabels([]))
  }, [issue?.projectId])

  // Load components assigned to this issue (JL-111)
  useEffect(() => {
    if (!issue?.id) return
    fetchIssueComponents(issue.id)
      .then((data) => setIssueComponents(Array.isArray(data) ? data : []))
      .catch(() => setIssueComponents([]))
  }, [issue?.id])

  // Load the project's component catalog (JL-111)
  useEffect(() => {
    if (!issue?.projectId) { setProjectComponents([]); return }
    fetchProjectComponents(issue.projectId)
      .then((data) => setProjectComponents(Array.isArray(data) ? data : []))
      .catch(() => setProjectComponents([]))
  }, [issue?.projectId])

  // JL-112: load the project's release catalog (for the version pickers)
  useEffect(() => {
    if (!issue?.projectId) { setProjectReleases([]); return }
    fetchProjectReleases(issue.projectId)
      .then((data) => setProjectReleases(Array.isArray(data) ? data : []))
      .catch(() => setProjectReleases([]))
  }, [issue?.projectId])

  // JL-112: load fix/affects versions assigned to this issue
  useEffect(() => {
    if (!issue?.id) return
    fetchIssueVersions(issue.id)
      .then((data) => {
        setFixVersions(Array.isArray(data?.fix) ? data.fix : [])
        setAffectsVersions(Array.isArray(data?.affects) ? data.affects : [])
      })
      .catch(() => { setFixVersions([]); setAffectsVersions([]) })
  }, [issue?.id])


  // JL-77: sync expanded fields from the loaded issue
  useEffect(() => {
    if (!issue) return
    // JL-354: seeding now goes through the shared toDateInput/toStoryPointsInput
    // helpers so the inline-edit cancel handlers can restore drafts identically.
    setDueDate(toDateInput(issue.dueDate))
    setStartDate(toDateInput(issue.startDate))
    setEnvironment(issue.environment || '')
    setResolution(issue.resolution || '')
    setComponents(issue.components || '')
    setStoryPoints(toStoryPointsInput(issue.storyPoints))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [issue?.id])

  // Load sub-tasks (only for non-subtask issues)
  function reloadSubtasks() {
    if (!issue?.id) return
    fetchSubtasks(issue.id)
      .then((data) => { setSubtasks(data.subtasks || []); setSubtaskProgress(data.progress || { total: 0, done: 0, percent: 0 }) })
      .catch(() => { setSubtasks([]); setSubtaskProgress({ total: 0, done: 0, percent: 0 }) })
  }
  useEffect(() => {
    if (!issue?.id || issue?.parentId) return
    reloadSubtasks()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [issue?.id, issue?.parentId])

  async function handleAddSubtask() {
    const title = subtaskTitle.trim()
    if (!title) return
    try {
      const created = await createSubtask(issue.id, { title })
      setSubtaskTitle('')
      setShowSubtaskForm(false)
      reloadSubtasks()
      // JL-300: confirm success — scroll the panel into view + snackbar + row highlight
      showSuccessFeedback(subtaskPanelRef, 'Sub-task created', created?.id ? { kind: 'subtask', id: created.id } : null)
    } catch {
      // keep form open on failure
    }
  }

  // JL-76: load this Epic's child issues + rollup (only when the issue is an Epic)
  function reloadEpicChildren() {
    if (!issue?.id) return
    fetchEpicChildren(issue.id)
      .then((data) => { setEpicChildren(data.children || []); setEpicRollup(data.rollup || { total: 0, done: 0, percent: 0 }) })
      .catch(() => { setEpicChildren([]); setEpicRollup({ total: 0, done: 0, percent: 0 }) })
  }
  useEffect(() => {
    if (!issue?.id || issue?.issueType !== 'Epic') return
    reloadEpicChildren()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [issue?.id, issue?.issueType])

  // JL-76: load the catalog of Epics (for the Epic picker on non-Epic issues)
  useEffect(() => {
    if (!issue?.id || issue?.issueType === 'Epic' || issue?.issueType === 'Sub-task') { setEpicOptions([]); return }
    fetchIssues()
      .then((rows) => {
        const epics = (Array.isArray(rows) ? rows : []).filter(
          (it) => it.issueType === 'Epic' && (!issue.projectId || it.projectId === issue.projectId),
        )
        setEpicOptions(epics)
      })
      .catch(() => setEpicOptions([]))
  }, [issue?.id, issue?.issueType, issue?.projectId])

  /*
   * JL-149: the breadcrumb picker sets a parent by clicking a row, not by
   * changing a <select>, so the write lives in a plain function and the
   * sidebar's change handler delegates to it. Two entry points, one behaviour —
   * the alternative was synthesising a fake event to reuse onChangeEpic, which
   * is the kind of thing that looks like reuse and reads like a bug.
   */
  async function setParentEpic(nextId) {
    const prev = issue.epicId ?? null
    const next = nextId == null || nextId === '' ? null : Number(nextId)
    if (prev !== next) {
      await handleUpdate(issue.id, { epicId: next })
      reloadHistory()
    }
    closeField()
  }

  async function onChangeEpic(e) {
    await setParentEpic(e.target.value)
  }

  /*
   * JL-149: create an Epic from the parent picker and attach this issue to it.
   *
   * The picker is most useful in the state where it has nothing to offer — a
   * project with no Epics yet. Showing "none exist" and stopping there makes
   * the user leave, create an Epic elsewhere, come back and find this issue
   * again. Atlassian lets you create one inline, so this does too.
   *
   * The title comes from what has already been typed into the search box,
   * which is the term the user was looking for and failed to find. No second
   * input, no modal.
   *
   * POST /api/issues requires title, description and assignee, and validates
   * priority and status against whitelists — none of which default server-side
   * (see JL-474). They are supplied here rather than discovered through a 400.
   */
  async function createParentEpic() {
    const title = parentQuery.trim()
    if (!title || creatingParent) return
    setCreatingParent(true)
    try {
      const created = await handleCreate({
        title,
        description: `Created from ${issue.key || `#${issue.id}`} to group related work.`,
        assignee: issue.assignee || profile?.full_name || authUser?.email || '',
        issueType: 'Epic',
        priority: 'Medium',
        status: 'Backlog',
        projectId: issue.projectId,
      })
      if (!created?.id) return
      // Seed the local catalog so the breadcrumb can render the new Epic's KEY
      // immediately. Without this the crumb would fall back to "#id" until the
      // next load, which is the degradation path, not the happy one.
      setEpicOptions((prev) => [created, ...prev])
      await setParentEpic(created.id)
      setAddingParent(false)
      setParentQuery('')
    } catch (err) {
      setSuccessToast({ open: true, message: `Could not create the Epic: ${err?.message || 'unknown error'}` })
    } finally {
      setCreatingParent(false)
    }
  }

  // Attachments
  useEffect(() => {
    if (!issue?.id) return
    fetchAttachments(issue.id)
      .then((data) => setAttachments(Array.isArray(data) ? data : []))
      .catch(() => setAttachments([]))
  }, [issue?.id])

  async function handleFilesSelected(e) {
    const files = Array.from(e.target.files || [])
    if (files.length) await uploadAttachmentFiles(files)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  async function handleDeleteAttachment(id) {
    const ok = await confirm({
      title: 'Delete attachment?',
      message: 'Remove this attachment permanently? This action cannot be undone.',
      confirmLabel: 'Delete',
      danger: true,
    })
    if (!ok) return
    try {
      await deleteAttachment(id)
      setAttachments((prev) => prev.filter((a) => a.id !== id))
    } catch {
      // ignore
    }
  }

  // Time tracking — load worklogs + summary
  function reloadWorklogs() {
    if (!issue?.id) return
    fetchWorklogs(issue.id)
      .then((data) => {
        const mapped = (data.worklogs || []).map((w) => ({
          id: w.id,
          author: w.author,
          time: w.created_at ? new Date(w.created_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Just now',
          logged: w.timeSpentText || `${w.time_spent_minutes}m`,
          description: w.description || '',
          sortKey: w.created_at ? new Date(w.created_at).getTime() : 0,
        }))
        setWorkLogs(mapped)
        setTimeSummary(data.summary || { estimateText: null, spentText: null, remainingText: null, percent: null })
      })
      .catch(() => {})
  }
  useEffect(() => {
    if (!issue?.id) return
    reloadWorklogs()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [issue?.id])

  async function handleSaveEstimate() {
    // JL-354: opening the field and confirming without typing anything must not
    // fire an API write (every other sidebar save already guards prev !== next).
    if (estimateInput.trim() === (timeSummary.estimateText || '')) { closeField(); return }
    try {
      const summary = await setEstimate(issue.id, estimateInput.trim())
      setTimeSummary(summary)
      closeField()
    } catch {
      // ignore
    }
  }

  // Custom fields
  function reloadCustomFields() {
    if (!issue?.id) return
    fetchIssueCustomFields(issue.id)
      .then((data) => setCustomFields(Array.isArray(data) ? data : []))
      .catch(() => setCustomFields([]))
  }
  useEffect(() => {
    if (!issue?.id) return
    reloadCustomFields()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [issue?.id])

  // JL-131: load the security-level catalog once, and sync this issue's level.
  useEffect(() => {
    fetchSecurityLevels()
      .then((data) => setSecurityLevels(Array.isArray(data) ? data : []))
      .catch(() => setSecurityLevels([]))
  }, [])
  useEffect(() => {
    setSecurityLevelId(issue?.securityLevelId ?? null)
  }, [issue?.id, issue?.securityLevelId])

  async function handleChangeSecurityLevel(nextId) {
    const value = nextId === '' || nextId === null || nextId === undefined ? null : Number(nextId)
    const prev = securityLevelId
    setSecurityLevelId(value)
    try {
      await setIssueSecurityLevel(issue.id, value)
    } catch {
      setSecurityLevelId(prev) // rollback to previous on failure
    }
  }

  const currentSecurityLevel = securityLevels.find((l) => l.id === securityLevelId) || null

  async function handleSaveCustomField(fieldId, value) {
    setCustomFields((prev) => prev.map((f) => (f.id === fieldId ? { ...f, value } : f)))
    try {
      await setIssueCustomField(issue.id, fieldId, value)
    } catch {
      reloadCustomFields() // rollback to server truth
    }
  }

  async function handleAddCustomField() {
    const name = newField.name.trim()
    if (!name) return
    const { fieldType } = newField
    const options = (fieldType === 'dropdown' || fieldType === 'multi_select')
      ? newField.options.split(',').map((o) => o.trim()).filter(Boolean)
      : []
    let config
    if (fieldType === 'calculated') {
      config = { formula: newField.formula.trim() }
    } else if (fieldType === 'cascading_select') {
      // one "Parent: c1, c2" pair per line
      const cascade = newField.cascade.split('\n').map((line) => {
        const [parent, rest] = line.split(':')
        if (!parent || !parent.trim()) return null
        return { parent: parent.trim(), children: (rest || '').split(',').map((c) => c.trim()).filter(Boolean) }
      }).filter(Boolean)
      config = { cascade }
    }
    try {
      await createCustomField(issue.projectId, { name, fieldType, options, config })
      setNewField({ name: '', fieldType: 'text', options: '', formula: '', cascade: '' })
      setShowAddField(false)
      reloadCustomFields()
    } catch {
      // ignore
    }
  }

  async function handleDeleteCustomField(fieldId) {
    const ok = await confirm({
      title: 'Delete custom field?',
      message: 'Deleting this custom field will remove its values across issues in this project.',
      confirmLabel: 'Delete',
      danger: true,
    })
    if (!ok) return
    try {
      await deleteCustomField(fieldId)
      setCustomFields((prev) => prev.filter((f) => f.id !== fieldId))
    } catch {
      // ignore
    }
  }

  function renderCustomFieldEditor(f) {
    switch (f.fieldType) {
      case 'calculated':
        return <span className="id-cf-calculated">{f.value == null || f.value === '' ? '—' : f.value}</span>
      case 'dropdown':
        return (
          <select className="id-inline-select" value={f.value || ''} onChange={(e) => handleSaveCustomField(f.id, e.target.value)}>
            <option value="">—</option>
            {f.options.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        )
      case 'user_picker':
        return (
          <select className="id-inline-select" value={f.value || ''} onChange={(e) => handleSaveCustomField(f.id, e.target.value)}>
            <option value="">—</option>
            {members.map((m) => <option key={m.email} value={m.email}>{m.name || m.email}</option>)}
          </select>
        )
      case 'multi_select':
      case 'labels': {
        const selected = Array.isArray(f.value) ? f.value : []
        const toggle = (opt) => {
          const next = selected.includes(opt) ? selected.filter((x) => x !== opt) : [...selected, opt]
          handleSaveCustomField(f.id, next)
        }
        if (f.fieldType === 'labels') {
          return (
            <div className="id-cf-chips">
              {selected.map((v) => (
                <span key={v} className="id-cf-chip">{v}<button type="button" aria-label={`Remove ${v}`} onClick={() => handleSaveCustomField(f.id, selected.filter((x) => x !== v))}>&times;</button></span>
              ))}
              <input
                className="id-inline-input"
                placeholder="Add label + Enter"
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && e.target.value.trim()) {
                    e.preventDefault()
                    const v = e.target.value.trim()
                    if (!selected.includes(v)) handleSaveCustomField(f.id, [...selected, v])
                    e.target.value = ''
                  }
                }}
              />
            </div>
          )
        }
        return (
          <div className="id-cf-chips">
            {f.options.map((o) => (
              <label key={o} className={`id-cf-chip id-cf-chip-toggle${selected.includes(o) ? ' selected' : ''}`}>
                <input type="checkbox" checked={selected.includes(o)} onChange={() => toggle(o)} />
                {o}
              </label>
            ))}
          </div>
        )
      }
      case 'cascading_select': {
        const val = f.value && typeof f.value === 'object' ? f.value : { parent: '', child: '' }
        const cascade = Array.isArray(f.config?.cascade) ? f.config.cascade : []
        const parentEntry = cascade.find((c) => c.parent === val.parent)
        return (
          <div className="id-cf-cascade">
            <select className="id-inline-select" value={val.parent || ''} onChange={(e) => handleSaveCustomField(f.id, { parent: e.target.value, child: '' })}>
              <option value="">—</option>
              {cascade.map((c) => <option key={c.parent} value={c.parent}>{c.parent}</option>)}
            </select>
            {parentEntry && parentEntry.children.length > 0 && (
              <select className="id-inline-select" value={val.child || ''} onChange={(e) => handleSaveCustomField(f.id, { parent: val.parent, child: e.target.value })}>
                <option value="">—</option>
                {parentEntry.children.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            )}
          </div>
        )
      }
      default:
        return (
          <input
            className="id-inline-input"
            type={f.fieldType === 'number' ? 'number' : f.fieldType === 'date' ? 'date' : 'text'}
            defaultValue={f.value || ''}
            onBlur={(e) => { if (e.target.value !== (f.value || '')) handleSaveCustomField(f.id, e.target.value) }}
          />
        )
    }
  }

  // Issue links
  function reloadLinks() {
    if (!issue?.id) return
    fetchIssueLinks(issue.id)
      .then((data) => setLinks(Array.isArray(data) ? data : []))
      .catch(() => setLinks([]))
  }
  useEffect(() => {
    if (!issue?.id) return
    reloadLinks()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [issue?.id])

  async function handleAddLink() {
    if (!linkTargetId) return
    try {
      const created = await createIssueLink(issue.id, { type: linkType, targetIssueId: Number(linkTargetId) })
      setShowLinkDialog(false)
      setLinkSearch('')
      setLinkTargetId('')
      reloadLinks()
      // JL-300: confirm success — scroll the panel into view + snackbar + row highlight
      showSuccessFeedback(linksPanelRef, 'Issue link added', created?.id ? { kind: 'link', id: created.id } : null)
    } catch {
      // keep dialog open on failure
    }
  }

  async function handleRemoveLink(linkId) {
    try {
      await deleteIssueLink(linkId)
      setLinks((prev) => prev.filter((l) => l.id !== linkId))
    } catch {
      // ignore
    }
  }

  async function handleToggleWatch() {
    if (!issue?.id) return
    try {
      if (isWatching) {
        await unwatchIssue(issue.id)
        setIsWatching(false)
        setWatcherCount((c) => Math.max(0, c - 1))
      } else {
        await watchIssue(issue.id)
        setIsWatching(true)
        setWatcherCount((c) => c + 1)
      }
    } catch {
      // ignore
    }
  }

  // JL-158: clone this issue and navigate to the new one
  async function handleClone() {
    if (!issue?.id || cloning) return
    setCloning(true)
    try {
      const created = await cloneIssue(issue.id)
      if (created?.id) navigate(issueHref(created))
    } catch {
      // ignore — client surfaces API errors via Snackbar
    } finally {
      setCloning(false)
    }
  }

  // JL-228: delete this issue (project Member+ via canDeleteIssue) and navigate back
  async function handleDeleteIssue() {
    if (!issue?.id || deleting) return
    // JL-446: name the TITLE as well as the key. "Delete ECM-7?" asks you to
    // recognise an identifier; "Delete ECM-7 — Update documentation for API v2
    // endpoints?" asks you to recognise the thing itself, which is the check
    // that actually catches a misclick.
    if (!(await confirm({
      title: 'Delete issue?',
      message: `Delete ${issue.key || `IT-${issue.id}`} — "${issue.title}"? This cannot be undone.`,
      confirmLabel: 'Delete',
      danger: true,
    }))) return
    setDeleting(true)
    try {
      await handleDelete(issue.id)
      navigate(issue.projectId ? `/projects/${issue.projectId}` : '/projects')
    } catch {
      // ignore — client surfaces API errors via Snackbar
      setDeleting(false)
    }
  }

  async function handleApprovalAction(decision) {
    if (!issue?.id) return
    try {
      const result = await submitApproval(issue.id, {
        fromStatus: issue.status,
        // JL-360: record the decision against the transition actually being
        // gated, not a hardcoded "Done" — otherwise approvals never line up with
        // the rule the server enforces.
        toStatus: approvalTarget,
        decision,
        comment: '',
      })
      setApprovals((prev) => [result, ...prev])
      reloadApprovalGate()
    } catch (err) {
      // A 403 here means the user lacks the rule's approver_role (or reported the
      // issue). client.js already raises a Snackbar for 403s.
      if (err?.status !== 403) setApprovalGate((prev) => prev)
    }
  }

  // JL-360: a gated transition is refused with 409 by the server. Catch it so the
  // user sees why instead of an unhandled rejection, and refresh the gate panel.
  async function handleStatusSelect(nextStatus) {
    try {
      await handleMove(issue.id, nextStatus)
      setApprovalGate(null)
    } catch (err) {
      // JL-489: e.g. "Set a Fix Version before moving this work item to Release"
      if (err?.status === 400) {
        setSuccessToast({ open: true, message: err.message, severity: 'error' })
      }
      if (err?.status === 409) {
        setApprovalTarget(nextStatus)
        setSuccessToast({ open: true, message: err.message, severity: 'error' })
        if (err?.data?.approval) {
          setApprovalGate({ required: true, ...err.data.approval, satisfied: false })
        }
      }
    }
  }

  // JL-489: after a Pass/Fail, re-read the issue (status, Fix Version), the list
  // copy that overlays it, and the comments (the verdict is recorded there).
  async function handleReleaseVerdict(result) {
    const fresh = await fetchIssueById(issue.id).catch(() => null)
    if (fresh) setFetchedIssue(fresh)
    try { await reloadIssues?.() } catch { /* the list refresh is best effort */ }
    fetchComments(issue.id).then((data) => setComments(Array.isArray(data) ? data : [])).catch(() => {})
    setSuccessToast({
      open: true,
      message: result?.verdict === 'pass' ? 'Verified: moved to Done' : `Failed: moved back to ${result?.status}`,
    })
  }

  if (!issue) return <section className="page">Issue not found.</section>

  const priorityMeta = PRIORITY_ICON[issue.priority] || PRIORITY_ICON.Medium
  const sprint = sprints.find((s) => s.id === issue.sprintId)

  // Build activity entries by type
  const commentEntries = comments.map((c) => ({
    id: c.id,
    type: 'comment',
    author: c.author,
    text: c.text,
    reactions: Array.isArray(c.reactions) ? c.reactions : [],
    time: c.created_at ? new Date(c.created_at).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Just now',
    sortKey: c.created_at ? new Date(c.created_at).getTime() : 0,
    edited: Boolean(c.edited_at),
    canModify: isAdmin || c.author === currentUserName || c.author === authUser?.email,
  }))

  const historyEntries = [...changeHistory]

  const workLogEntries = workLogs.map((w) => ({ ...w, type: 'worklog' }))

  // Filter by active tab (JL-217: comparator respects the newest/oldest sort toggle)
  const byActivitySort = (a, b) => activitySortOrder === 'oldest'
    ? (a.sortKey || 0) - (b.sortKey || 0)
    : (b.sortKey || 0) - (a.sortKey || 0)
  const allEntries = [...commentEntries, ...historyEntries, ...workLogEntries].sort(byActivitySort)
  const visibleEntries =
    activityTab === 'All' ? allEntries
    : activityTab === 'Comments' ? [...commentEntries].sort(byActivitySort)
    : activityTab === 'History' ? [...historyEntries].sort(byActivitySort)
    : activityTab === 'Work log' ? [...workLogEntries].sort(byActivitySort)
    : allEntries

  // JL-217: flip sort order and persist the choice
  function toggleActivitySortOrder() {
    setActivitySortOrder((prev) => {
      const next = prev === 'newest' ? 'oldest' : 'newest'
      try { localStorage.setItem('activitySortOrder', next) } catch { /* ignore storage errors */ }
      return next
    })
  }

  async function handleAddComment() {
    if (!commentText.trim()) return
    try {
      const saved = await createComment(issue.id, { author: currentUserName, text: commentText.trim() })
      setComments((current) => [saved, ...current])
      setCommentText('')
    } catch {
      // keep text so user can retry
    }
  }

  // JL-139: toggle an emoji reaction on a comment and sync the returned summary
  async function handleReact(commentId, emoji) {
    try {
      const { reactions } = await addReaction(commentId, emoji)
      setComments((current) => current.map((c) => (c.id === commentId ? { ...c, reactions } : c)))
    } catch {
      // ignore reaction failure
    }
  }

  function startEditComment(entry) {
    setEditingCommentId(entry.id)
    setEditingCommentText(entry.text)
  }

  function cancelEditComment() {
    setEditingCommentId(null)
    setEditingCommentText('')
  }

  async function handleSaveEditComment(commentId) {
    const trimmed = editingCommentText.trim()
    if (!trimmed) return
    try {
      const updated = await updateComment(issue.id, commentId, { text: trimmed })
      setComments((current) => current.map((c) => (c.id === commentId ? updated : c)))
      cancelEditComment()
    } catch {
      // keep edit form open on failure
    }
  }

  async function handleDeleteComment(commentId) {
    if (!(await confirm({
      title: 'Delete comment?',
      message: 'Delete this comment? This cannot be undone.',
      confirmLabel: 'Delete',
      danger: true,
    }))) return
    try {
      await deleteComment(issue.id, commentId)
      setComments((current) => current.filter((c) => c.id !== commentId))
      if (editingCommentId === commentId) cancelEditComment()
    } catch {
      // ignore; comment stays
    }
  }

  async function handleAddWorkLog() {
    if (!workLogTime.trim()) return
    try {
      await logWork(issue.id, { timeSpent: workLogTime.trim(), description: workLogDesc.trim() })
      setWorkLogTime('')
      setWorkLogDesc('')
      setShowWorkLogForm(false)
      reloadWorklogs()
    } catch {
      // keep form open on failure (e.g. unparseable time)
    }
  }

  function startEditDesc() {
    setEditDesc(issue.description || '')
    setIsEditing(true)
  }

  // JL-135: persist the WYSIWYG (HTML) description via handleUpdate.
  // Backend still extracts @mentions from the saved text (JL-166).
  async function saveDesc() {
    const next = isEmptyDoc(editDesc) ? '' : sanitizeHtml(editDesc)
    if (next !== (issue.description || '')) {
      await handleUpdate(issue.id, { description: next })
    }
    setIsEditing(false)
  }

  function openField(field) {
    setEditingField(field)
  }

  function closeField() {
    setEditingField(null)
  }

  // JL-77: persist expanded fields on inline-edit close.
  // JL-354: these six savers called addHistoryEntry(), a client-side helper that
  // JL-82 deleted when history moved server-side — so every successful save threw
  // a ReferenceError before reaching closeField(), leaving the editor stuck open
  // and the History panel stale. They now reloadHistory() like the other savers.
  async function saveDueDate() {
    const prev = toDateInput(issue.dueDate)
    const next = dueDate || ''
    if (prev !== next) {
      await handleUpdate(issue.id, { dueDate: next || null })
      reloadHistory()
    }
    closeField()
  }
  // JL-126: persist story points on inline-edit close
  async function saveStoryPoints() {
    const prev = toStoryPointsInput(issue.storyPoints)
    const raw = storyPoints.trim()
    if (raw !== prev) {
      const next = raw === '' ? null : Number(raw)
      if (next !== null && (!Number.isFinite(next) || next < 0)) { closeField(); return }
      await handleUpdate(issue.id, { storyPoints: next })
      reloadHistory()
    }
    closeField()
  }
  async function saveStartDate() {
    const prev = toDateInput(issue.startDate)
    const next = startDate || ''
    if (prev !== next) {
      await handleUpdate(issue.id, { startDate: next || null })
      reloadHistory()
    }
    closeField()
  }
  async function saveEnvironment() {
    const prev = issue.environment || ''
    const next = environment.trim()
    if (prev !== next) {
      await handleUpdate(issue.id, { environment: next || null })
      reloadHistory()
    }
    closeField()
  }
  async function saveResolution() {
    const prev = issue.resolution || ''
    const next = resolution.trim()
    if (prev !== next) {
      await handleUpdate(issue.id, { resolution: next || null })
      reloadHistory()
    }
    closeField()
  }
  async function saveComponents() {
    const prev = issue.components || ''
    const next = components.trim()
    if (prev !== next) {
      await handleUpdate(issue.id, { components: next || null })
      reloadHistory()
    }
    closeField()
  }

  /* ---- JL-354: inline-edit cancel handlers ----------------------------------
     The ✕ button used to run the same persisting handler as ✓, so there was no
     way to abandon a sidebar edit: the input's onChange had already written the
     draft into state and closing committed it (plus an issue-history entry).
     Each handler below re-seeds its draft from the SAME source the load effect
     uses — so reopening the field shows the persisted value, not the abandoned
     draft — and then closes without touching the API. */
  function cancelStartDate() { setStartDate(toDateInput(issue.startDate)); closeField() }
  function cancelDueDate() { setDueDate(toDateInput(issue.dueDate)); closeField() }
  // Estimate is seeded from the worklog summary (timeSummary), NOT from `issue` —
  // the issue object carries no estimate text, so resetting from it would blank the field.
  function cancelEstimate() { setEstimateInput(timeSummary.estimateText || ''); closeField() }
  // Story points are nullable numbers shown in a text input — reuse the seed helper.
  function cancelStoryPoints() { setStoryPoints(toStoryPointsInput(issue.storyPoints)); closeField() }
  function cancelEnvironment() { setEnvironment(issue.environment || ''); closeField() }
  function cancelResolution() { setResolution(issue.resolution || ''); closeField() }
  function cancelComponents() { setComponents(issue.components || ''); closeField() }
  // Labels persist on every toggle/add, so the only uncommitted draft is the text
  // typed into the add box — discard it rather than leaving it for the next open.
  function cancelLabels() { setLabelInput(''); closeField() }

  async function onChangeAssignee(e) {
    const prev = issue.assignee || 'Unassigned'
    const next = e.target.value || 'Unassigned'
    await handleUpdate(issue.id, { assignee: e.target.value })
    if (prev !== next) reloadHistory()
    closeField()
  }

  // JL-162: one-click "Assign to me" shortcut next to the Assignee field
  async function onAssignToMe() {
    const prev = issue.assignee || 'Unassigned'
    if (prev === currentUserName) return
    await handleUpdate(issue.id, { assignee: currentUserName })
    reloadHistory()
  }

  async function onChangePriority(e) {
    const prev = issue.priority
    const next = e.target.value
    await handleUpdate(issue.id, { priority: next })
    if (prev !== next) reloadHistory()
    closeField()
  }

  async function onChangeType(e) {
    const prev = issue.issueType
    const next = e.target.value
    await handleUpdate(issue.id, { issueType: next })
    if (prev !== next) reloadHistory()
    closeField()
  }

  async function onChangeSprint(e) {
    const val = e.target.value
    const prevName = sprint ? sprint.name : 'None'
    await handleUpdate(issue.id, { sprintId: val === '' ? null : Number(val) })
    const nextSprint = sprints.find((s) => s.id === Number(val))
    const nextName = nextSprint ? nextSprint.name : 'None'
    if (prevName !== nextName) reloadHistory()
    closeField()
  }

  async function persistLabels(nextLabels) {
    const prev = labels
    setLabels(nextLabels) // optimistic
    try {
      const saved = await setIssueLabels(issue.id, nextLabels.map((l) => l.id))
      setLabels(Array.isArray(saved) ? saved : nextLabels)
    } catch {
      setLabels(prev) // rollback
    }
  }

  async function addLabel() {
    const trimmed = labelInput.trim()
    if (!trimmed) return
    setLabelInput('')
    // Find an existing catalog label (case-insensitive) or create one inline
    let label = projectLabels.find((l) => l.name.toLowerCase() === trimmed.toLowerCase())
    if (!label) {
      try {
        label = await createLabel(issue.projectId, { name: trimmed, color: '#42526E' })
        setProjectLabels((prev) => [...prev, label].sort((a, b) => a.name.localeCompare(b.name)))
      } catch {
        return
      }
    }
    if (!labels.some((l) => l.id === label.id)) {
      persistLabels([...labels, label])
    }
  }

  function toggleLabel(label) {
    if (labels.some((l) => l.id === label.id)) {
      persistLabels(labels.filter((l) => l.id !== label.id))
    } else {
      persistLabels([...labels, label])
    }
  }

  function removeLabel(label) {
    persistLabels(labels.filter((l) => l.id !== label.id))
  }

  // JL-199: reflect an inline catalog rename/recolor in the catalog + assigned chips
  function handleCatalogLabelUpdated(updated) {
    if (!updated?.id) return
    setProjectLabels((prev) =>
      prev
        .map((l) => (l.id === updated.id ? { ...l, name: updated.name, color: updated.color } : l))
        .sort((a, b) => a.name.localeCompare(b.name)),
    )
    setLabels((prev) => prev.map((l) => (l.id === updated.id ? { ...l, name: updated.name, color: updated.color } : l)))
  }

  async function persistComponents(nextComponents) {
    const prev = issueComponents
    setIssueComponents(nextComponents) // optimistic
    try {
      const saved = await setIssueComponents(issue.id, nextComponents.map((c) => c.id))
      setIssueComponents(Array.isArray(saved) ? saved : nextComponents)
    } catch {
      setIssueComponents(prev) // rollback
    }
  }

  function toggleComponent(component) {
    if (issueComponents.some((c) => c.id === component.id)) {
      persistComponents(issueComponents.filter((c) => c.id !== component.id))
    } else {
      persistComponents([...issueComponents, component])
    }
  }

  function removeComponent(component) {
    persistComponents(issueComponents.filter((c) => c.id !== component.id))
  }

  // JL-112: persist fix/affects versions (replace-all on the backend).
  async function persistVersions(nextFix, nextAffects) {
    const prevFix = fixVersions
    const prevAffects = affectsVersions
    setFixVersions(nextFix) // optimistic
    setAffectsVersions(nextAffects)
    try {
      await setIssueVersions(issue.id, {
        fix: nextFix.map((v) => v.id),
        affects: nextAffects.map((v) => v.id),
      })
    } catch {
      setFixVersions(prevFix) // rollback
      setAffectsVersions(prevAffects)
    }
  }

  function toggleFixVersion(release) {
    const exists = fixVersions.some((v) => v.id === release.id)
    const next = exists ? fixVersions.filter((v) => v.id !== release.id) : [...fixVersions, release]
    persistVersions(next, affectsVersions)
  }

  function toggleAffectsVersion(release) {
    const exists = affectsVersions.some((v) => v.id === release.id)
    const next = exists ? affectsVersions.filter((v) => v.id !== release.id) : [...affectsVersions, release]
    persistVersions(fixVersions, next)
  }

  // JL-153: build a print-optimized HTML view of this issue and open the browser print dialog.
  function handlePrintIssue() {
    const html = buildIssuePrintHtml(issue, {
      projectName,
      labels,
      generatedAt: new Date().toLocaleString(),
    })
    openPrintWindow(html)
  }

  return (
    <section className="page issue-detail-page">
      {/* JL-284: hide the click-to-edit pencil affordance on read-only sidebar fields */}
      <style>{`.id-inline-display--readonly{cursor:default}.id-inline-display--readonly .id-edit-pencil{display:none}`}</style>
      {/* ---- Breadcrumb bar ---- */}
      <div className="id-breadcrumb-bar">
        <nav className="id-breadcrumbs">
          <button type="button" className="id-breadcrumb-link" onClick={() => navigate('/projects')}>Projects</button>
          <span className="id-breadcrumb-sep">/</span>
          <button type="button" className="id-breadcrumb-link" onClick={() => navigate(issue.projectId ? `/projects/${issue.projectId}` : '/projects')}>{projectName || 'Project'}</button>
          <span className="id-breadcrumb-sep">/</span>
          {/* JL-321 / JL-149: the parent crumb, like Atlassian
              (Projects / Project / PARENT-KEY / THIS-KEY).

              "Parent" means two different columns depending on the issue type,
              which is why this used to show for sub-tasks only:
                • a Sub-task's parent is parent_id (its Story/Task/Bug)
                • a Story/Task/Bug's parent is epic_id (its Epic)
              An Epic has neither, and cannot be given one — validateEpicRef on
              the server rejects "An Epic cannot belong to another Epic" — so it
              gets no crumb and no add-parent affordance. */}
          {parentCrumb && (
            <>
              <button
                type="button"
                className="id-breadcrumb-link"
                // JL-148: the crumb already SHOWED the key; only its link still
                // used the id, so clicking a crumb reading "JL-40" navigated to
                // /issues/318.
                onClick={() => navigate(issueHref(parentCrumb))}
              >
                {parentCrumb.key || `#${parentCrumb.id}`}
              </button>
              <span className="id-breadcrumb-sep">/</span>
            </>
          )}

          {/* JL-149: nothing to show a parent for, but one could be set. */}
          {!parentCrumb && canHaveParent && canEditIssue && (
            <>
              <span className="id-parent-picker-wrap">
                <button
                  type="button"
                  className="id-breadcrumb-add-parent"
                  aria-haspopup="listbox"
                  aria-expanded={addingParent}
                  onClick={() => { setParentQuery(''); setAddingParent((v) => !v) }}
                  title="Attach this issue to an Epic"
                >
                  + Add parent
                </button>

                {/* Always openable. It was previously disabled when the project
                    had no Epic, which hid the reason behind a tooltip nobody
                    hovers — and Atlassian opens its picker regardless, showing
                    the empty state inside. An affordance that explains itself
                    when opened beats one that refuses to open. */}
                {addingParent && (
                  <div
                    className="id-parent-picker"
                    role="dialog"
                    aria-label="Attach to an Epic"
                    onKeyDown={(e) => { if (e.key === 'Escape') setAddingParent(false) }}
                  >
                    <input
                      className="id-parent-picker-search"
                      type="text"
                      autoFocus
                      placeholder="Search Epics…"
                      value={parentQuery}
                      onChange={(e) => setParentQuery(e.target.value)}
                    />
                    <ul className="id-parent-picker-list" role="listbox">
                      {parentCandidates.length === 0 && (
                        <li className="id-parent-picker-empty">
                          {parentQuery.trim()
                            ? `No Epic matches "${parentQuery}".`
                            : 'No Epics in this project yet. Type a name to create one.'}
                        </li>
                      )}
                      {parentCandidates.map((ep) => (
                        <li key={ep.id}>
                          <button
                            type="button"
                            role="option"
                            aria-selected="false"
                            className="id-parent-picker-option"
                            onClick={async () => {
                              await setParentEpic(ep.id)
                              setAddingParent(false)
                            }}
                          >
                            <span className="id-parent-picker-key">{ep.key}</span>
                            <span className="id-parent-picker-title">{ep.title}</span>
                          </button>
                        </li>
                      ))}

                      {/* Offered whenever a name has been typed — including
                          alongside partial matches, because "Platform" matching
                          an old Epic should not stop you making a new one. */}
                      {canCreateIssue && parentQuery.trim() && (
                        <li>
                          <button
                            type="button"
                            className="id-parent-picker-create"
                            disabled={creatingParent}
                            onClick={createParentEpic}
                          >
                            {creatingParent
                              ? 'Creating…'
                              : <>+ Create Epic <span className="id-parent-picker-new">“{parentQuery.trim()}”</span></>}
                          </button>
                        </li>
                      )}
                    </ul>
                  </div>
                )}
              </span>
              <span className="id-breadcrumb-sep">/</span>
            </>
          )}

          {/* JL-149: the current crumb is a real link. It points at this same
              issue, which Atlassian does too — it is what makes the key
              right-clickable, middle-clickable and copyable as a URL rather
              than being inert text that happens to look like an identifier. */}
          <Link className="id-breadcrumb-current" to={issueHref(issue)}>
            {issue.key || `IT-${issue.id}`}
          </Link>
        </nav>
        <div className="id-top-actions">
          <Button size="small" variant="outlined" startIcon={<PrintIcon />} onClick={handlePrintIssue}>
            Export PDF
          </Button>
          {/* JL-446: Watch and Vote live here now, as icon + count. They report
              ambient state rather than being actions you take on the issue, and
              as labelled buttons they were two of the eight controls pushing the
              action row onto a second line. Behaviour is unchanged — same
              handlers, same counts, same toggle. */}
          <button
            className={`id-header-toggle${isWatching ? ' id-header-toggle--active' : ''}`}
            type="button"
            onClick={handleToggleWatch}
            aria-pressed={isWatching}
            title={isWatching ? 'Stop watching this issue' : 'Watch this issue'}
            aria-label={`${isWatching ? 'Watching' : 'Watch'}, ${watcherCount} watcher${watcherCount === 1 ? '' : 's'}`}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
            {watcherCount}
          </button>
          <VoteButton issueId={issue.id} compact />
          {viewers.length > 0 && (
            <div className="id-presence" title={`${viewers.map((v) => v.email).filter(Boolean).join(', ')} viewing`}>
              <div className="id-presence-avatars">
                {viewers.slice(0, 4).map((v, i) => (
                  <span key={v.email || v.id || i} className="id-presence-avatar" style={{ zIndex: 10 - i, ...avatarStyle(v) }}>
                    {String(v.email || 'U').slice(0, 2).toUpperCase()}
                  </span>
                ))}
              </div>
              <span className="id-presence-label">
                {viewers.length} {viewers.length === 1 ? 'person' : 'people'} viewing
              </span>
            </div>
          )}
        </div>
      </div>

      {/* ---- Main grid ---- */}
      <div className="id-layout">
        {/* ======== LEFT ======== */}
        {/* JL-216 — drop zone: dropping files anywhere on the detail pane attaches them */}
        <div
          className={`id-main${isAttachDragging ? ' id-main--dragging' : ''}`}
          {...(canAddAttachment ? attachDropZoneProps : {})}
        >
          {isAttachDragging && (
            <div className="id-dropzone-overlay" aria-hidden="true">
              <div className="id-dropzone-overlay-inner">
                <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
                <span>Drop files to attach</span>
              </div>
            </div>
          )}
          <div className="id-type-row">
            <IssueTypeIcon type={issue.issueType} />
            {/* JL-321: the issue key is a link to the issue (like Atlassian). */}
            <a
              className="id-issue-key"
              href={issueHref(issue)}
              onClick={(e) => { e.preventDefault(); navigate(issueHref(issue)) }}
              title="Open this issue"
            >
              {issue.key || `IT-${issue.id}`}
            </a>
            <CopyIssueLinkButton issueId={issueRefOf(issue)} />
          </div>

          <h1 className="id-title">{issue.title}</h1>

          <div className="id-quick-actions">
            {/* JL-284: attach controls gated by canAddAttachment (Viewers hidden) */}
            {canAddAttachment && (
              <>
                <button className="id-quick-btn" type="button" onClick={() => fileInputRef.current?.click()} disabled={attachUploading}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                  {attachUploading ? 'Uploading…' : 'Attach'}
                </button>
                <input ref={fileInputRef} type="file" multiple style={{ display: 'none' }} onChange={handleFilesSelected} />
              </>
            )}
            {/* JL-284: create sub-task gated by canCreateIssue */}
            {canCreateIssue && (
              <button className="id-quick-btn" type="button" onClick={() => { if (!issue.parentId) setShowSubtaskForm(true) }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="8" y1="12" x2="16" y2="12"/></svg>
                Create subtask
              </button>
            )}
            {/* JL-284: link issue gated by canLinkIssues */}
            {canLinkIssues && (
              <button className="id-quick-btn" type="button" onClick={() => setShowLinkDialog((v) => !v)}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
                Link issue
              </button>
            )}
            {/* JL-446: Clone and Delete moved into the overflow menu below, and
                Watch/Vote moved to the header beside Export PDF. The row carried
                eight labelled buttons and wrapped onto two lines at 1280px
                before any content appeared. What is left is the three actions
                you actually take on an issue from here. */}
            {(canCreateIssue || canDeleteIssue) && (
              <>
                <button
                  className="id-quick-btn"
                  type="button"
                  onClick={(e) => setMoreAnchor(e.currentTarget)}
                  aria-label="More actions"
                  aria-haspopup="menu"
                  aria-expanded={Boolean(moreAnchor)}
                  title="More actions"
                >
                  <MoreHorizIcon fontSize="small" />
                </button>
                <Menu
                  anchorEl={moreAnchor}
                  open={Boolean(moreAnchor)}
                  onClose={closeMore}
                  anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                  transformOrigin={{ vertical: 'top', horizontal: 'right' }}
                >
                  {canCreateIssue && (
                    <MenuItem
                      onClick={() => { closeMore(); handleClone() }}
                      disabled={cloning}
                    >
                      <ListItemIcon><ContentCopyIcon fontSize="small" /></ListItemIcon>
                      {cloning ? 'Cloning…' : 'Clone'}
                    </MenuItem>
                  )}
                  {/* JL-228: delete stays gated on canDeleteIssue — Viewers never see it. */}
                  {canDeleteIssue && (
                    <MenuItem
                      onClick={() => { closeMore(); handleDeleteIssue() }}
                      disabled={deleting}
                      sx={{ color: 'var(--jira-danger-text)' }}
                    >
                      <ListItemIcon><DeleteOutlineIcon fontSize="small" sx={{ color: 'var(--jira-danger-text)' }} /></ListItemIcon>
                      {deleting ? 'Deleting…' : 'Delete'}
                    </MenuItem>
                  )}
                </Menu>
              </>
            )}
          </div>

          {/* Description */}
          <div className="id-section">
            <h3 className="id-section-title">Description</h3>
            {isEditing && canEditIssue ? (
              <div className="id-desc-edit">
                <Suspense fallback={<div className="id-desc-loading">Loading editor…</div>}>
                  <TipTapEditor value={editDesc} onChange={setEditDesc} placeholder="Add a description… Type / for blocks" autoFocus />
                </Suspense>
                <div className="id-desc-edit-actions">
                  <button className="btn btn-primary btn-sm" type="button" onClick={saveDesc}>Save</button>
                  <button className="btn btn-ghost btn-sm" type="button" onClick={() => setIsEditing(false)}>Cancel</button>
                </div>
              </div>
            ) : (
              // JL-284: click-to-edit only for canEditIssue; Viewers get a plain read-only view
              <div className="id-description" onClick={canEditIssue ? startEditDesc : undefined} title={canEditIssue ? 'Click to edit' : undefined}>
                {issue.description ? (
                  looksLikeHtml(issue.description) ? (
                    <div className="id-desc-rendered" dangerouslySetInnerHTML={{ __html: sanitizeHtml(issue.description) }} />
                  ) : (
                    <p>{issue.description}</p>
                  )
                ) : (
                  <p className="id-placeholder">Add a description...</p>
                )}
              </div>
            )}
          </div>

          {attachments.length > 0 && (
            <div className="id-section">
              <h3 className="id-section-title">Attachments ({attachments.length})</h3>
              <div className="id-attach-grid">
                {attachments.map((a) => (
                  <div key={a.id} className="id-attach-card">
                    <button type="button" className="id-attach-open" onClick={() => downloadAttachment(a)} title={`Download ${a.filename}`}>
                      <span className="id-attach-icon">{a.isImage ? '🖼️' : '📄'}</span>
                      <span className="id-attach-name">{a.filename}</span>
                      <span className="id-attach-size">{a.size != null ? `${Math.max(1, Math.round(a.size / 1024))} KB` : ''}</span>
                    </button>
                    {/* JL-284: attachment delete gated by canAddAttachment */}
                    {canAddAttachment && (
                      <button type="button" className="id-attach-delete" onClick={() => handleDeleteAttachment(a.id)} aria-label="Delete attachment">&times;</button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {!issue.parentId && (
          <div
            className={`id-section${subtasks.length === 0 ? ' id-section--empty' : ''}`}
            ref={subtaskPanelRef}
          >
            <div className="id-subtask-header">
              <h3 className="id-section-title">Child issues</h3>
              {subtaskProgress.total > 0 && (
                <div className="id-subtask-progress">
                  <div className="id-subtask-bar"><div className="id-subtask-bar-fill" style={{ width: `${subtaskProgress.percent}%` }} /></div>
                  <span className="id-subtask-progress-label">{subtaskProgress.done} / {subtaskProgress.total} done</span>
                </div>
              )}
            </div>
            {subtasks.length === 0 ? null : (
              <ul className="id-subtask-list">
                {subtasks.map((st) => (
                  <li key={st.id} className={`id-subtask-row${highlightedRow?.kind === 'subtask' && highlightedRow.id === st.id ? ' id-row-flash' : ''}`} onClick={() => navigate(issueHref(st))}>
                    <span className="id-subtask-key">{st.key}</span>
                    <span className="id-subtask-title">{st.title}</span>
                    <span className={`id-subtask-status id-subtask-status--${String(st.status).toLowerCase().replace(/\s+/g, '-')}`}>{st.status}</span>
                  </li>
                ))}
              </ul>
            )}
            {/* JL-284: sub-task creation gated by canCreateIssue (Viewers see the list only) */}
            {canCreateIssue && (showSubtaskForm ? (
              <div className="id-subtask-form">
                <input className="id-inline-input" value={subtaskTitle} autoFocus placeholder="Sub-task summary"
                  onChange={(e) => setSubtaskTitle(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAddSubtask() } else if (e.key === 'Escape') { setShowSubtaskForm(false); setSubtaskTitle('') } }} />
                <button className="btn btn-primary btn-sm" type="button" onClick={handleAddSubtask}>Add</button>
                <button className="btn btn-ghost btn-sm" type="button" onClick={() => { setShowSubtaskForm(false); setSubtaskTitle('') }}>Cancel</button>
              </div>
            ) : (
              <button className="id-subtask-add-btn" type="button" onClick={() => setShowSubtaskForm(true)}>+ Add sub-task</button>
            ))}
          </div>
          )}

          {/* JL-76: Epic-progress panel — only when this issue is an Epic */}
          {issue.issueType === 'Epic' && (
          <div className="id-section">
            <div className="id-subtask-header">
              <h3 className="id-section-title">Epic progress</h3>
              {epicRollup.total > 0 && (
                <div className="id-subtask-progress">
                  <div className="id-subtask-bar"><div className="id-subtask-bar-fill" style={{ width: `${epicRollup.percent}%` }} /></div>
                  <span className="id-subtask-progress-label">{epicRollup.done} / {epicRollup.total} done ({epicRollup.percent}%)</span>
                </div>
              )}
            </div>
            {epicChildren.length === 0 ? (
              <p className="id-empty-text">No issues in this epic yet. Assign issues to this epic from their Epic field.</p>
            ) : (
              <ul className="id-subtask-list">
                {epicChildren.map((ch) => (
                  <li key={ch.id} className="id-subtask-row" onClick={() => navigate(issueHref(ch))}>
                    <span className="id-subtask-key">{ch.key}</span>
                    <span className="id-subtask-title">{ch.title}</span>
                    <span className={`id-subtask-status id-subtask-status--${String(ch.status).toLowerCase().replace(/\s+/g, '-')}`}>{ch.status}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          )}

          {/* JL-135: documentation linked to this issue. JL-136 made linking
              bidirectional in the data; this is the half a reader notices.
              Renders nothing when there are no links, so an issue in a team
              that does not use the wiki is unaffected. */}
          <LinkedPages issueId={issue?.id} />

          <div
            className={`id-section${links.length === 0 && !showLinkDialog ? ' id-section--empty' : ''}`}
            ref={linksPanelRef}
          >
            <div className="id-subtask-header">
              <h3 className="id-section-title">Linked issues</h3>
              {/* JL-284: add-link gated by canLinkIssues */}
              {canLinkIssues && (
                <button className="id-subtask-add-btn" type="button" onClick={() => setShowLinkDialog(true)}>+ Add link</button>
              )}
            </div>
            {canLinkIssues && showLinkDialog && (
              <div className="id-link-dialog">
                <select className="id-inline-select" value={linkType} onChange={(e) => setLinkType(e.target.value)}>
                  {LINK_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
                <input className="id-inline-input" placeholder="Search issue by key or title..." value={linkSearch} onChange={(e) => setLinkSearch(e.target.value)} />
                <select className="id-inline-select" value={linkTargetId} onChange={(e) => setLinkTargetId(e.target.value)}>
                  <option value="">Select issue…</option>
                  {issues
                    .filter((it) => it.id !== issue.id)
                    .filter((it) => {
                      const q = linkSearch.trim().toLowerCase()
                      if (!q) return true
                      return String(it.key || '').toLowerCase().includes(q) || String(it.title || '').toLowerCase().includes(q)
                    })
                    .slice(0, 50)
                    .map((it) => <option key={it.id} value={it.id}>{it.key} — {it.title}</option>)}
                </select>
                <div className="id-link-dialog-actions">
                  <button className="btn btn-primary btn-sm" type="button" onClick={handleAddLink} disabled={!linkTargetId}>Link</button>
                  <button className="btn btn-ghost btn-sm" type="button" onClick={() => { setShowLinkDialog(false); setLinkSearch(''); setLinkTargetId('') }}>Cancel</button>
                </div>
              </div>
            )}
            {links.length === 0 ? null : (
              <ul className="id-subtask-list">
                {links.map((l) => (
                  <li key={l.id} className={`id-subtask-row${highlightedRow?.kind === 'link' && highlightedRow.id === l.id ? ' id-row-flash' : ''}`}>
                    <span className="id-link-type">{l.type}</span>
                    <span className="id-subtask-key" onClick={() => navigate(issueHref(l.issue))} style={{ cursor: 'pointer' }}>{l.issue.key}</span>
                    <span className="id-subtask-title" onClick={() => navigate(issueHref(l.issue))} style={{ cursor: 'pointer' }}>{l.issue.title}</span>
                    <span className={`id-subtask-status id-subtask-status--${String(l.issue.status).toLowerCase().replace(/\s+/g, '-')}`}>{l.issue.status}</span>
                    {/* JL-284: remove-link gated by canLinkIssues */}
                    {canLinkIssues && (
                      <button type="button" className="id-attach-delete" onClick={() => handleRemoveLink(l.id)} aria-label="Remove link">&times;</button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Activity */}
          <div className="id-section">
            <button type="button" className="id-section-title id-section-title--collapsible" onClick={() => setActivityOpen((v) => !v)}>
              Activity
              <svg className={`id-collapse-chevron${activityOpen ? '' : ' id-collapse-chevron--closed'}`} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
            </button>
            {activityOpen && <>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <div className="id-activity-tabs">
                {['All', 'Comments', 'History', 'Work log'].map((tab) => (
                  <button key={tab} type="button" className={`id-activity-tab${activityTab === tab ? ' active' : ''}`} onClick={() => setActivityTab(tab)}>
                    {tab}
                    {tab === 'Comments' && commentEntries.length > 0 && <span className="id-tab-count">{commentEntries.length}</span>}
                    {tab === 'History' && historyEntries.length > 0 && <span className="id-tab-count">{historyEntries.length}</span>}
                    {tab === 'Work log' && workLogEntries.length > 0 && <span className="id-tab-count">{workLogEntries.length}</span>}
                  </button>
                ))}
              </div>
              {/* JL-217: newest/oldest sort toggle */}
              <Tooltip title={activitySortOrder === 'newest' ? 'Newest first — click to show oldest first' : 'Oldest first — click to show newest first'}>
                <IconButton
                  size="small"
                  onClick={toggleActivitySortOrder}
                  aria-label={activitySortOrder === 'newest' ? 'Sorted newest first — switch to oldest first' : 'Sorted oldest first — switch to newest first'}
                >
                  <SwapVertIcon fontSize="small" />
                </IconButton>
              </Tooltip>
            </div>

            {/* Comment input — show on All or Comments tab (JL-284: canAddComment gates composer) */}
            {canAddComment && (activityTab === 'All' || activityTab === 'Comments') && (
              <div className="id-comment-input">
                <span className="id-comment-avatar id-comment-avatar--me" style={currentUserAvatarStyle}>{currentUserInitials}</span>
                <div className="id-comment-box">
                  <span className="id-comment-user-name">{currentUserName}</span>
                  <MentionInput rows={2} value={commentText} onChange={setCommentText} placeholder="Add a comment... Use @email to mention someone" className="id-comment-textarea" />
                  {commentText.trim() && (
                    <div className="id-comment-actions">
                      <button className="btn btn-primary btn-sm" type="button" onClick={handleAddComment}>Save</button>
                      <button className="btn btn-ghost btn-sm" type="button" onClick={() => setCommentText('')}>Cancel</button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Work log input — show on Work log tab */}
            {activityTab === 'Work log' && (
              <div className="id-worklog-area">
                <div className="id-time-summary">
                  <div className="id-time-bar"><div className="id-time-bar-fill" style={{ width: `${timeSummary.percent ?? 0}%` }} /></div>
                  <div className="id-time-stats">
                    <span><strong>{timeSummary.spentText || '0m'}</strong> logged</span>
                    <span>{timeSummary.remainingText != null ? `${timeSummary.remainingText} remaining` : 'No estimate'}</span>
                    <span>{timeSummary.estimateText ? `${timeSummary.estimateText} estimated` : ''}</span>
                  </div>
                </div>
                {/* JL-284: logging work gated by canLogWork (Viewers see the summary only) */}
                {canLogWork && (!showWorkLogForm ? (
                  <button className="id-worklog-add-btn" type="button" onClick={() => setShowWorkLogForm(true)}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                    Log work
                  </button>
                ) : (
                  <div className="id-worklog-form">
                    <div className="id-worklog-form-row">
                      <label>Time spent</label>
                      <input className="id-inline-input" value={workLogTime} onChange={(e) => setWorkLogTime(e.target.value)} placeholder="e.g. 2h 30m" autoFocus />
                    </div>
                    <div className="id-worklog-form-row">
                      <label>Description</label>
                      <input className="id-inline-input" value={workLogDesc} onChange={(e) => setWorkLogDesc(e.target.value)} placeholder="What did you work on?" />
                    </div>
                    <div className="id-worklog-form-actions">
                      <button className="btn btn-primary btn-sm" type="button" onClick={handleAddWorkLog}>Log</button>
                      <button className="btn btn-ghost btn-sm" type="button" onClick={() => { setShowWorkLogForm(false); setWorkLogTime(''); setWorkLogDesc('') }}>Cancel</button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Activity feed */}
            <div className="id-activity-feed">
              {visibleEntries.length === 0 && (
                <p className="id-empty-text">
                  {activityTab === 'Comments' ? 'No comments yet.' : activityTab === 'History' ? 'No changes recorded.' : activityTab === 'Work log' ? 'No work logged.' : 'No activity yet.'}
                </p>
              )}
              {visibleEntries.map((entry) => (
                <div key={entry.id} className={`id-activity-item id-activity-item--${entry.type}`}>
                  <span className={`id-comment-avatar${entry.author === currentUserName ? ' id-comment-avatar--me' : ''}`} style={avatarStyle(entry.author)}>
                    {entry.author.slice(0, 2).toUpperCase()}
                  </span>
                  <div className="id-activity-item-body">
                    <div className="id-comment-meta">
                      <strong>{entry.author}</strong>
                      {entry.type === 'history' && <span className="id-history-badge">History</span>}
                      {entry.type === 'worklog' && <span className="id-worklog-badge">Work log</span>}
                      <span className="id-comment-time">{entry.time}</span>
                      {entry.type === 'comment' && entry.edited && <span className="id-comment-edited">(edited)</span>}
                    </div>
                    {entry.type === 'comment' && editingCommentId === entry.id && (
                      <div className="id-comment-box id-comment-edit-box">
                        <MentionInput rows={2} value={editingCommentText} onChange={setEditingCommentText} placeholder="Edit comment..." className="id-comment-textarea" />
                        <div className="id-comment-actions">
                          <button className="btn btn-primary btn-sm" type="button" disabled={!editingCommentText.trim()} onClick={() => handleSaveEditComment(entry.id)}>Save</button>
                          <button className="btn btn-ghost btn-sm" type="button" onClick={cancelEditComment}>Cancel</button>
                        </div>
                      </div>
                    )}
                    {entry.type === 'comment' && editingCommentId !== entry.id && (
                      <>
                        <p className="id-comment-text"><SmartText text={entry.text} issues={issues} renderText={(t) => <MentionText text={t} />} /></p>
                        <div className="id-reaction-bar">
                          {/* JL-284: reaction counts stay visible to all; toggling is gated by canEditIssue */}
                          {entry.reactions.map((r) => (
                            <button
                              key={r.emoji}
                              type="button"
                              className={`id-reaction-chip${r.reactedByMe ? ' id-reaction-chip--mine' : ''}`}
                              onClick={canEditIssue ? () => handleReact(entry.id, r.emoji) : undefined}
                              disabled={!canEditIssue}
                              title={!canEditIssue ? undefined : r.reactedByMe ? 'Remove your reaction' : 'React'}
                            >
                              <span className="id-reaction-emoji">{r.emoji}</span>
                              <span className="id-reaction-count">{r.count}</span>
                            </button>
                          ))}
                          {/* JL-284: add-reaction picker only for canEditIssue */}
                          {canEditIssue && (
                            <div className="id-reaction-picker">
                              <button type="button" className="id-reaction-add" title="Add reaction" aria-label="Add reaction">＋</button>
                              <div className="id-reaction-menu">
                                {REACTION_EMOJIS.map((em) => (
                                  <button
                                    key={em}
                                    type="button"
                                    className="id-reaction-option"
                                    aria-label={`React with ${em}`}
                                    onClick={() => handleReact(entry.id, em)}
                                  >
                                    {em}
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                        {entry.canModify && (
                          <div className="id-comment-controls">
                            <button className="id-comment-action-link" type="button" onClick={() => startEditComment(entry)}>Edit</button>
                            <button className="id-comment-action-link" type="button" onClick={() => handleDeleteComment(entry.id)}>Delete</button>
                          </div>
                        )}
                      </>
                    )}
                    {entry.type === 'history' && (
                      <p className="id-history-text">{entry.text}</p>
                    )}
                    {entry.type === 'worklog' && (
                      <div className="id-worklog-detail">
                        <span className="id-worklog-time-badge">{entry.logged}</span>
                        {entry.description && <span className="id-worklog-desc">{entry.description}</span>}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
            </>}
          </div>
        </div>

        {/* ======== RIGHT SIDEBAR (editable fields) ======== */}
        <aside className="id-sidebar">
          {/* Status — JL-284: editable select for Member+; read-only badge for Viewers */}
          <div className="id-sidebar-status">
            {canEditIssue ? (
              <select
                className="id-status-select"
                value={issue.status}
                onChange={(e) => handleStatusSelect(e.target.value)}
                // JL-496: backgroundColor, not the background shorthand. An
                // inline shorthand resets background-image, which is where
                // shared.css draws the select's only chevron.
                style={{
                  backgroundColor: issue.status === 'Done' ? '#e3fcef' : issue.status === 'In Progress' ? '#deebff' : issue.status === 'Code Review' ? '#eae6ff' : '#dfe1e6',
                  color: issue.status === 'Done' ? '#006644' : issue.status === 'In Progress' ? '#0052cc' : issue.status === 'Code Review' ? '#5243aa' : '#42526e',
                }}
              >
                {ISSUE_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            ) : (
              <span
                className="id-status-select id-status-select--readonly"
                style={{
                  display: 'inline-block',
                  background: issue.status === 'Done' ? '#e3fcef' : issue.status === 'In Progress' ? '#deebff' : issue.status === 'Code Review' ? '#eae6ff' : '#dfe1e6',
                  color: issue.status === 'Done' ? '#006644' : issue.status === 'In Progress' ? '#0052cc' : issue.status === 'Code Review' ? '#5243aa' : '#42526e',
                }}
              >
                {issue.status}
              </span>
            )}
            {issue.status === 'Release' && canVerifyRelease && (
              <ReleaseVerdict issue={issue} releases={projectReleases} onDone={handleReleaseVerdict} />
            )}
          </div>

          {/* JL-215: flag / unflag as impediment */}
          <div className="id-sidebar-flag">
            <ImpedimentFlagToggle issue={issue} />
          </div>

          {/* JL-145: plugin-contributed issue panels (declarative, safe links) */}
          {pluginIssuePanels.length > 0 && (
            <div className="id-sidebar-section">
              <div className="id-sidebar-section-header"><h4>Apps</h4></div>
              <div className="id-plugin-panels">
                {pluginIssuePanels.map((panel) => (
                  <div key={panel.manifestId ? `${panel.manifestId}-${panel.id}` : panel.id} className="id-plugin-panel">
                    {panel.icon && <span aria-hidden="true">{panel.icon}</span>}
                    {panel.url ? (
                      <a href={panel.url} target={/^https?:\/\//i.test(panel.url) ? '_blank' : undefined} rel="noopener noreferrer">
                        {panel.label}
                      </a>
                    ) : (
                      <span>{panel.label}</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Details */}
          <div className="id-sidebar-section">
            <div className="id-sidebar-section-header"><h4>Details</h4></div>
            <dl className="id-detail-list">
              {/* Assignee — editable */}
              {/* JL-354: every InlineField below states its cancel behaviour
                  explicitly. Fields whose editor persists on change (selects,
                  label/version/component pickers) keep no draft, so their
                  onCancel is just closeField; fields with a draft (dates,
                  estimate, story points, components text, environment,
                  resolution) get a cancel* handler that restores the draft. */}
              <div className="id-detail-row">
                <dt>Assignee</dt>
                <dd>
                  <InlineField
                    canEdit={canEditIssue}
                    editing={editingField === 'assignee'}
                    onOpen={() => openField('assignee')}
                    onClose={closeField}
                    onCancel={closeField}
                    display={
                      <div className="id-detail-user">
                        <span className="id-detail-avatar" style={avatarStyle(issue.assignee)}>{(issue.assignee || 'U').slice(0, 2).toUpperCase()}</span>
                        <span>{issue.assignee || 'Unassigned'}</span>
                        <span className="id-edit-pencil">
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                        </span>
                      </div>
                    }
                  >
                    <select className="id-inline-select" value={issue.assignee || ''} onChange={onChangeAssignee} autoFocus>
                      <option value="">Unassigned</option>
                      {/* Keep a current assignee who is not on the team (or
                          the team is still loading) selectable as-is. */}
                      {issue.assignee && !projectTeam.some((m) => m.name === issue.assignee) && (
                        <option value={issue.assignee}>{issue.assignee}</option>
                      )}
                      {projectTeam.map((m) => <option key={m.id} value={m.name}>{m.name}</option>)}
                    </select>
                  </InlineField>
                  {/* JL-284: "Assign to me" is a write action — gated by canEditIssue */}
                  {canEditIssue && issue.assignee !== currentUserName && (
                    <button
                      type="button"
                      className="id-assign-to-me"
                      onClick={onAssignToMe}
                      title={`Assign this issue to ${currentUserName}`}
                    >
                      Assign to me
                    </button>
                  )}
                </dd>
              </div>

              {/* Reporter — read-only (JL-77: from persisted issue.reporter).
                  JL-197: an issue with no reporter shows None. It used to fall
                  back to profile.full_name — the VIEWER's own name — so each
                  person who opened it saw themselves as its reporter. */}
              <div className="id-detail-row">
                <dt>Reporter</dt>
                <dd>
                  {issue.reporter ? (
                    <div className="id-detail-user">
                      <span className="id-detail-avatar" style={avatarStyle(issue.reporter)}>
                        {issue.reporter.slice(0, 2).toUpperCase()}
                      </span>
                      <span>{issue.reporter}</span>
                    </div>
                  ) : (
                    <span className="id-empty-value">None</span>
                  )}
                </dd>
              </div>

              {/* Priority — editable */}
              <div className="id-detail-row">
                <dt>Priority</dt>
                <dd>
                  <InlineField
                    canEdit={canEditIssue}
                    editing={editingField === 'priority'}
                    onOpen={() => openField('priority')}
                    onClose={closeField}
                    onCancel={closeField}
                    display={
                      <span className="id-priority-badge" style={{ background: priorityMeta.bg, color: priorityMeta.color }}>
                        <span className="id-priority-arrow">{priorityMeta.icon}</span>
                        {issue.priority}
                        <span className="id-edit-pencil">
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                        </span>
                      </span>
                    }
                  >
                    <select className="id-inline-select" value={issue.priority} onChange={onChangePriority} autoFocus>
                      {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
                    </select>
                  </InlineField>
                </dd>
              </div>

              {/* Type — editable */}
              <div className="id-detail-row">
                <dt>Type</dt>
                <dd>
                  <InlineField
                    canEdit={canEditIssue}
                    editing={editingField === 'type'}
                    onOpen={() => openField('type')}
                    onClose={closeField}
                    onCancel={closeField}
                    display={
                      <span className="id-type-badge">
                        <IssueTypeIcon type={issue.issueType} size={14} />
                        {issue.issueType}
                        <span className="id-edit-pencil">
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                        </span>
                      </span>
                    }
                  >
                    <select className="id-inline-select" value={issue.issueType} onChange={onChangeType} autoFocus>
                      {ISSUE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                    </select>
                  </InlineField>
                </dd>
              </div>

              {/* Epic — editable (JL-76; hidden for Epics and Sub-tasks) */}
              {/* JL-446: also hidden when empty, unless "Show more fields". */}
              {issue.issueType !== 'Epic' && issue.issueType !== 'Sub-task' && (showEmptyFields || issue.epicId) && (
              <div className="id-detail-row">
                <dt>Epic</dt>
                <dd>
                  <InlineField
                    canEdit={canEditIssue}
                    editing={editingField === 'epic'}
                    onOpen={() => openField('epic')}
                    onClose={closeField}
                    onCancel={closeField}
                    display={
                      <span className="id-sprint-display">
                        {(() => {
                          const ep = epicOptions.find((e) => e.id === issue.epicId)
                          return issue.epicId
                            ? (ep ? `${ep.key} — ${ep.title}` : `#${issue.epicId}`)
                            : <span className="id-empty-value">None</span>
                        })()}
                        <span className="id-edit-pencil">
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                        </span>
                      </span>
                    }
                  >
                    <select className="id-inline-select" value={issue.epicId || ''} onChange={onChangeEpic} autoFocus>
                      <option value="">None</option>
                      {epicOptions.map((e) => <option key={e.id} value={e.id}>{e.key} — {e.title}</option>)}
                    </select>
                  </InlineField>
                </dd>
              </div>
              )}

              {/* Labels — editable (local only). JL-446: hidden when empty. */}
              {(showEmptyFields || labels.length > 0) && (
              <div className="id-detail-row">
                <dt>Labels</dt>
                <dd>
                  <InlineField
                    canEdit={canEditIssue}
                    editing={editingField === 'labels'}
                    onOpen={() => openField('labels')}
                    onClose={closeField}
                    onCancel={cancelLabels}
                    display={
                      <div className="id-labels-wrap">
                        {labels.length > 0 ? labels.map((l) => (
                          <span key={l.id} className="pill" style={{ background: `${l.color}22`, color: l.color, borderColor: `${l.color}55` }}>{l.name}</span>
                        )) : <span className="id-empty-value">None</span>}
                        <span className="id-edit-pencil">
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                        </span>
                      </div>
                    }
                  >
                    <LabelPicker
                      labels={labels}
                      projectLabels={projectLabels}
                      projectId={issue.projectId}
                      labelInput={labelInput}
                      onLabelInputChange={setLabelInput}
                      onAdd={addLabel}
                      onToggle={toggleLabel}
                      onRemove={removeLabel}
                      onCatalogLabelUpdated={handleCatalogLabelUpdated}
                    />
                  </InlineField>
                </dd>
              </div>
              )}

              {/* JL-112: Fix Versions — multi-select tied to project releases.
                  JL-446: hidden when empty. */}
              {(showEmptyFields || fixVersions.length > 0) && (
              <div className="id-detail-row">
                <dt>Fix Versions</dt>
                <dd>
                  <InlineField
                    canEdit={canEditIssue}
                    editing={editingField === 'fixVersions'}
                    onOpen={() => openField('fixVersions')}
                    onClose={closeField}
                    onCancel={closeField}
                    display={
                      <div className="id-labels-wrap">
                        {fixVersions.length > 0 ? fixVersions.map((v) => (
                          <span key={v.id} className="pill">{v.name}</span>
                        )) : <span className="id-empty-value">None</span>}
                        <span className="id-edit-pencil">
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                        </span>
                      </div>
                    }
                  >
                    <div className="id-labels-editor">
                      {projectReleases.length === 0 ? (
                        <span className="id-empty-value">No releases defined for this project</span>
                      ) : projectReleases.map((r) => (
                        <label key={r.id} className="id-version-option">
                          <input
                            type="checkbox"
                            checked={fixVersions.some((v) => v.id === r.id)}
                            onChange={() => toggleFixVersion(r)}
                          />
                          {r.name}
                        </label>
                      ))}
                    </div>
                  </InlineField>
                </dd>
              </div>
              )}

              {/* JL-112: Affects Versions — multi-select tied to project
                  releases. JL-446: hidden when empty. */}
              {(showEmptyFields || affectsVersions.length > 0) && (
              <div className="id-detail-row">
                <dt>Affects Versions</dt>
                <dd>
                  <InlineField
                    canEdit={canEditIssue}
                    editing={editingField === 'affectsVersions'}
                    onOpen={() => openField('affectsVersions')}
                    onClose={closeField}
                    onCancel={closeField}
                    display={
                      <div className="id-labels-wrap">
                        {affectsVersions.length > 0 ? affectsVersions.map((v) => (
                          <span key={v.id} className="pill">{v.name}</span>
                        )) : <span className="id-empty-value">None</span>}
                        <span className="id-edit-pencil">
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                        </span>
                      </div>
                    }
                  >
                    <div className="id-labels-editor">
                      {projectReleases.length === 0 ? (
                        <span className="id-empty-value">No releases defined for this project</span>
                      ) : projectReleases.map((r) => (
                        <label key={r.id} className="id-version-option">
                          <input
                            type="checkbox"
                            checked={affectsVersions.some((v) => v.id === r.id)}
                            onChange={() => toggleAffectsVersion(r)}
                          />
                          {r.name}
                        </label>
                      ))}
                    </div>
                  </InlineField>
                </dd>
              </div>
              )}

              {/* Sprint — editable */}
              <div className="id-detail-row">
                <dt>Sprint</dt>
                <dd>
                  <InlineField
                    canEdit={canEditIssue}
                    editing={editingField === 'sprint'}
                    onOpen={() => openField('sprint')}
                    onClose={closeField}
                    onCancel={closeField}
                    display={
                      <span className="id-sprint-display">
                        {sprint ? sprint.name : <span className="id-empty-value">None</span>}
                        <span className="id-edit-pencil">
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                        </span>
                      </span>
                    }
                  >
                    <select className="id-inline-select" value={issue.sprintId || ''} onChange={onChangeSprint} autoFocus>
                      <option value="">None</option>
                      {/* JL-165: only this issue's project's sprints. */}
                      {sprintsForProject(sprints, issue.projectId).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  </InlineField>
                </dd>
              </div>
            </dl>
            {/* JL-446: the reveal for the fields hidden above. The count is
                derived from the SAME conditions the four gates use, so it can
                never claim to hide more or fewer than it does. When nothing is
                empty the toggle does not render at all — an empty rail should
                not advertise a control that would reveal nothing. */}
            {emptyFieldCount > 0 && (
              <button
                className="id-details-toggle"
                type="button"
                onClick={() => setShowEmptyFields((v) => !v)}
                aria-expanded={showEmptyFields}
              >
                {showEmptyFields
                  ? 'Show fewer fields'
                  : `Show more fields (${emptyFieldCount})`}
              </button>
            )}
          </div>

          {/* Dates */}
          <div className="id-sidebar-section">
            <div className="id-sidebar-section-header"><h4>Dates</h4></div>
            <dl className="id-detail-list">
              <div className="id-detail-row">
                <dt>Created</dt>
                <dd title={issue.createdAt ? new Date(issue.createdAt).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : undefined}>
                  {timeAgo(issue.createdAt) || 'Unknown'}
                </dd>
              </div>
              {/* JL-77: Start date */}
              <div className="id-detail-row">
                <dt>Start date</dt>
                <dd>
                  <InlineField
                    canEdit={canEditIssue}
                    editing={editingField === 'startDate'}
                    onOpen={() => openField('startDate')}
                    onClose={saveStartDate}
                    onCancel={cancelStartDate}
                    display={
                      <span className="id-sprint-display">
                        {startDate ? new Date(startDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : <span className="id-empty-value">None</span>}
                        <span className="id-edit-pencil">
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                        </span>
                      </span>
                    }
                  >
                    <input
                      className="id-inline-input"
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      autoFocus
                    />
                  </InlineField>
                </dd>
              </div>
              <div className="id-detail-row">
                <dt>Due date</dt>
                <dd>
                  <InlineField
                    canEdit={canEditIssue}
                    editing={editingField === 'dueDate'}
                    onOpen={() => openField('dueDate')}
                    onClose={saveDueDate}
                    onCancel={cancelDueDate}
                    display={
                      <span className="id-sprint-display">
                        {dueDate ? new Date(dueDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : <span className="id-empty-value">None</span>}
                        <span className="id-edit-pencil">
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                        </span>
                      </span>
                    }
                  >
                    <input
                      className="id-inline-input"
                      type="date"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      autoFocus
                    />
                  </InlineField>
                </dd>
              </div>
              <div className="id-detail-row">
                <dt>Estimate</dt>
                <dd>
                  <InlineField
                    canEdit={canEditIssue}
                    editing={editingField === 'estimate'}
                    onOpen={() => { setEstimateInput(timeSummary.estimateText || ''); openField('estimate') }}
                    onClose={handleSaveEstimate}
                    onCancel={cancelEstimate}
                    display={
                      <span className="id-sprint-display">
                        {timeSummary.estimateText ? timeSummary.estimateText : <span className="id-empty-value">None</span>}
                        <span className="id-edit-pencil">
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                        </span>
                      </span>
                    }
                  >
                    <input
                      className="id-inline-input"
                      value={estimateInput}
                      onChange={(e) => setEstimateInput(e.target.value)}
                      placeholder="e.g. 1d 4h"
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleSaveEstimate() } }}
                      autoFocus
                    />
                  </InlineField>
                </dd>
              </div>
              {/* JL-126: story points */}
              <div className="id-detail-row">
                <dt>Story points</dt>
                <dd>
                  <InlineField
                    canEdit={canEditIssue}
                    editing={editingField === 'storyPoints'}
                    onOpen={() => { setStoryPoints(toStoryPointsInput(issue.storyPoints)); openField('storyPoints') }}
                    onClose={saveStoryPoints}
                    onCancel={cancelStoryPoints}
                    display={
                      <span className="id-sprint-display">
                        {(issue.storyPoints === null || issue.storyPoints === undefined) ? <span className="id-empty-value">None</span> : issue.storyPoints}
                        <span className="id-edit-pencil">
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                        </span>
                      </span>
                    }
                  >
                    <input
                      className="id-inline-input"
                      type="number"
                      min="0"
                      step="1"
                      value={storyPoints}
                      onChange={(e) => setStoryPoints(e.target.value)}
                      placeholder="e.g. 5"
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); saveStoryPoints() } }}
                      autoFocus
                    />
                  </InlineField>
                </dd>
              </div>
            </dl>
          </div>

          {/* JL-77: Components / Environment / Resolution */}
          <div className="id-sidebar-section">
            <div className="id-sidebar-section-header"><h4>More details</h4></div>
            <dl className="id-detail-list">
              <div className="id-detail-row">
                <dt>Components (text)</dt>
                <dd>
                  <InlineField
                    canEdit={canEditIssue}
                    editing={editingField === 'components'}
                    onOpen={() => openField('components')}
                    onClose={saveComponents}
                    onCancel={cancelComponents}
                    display={
                      <span className="id-sprint-display">
                        {components ? components : <span className="id-empty-value">None</span>}
                        <span className="id-edit-pencil">
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                        </span>
                      </span>
                    }
                  >
                    <input
                      className="id-inline-input"
                      value={components}
                      onChange={(e) => setComponents(e.target.value)}
                      placeholder="Comma-separated, e.g. API, UI"
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); saveComponents() } }}
                      autoFocus
                    />
                  </InlineField>
                </dd>
              </div>
              <div className="id-detail-row">
                <dt>Components</dt>
                <dd>
                  <InlineField
                    canEdit={canEditIssue}
                    editing={editingField === 'structuredComponents'}
                    onOpen={() => openField('structuredComponents')}
                    onClose={closeField}
                    onCancel={closeField}
                    display={
                      <div className="id-labels-wrap">
                        {issueComponents.length > 0 ? issueComponents.map((c) => (
                          <span key={c.id} className="pill">{c.name}</span>
                        )) : <span className="id-empty-value">None</span>}
                        <span className="id-edit-pencil">
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                        </span>
                      </div>
                    }
                  >
                    <div className="id-labels-editor">
                      <div className="id-labels-list">
                        {issueComponents.map((c) => (
                          <span key={c.id} className="id-label-chip">
                            {c.name}
                            <button type="button" className="id-label-remove" aria-label={`Remove component ${c.name}`} onClick={() => removeComponent(c)}>&times;</button>
                          </span>
                        ))}
                      </div>
                      {projectComponents.filter((pc) => !issueComponents.some((c) => c.id === pc.id)).length > 0 ? (
                        <div className="id-label-suggestions">
                          {projectComponents.filter((pc) => !issueComponents.some((c) => c.id === pc.id)).map((pc) => (
                            <button key={pc.id} type="button" className="id-label-suggestion" onClick={() => toggleComponent(pc)}>
                              + {pc.name}
                            </button>
                          ))}
                        </div>
                      ) : (
                        projectComponents.length === 0 && (
                          <p className="id-empty-text" style={{ fontSize: 'var(--font-size-sm)' }}>No components defined. Add them in Project settings.</p>
                        )
                      )}
                    </div>
                  </InlineField>
                </dd>
              </div>
              <div className="id-detail-row">
                <dt>Environment</dt>
                <dd>
                  <InlineField
                    canEdit={canEditIssue}
                    editing={editingField === 'environment'}
                    onOpen={() => openField('environment')}
                    onClose={saveEnvironment}
                    onCancel={cancelEnvironment}
                    display={
                      <span className="id-sprint-display">
                        {environment ? environment : <span className="id-empty-value">None</span>}
                        <span className="id-edit-pencil">
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                        </span>
                      </span>
                    }
                  >
                    <input
                      className="id-inline-input"
                      value={environment}
                      onChange={(e) => setEnvironment(e.target.value)}
                      placeholder="e.g. Production, Chrome 120"
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); saveEnvironment() } }}
                      autoFocus
                    />
                  </InlineField>
                </dd>
              </div>
              <div className="id-detail-row">
                <dt>Resolution</dt>
                <dd>
                  <InlineField
                    canEdit={canEditIssue}
                    editing={editingField === 'resolution'}
                    onOpen={() => openField('resolution')}
                    onClose={saveResolution}
                    onCancel={cancelResolution}
                    display={
                      <span className="id-sprint-display">
                        {resolution ? resolution : <span className="id-empty-value">Unresolved</span>}
                        <span className="id-edit-pencil">
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                        </span>
                      </span>
                    }
                  >
                    <input
                      className="id-inline-input"
                      value={resolution}
                      onChange={(e) => setResolution(e.target.value)}
                      placeholder="e.g. Fixed, Won't Do, Duplicate"
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); saveResolution() } }}
                      autoFocus
                    />
                  </InlineField>
                </dd>
              </div>
            </dl>
          </div>

          {/* Custom fields */}
          {(customFields.length > 0 || isAdmin) && (
          <div className="id-sidebar-section">
            <div className="id-sidebar-section-header"><h4>More fields</h4></div>
            <dl className="id-detail-list">
              {customFields.map((f) => (
                <div className="id-detail-row" key={f.id}>
                  <dt>
                    {f.name}
                    {isAdmin && <button type="button" className="id-cf-delete" title="Delete field" aria-label={`Delete field ${f.name}`} onClick={() => handleDeleteCustomField(f.id)}>&times;</button>}
                  </dt>
                  <dd>
                    {renderCustomFieldEditor(f)}
                  </dd>
                </div>
              ))}
            </dl>
            {isAdmin && (
              showAddField ? (
                <div className="id-cf-add">
                  <input className="id-inline-input" placeholder="Field name" value={newField.name} onChange={(e) => setNewField((n) => ({ ...n, name: e.target.value }))} />
                  <select className="id-inline-select" value={newField.fieldType} onChange={(e) => setNewField((n) => ({ ...n, fieldType: e.target.value }))}>
                    <option value="text">Text</option>
                    <option value="number">Number</option>
                    <option value="date">Date</option>
                    <option value="dropdown">Dropdown</option>
                    <option value="multi_select">Multi-select</option>
                    <option value="labels">Labels (free)</option>
                    <option value="user_picker">User picker</option>
                    <option value="cascading_select">Cascading select</option>
                    <option value="calculated">Calculated</option>
                  </select>
                  {(newField.fieldType === 'dropdown' || newField.fieldType === 'multi_select') && (
                    <input className="id-inline-input" placeholder="Options, comma-separated" value={newField.options} onChange={(e) => setNewField((n) => ({ ...n, options: e.target.value }))} />
                  )}
                  {newField.fieldType === 'cascading_select' && (
                    <textarea className="id-inline-input" placeholder={'One per line — Parent: child1, child2'} value={newField.cascade} onChange={(e) => setNewField((n) => ({ ...n, cascade: e.target.value }))} />
                  )}
                  {newField.fieldType === 'calculated' && (
                    <input className="id-inline-input" placeholder="Formula e.g. {12} + {13} * 2" value={newField.formula} onChange={(e) => setNewField((n) => ({ ...n, formula: e.target.value }))} />
                  )}
                  <div className="id-link-dialog-actions">
                    <button className="btn btn-primary btn-sm" type="button" onClick={handleAddCustomField}>Add field</button>
                    <button className="btn btn-ghost btn-sm" type="button" onClick={() => setShowAddField(false)}>Cancel</button>
                  </div>
                </div>
              ) : (
                <button className="id-subtask-add-btn" type="button" onClick={() => setShowAddField(true)}>+ Add custom field</button>
              )
            )}
          </div>
          )}

          {/* JL-131: Issue security level */}
          {(isAdmin || currentSecurityLevel) && (
          <div className="id-sidebar-section">
            <div className="id-sidebar-section-header"><h4>Security level</h4></div>
            {currentSecurityLevel && (
              <span className="id-security-chip" title={currentSecurityLevel.description || 'Restricted issue'}>
                {'🔒'} {currentSecurityLevel.name}
              </span>
            )}
            {isAdmin ? (
              <select
                className="id-inline-select"
                style={{ marginTop: '6px', width: '100%' }}
                value={securityLevelId ?? ''}
                onChange={(e) => handleChangeSecurityLevel(e.target.value)}
              >
                <option value="">None (public)</option>
                {securityLevels.map((l) => (
                  <option key={l.id} value={l.id}>{l.name}</option>
                ))}
              </select>
            ) : (
              !currentSecurityLevel && (
                <p className="id-empty-text" style={{ fontSize: 'var(--font-size-sm)', padding: '4px 0' }}>Public</p>
              )
            )}
          </div>
          )}

          {/* Approvals */}
          <div className="id-sidebar-section">
            <div className="id-sidebar-section-header"><h4>Approvals</h4></div>

            {/* JL-360: show whether the chosen transition is gated and how far the
                quorum has got, so a refused move is explainable before it happens. */}
            <label className="id-approval-target" style={{ display: 'block', fontSize: 'var(--font-size-sm)', marginBottom: '6px' }}>
              Transition to
              <select
                aria-label="Approval target status"
                value={approvalTarget}
                onChange={(e) => setApprovalTarget(e.target.value)}
                style={{ marginLeft: '6px' }}
              >
                {ISSUE_STATUSES.filter((s) => s !== issue.status).map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </label>

            {approvalGate?.required ? (
              <div
                className={`id-approval-gate${approvalGate.satisfied ? ' id-approval-gate--satisfied' : ''}`}
                data-testid="approval-gate"
                style={{ fontSize: 'var(--font-size-sm)', padding: '6px 8px', marginBottom: '8px', borderRadius: '3px', background: approvalGate.rejected ? '#ffebe6' : approvalGate.satisfied ? '#e3fcef' : '#fffae6' }}
              >
                {approvalGate.rejected ? (
                  <strong>Rejected — this transition is blocked</strong>
                ) : (
                  <>
                    <strong>
                      {approvalGate.satisfied ? 'Approved' : 'Approval required'}
                    </strong>
                    {' — '}
                    {approvalGate.approvedCount} of {approvalGate.requiredApprovals} {approvalGate.approverRole} approval{approvalGate.requiredApprovals === 1 ? '' : 's'}
                  </>
                )}
              </div>
            ) : (
              <p className="id-empty-text" style={{ fontSize: 'var(--font-size-sm)', padding: '0 0 6px' }}>
                No approval required for this transition.
              </p>
            )}

            {approvals.length === 0 ? (
              <p className="id-empty-text" style={{ fontSize: 'var(--font-size-sm)', padding: '4px 0' }}>No approvals yet.</p>
            ) : (
              <div className="id-approval-list">
                {approvals.slice(0, 5).map((a) => (
                  <div key={a.id} className="id-approval-item">
                    <span className={`id-approval-badge id-approval-badge--${a.decision}`}>
                      {a.decision === 'approved' ? '\u2705' : a.decision === 'rejected' ? '\u274C' : '\u23F3'} {a.decision}
                    </span>
                    <span className="id-approval-by">{a.approver_email}</span>
                  </div>
                ))}
              </div>
            )}
            {/* JL-360: only offer the buttons when the server says this user holds
                the rule's approver_role — the POST is authoritative either way. */}
            {approvalGate?.required && approvalGate.canApprove === false ? (
              <p className="id-empty-text" style={{ fontSize: 'var(--font-size-sm)', marginTop: '8px' }}>
                Only a {approvalGate.approverRole} can approve this transition.
              </p>
            ) : (
              <div className="id-approval-actions" style={{ display: 'flex', gap: '6px', marginTop: '8px' }}>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => handleApprovalAction('approved')}>Approve</button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => handleApprovalAction('rejected')}>Reject</button>
              </div>
            )}
          </div>

        </aside>
      </div>
      {confirmDialog}
      {/* JL-300: success confirmation after linking an issue / creating a sub-task */}
      <Snackbar
        open={successToast.open}
        autoHideDuration={3000}
        onClose={() => setSuccessToast((prev) => ({ ...prev, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert
          onClose={() => setSuccessToast((prev) => ({ ...prev, open: false }))}
          severity={successToast.severity || 'success'}
          variant="filled"
          sx={{ width: '100%' }}
        >
          {successToast.message}
        </Alert>
      </Snackbar>
    </section>
  )
}
