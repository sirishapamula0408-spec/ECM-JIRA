import { useState } from 'react'
import { useModalDialog } from '../../hooks/useModalDialog'
import { useBackdropClose } from '../../hooks/useBackdropClose'

const GROUP_BY_OPTIONS = [
  { value: 'status', label: 'Status' },
  { value: 'priority', label: 'Priority' },
  { value: 'issueType', label: 'Issue Type' },
  { value: 'assignee', label: 'Assignee' },
]

const ORIENTATION_OPTIONS = [
  { value: 'horizontal', label: 'Horizontal' },
  { value: 'vertical', label: 'Vertical' },
]

const PAGE_SIZE_OPTIONS = [10, 25, 50]

const REFRESH_OPTIONS = [
  { value: 15000, label: '15 seconds' },
  { value: 30000, label: '30 seconds' },
  { value: 60000, label: '1 minute' },
  { value: 300000, label: '5 minutes' },
]

// JL-346: the burndown gadget plots real /api/reports/burndown data, so it can
// be pinned to a specific sprint (default: whichever sprint is currently
// started) and switched between issue count and story points.
const BURNDOWN_UNIT_OPTIONS = [
  { value: 'count', label: 'Issue count' },
  { value: 'points', label: 'Story points' },
]

export function GadgetConfigModal({ gadget, sprintOptions = [], onSave, onClose }) {
  const [config, setConfig] = useState({ ...gadget.config })
  const [title, setTitle] = useState(gadget.title)

  // JL-367: dialog semantics — Escape closes, focus is trapped inside and
  // restored to the invoking element on close.
  const { dialogRef, handleDialogKeyDown } = useModalDialog(onClose)

  const handleSave = () => {
    onSave(gadget.id, title, config)
    onClose()
  }

  const isChart = ['pie', 'donut', 'bar'].includes(gadget.type)
  const isBar = gadget.type === 'bar'
  const isTable = gadget.type === 'filterResults'
  const isActivity = gadget.type === 'activityStream'
  const isBurndown = gadget.type === 'sprintHealth'

  const backdrop = useBackdropClose(onClose)
  return (
    <div className="overlay" {...backdrop}>
      {/* JL-367: role/aria-modal/aria-labelledby make the container visible
          to assistive tech; useModalDialog supplies Escape + focus trapping. */}
      <div
        className="modal gadget-config-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="gadget-config-title"
        ref={dialogRef}
        onKeyDown={handleDialogKeyDown}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="gadget-config-header">
          <h2 id="gadget-config-title">Configure Gadget</h2>
          <button type="button" className="gadget-action-btn" aria-label="Close" onClick={onClose}>
            <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6">
              <path d="M4 4l8 8M12 4l-8 8" />
            </svg>
          </button>
        </div>

        <label className="gadget-config-label">
          Title
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>

        {isChart && (
          <label className="gadget-config-label">
            Group by
            <select value={config.groupBy || 'status'} onChange={(e) => setConfig((c) => ({ ...c, groupBy: e.target.value }))}>
              {GROUP_BY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </label>
        )}

        {isChart && (
          <div className="gadget-config-row">
            <label className="gadget-config-check">
              <input type="checkbox" checked={config.showLabels !== false} onChange={(e) => setConfig((c) => ({ ...c, showLabels: e.target.checked }))} />
              Show labels
            </label>
            <label className="gadget-config-check">
              <input type="checkbox" checked={config.showLegend !== false} onChange={(e) => setConfig((c) => ({ ...c, showLegend: e.target.checked }))} />
              Show legend
            </label>
          </div>
        )}

        {isBar && (
          <label className="gadget-config-label">
            Orientation
            <select value={config.orientation || 'horizontal'} onChange={(e) => setConfig((c) => ({ ...c, orientation: e.target.value }))}>
              {ORIENTATION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </label>
        )}

        {isTable && (
          <label className="gadget-config-label">
            Page size
            <select value={config.pageSize || 10} onChange={(e) => setConfig((c) => ({ ...c, pageSize: Number(e.target.value) }))}>
              {PAGE_SIZE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>{opt} per page</option>
              ))}
            </select>
          </label>
        )}

        {isActivity && (
          <label className="gadget-config-label">
            Refresh interval
            <select value={config.refreshInterval || 30000} onChange={(e) => setConfig((c) => ({ ...c, refreshInterval: Number(e.target.value) }))}>
              {REFRESH_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </label>
        )}

        {isBurndown && (
          <>
            <label className="gadget-config-label">
              Sprint
              <select
                value={config.sprintId != null ? String(config.sprintId) : ''}
                onChange={(e) => setConfig((c) => ({ ...c, sprintId: e.target.value ? Number(e.target.value) : null }))}
              >
                <option value="">Active sprint</option>
                {sprintOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </label>
            <label className="gadget-config-label">
              Measure
              <select value={config.unit || 'count'} onChange={(e) => setConfig((c) => ({ ...c, unit: e.target.value }))}>
                {BURNDOWN_UNIT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </label>
          </>
        )}

        <div className="modal-actions">
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" onClick={handleSave}>Save</button>
        </div>
      </div>
    </div>
  )
}
