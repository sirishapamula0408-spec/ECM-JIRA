/**
 * JL-493 — clipping at 1440px (UI audit #4).
 *
 * Four views clipped text or controls at a 1440×900 viewport. Each case below
 * pins the specific rule that caused it, so a regression fails here rather
 * than in the next visual audit.
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, beforeEach } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useDashboardLayout } from '../hooks/useDashboardLayout'

const srcRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const read = (rel) => readFileSync(resolve(srcRoot, rel), 'utf8')
  .replace(/\r\n/g, '\n')
  .replace(/\/\*[\s\S]*?\*\//g, '')

/** Body of the first top-level rule whose selector list is exactly `selector`. */
function ruleBody(css, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = css.match(new RegExp(`(^|\\n)${escaped}\\s*\\{([^}]*)\\}`))
  return match ? match[2] : null
}

describe('JL-493 — Project Summary', () => {
  const css = read('pages/ProjectSummaryPage/ProjectSummaryPage.css')

  it('uses minmax(0, …) tracks, so a long string cannot widen a column', () => {
    expect(ruleBody(css, '.ps-grid')).toMatch(/grid-template-columns:\s*minmax\(0, 2fr\) minmax\(0, 1fr\)/)
    // No bare `fr` track anywhere in the file.
    const tracks = [...css.matchAll(/grid-template-columns:\s*([^;]+);/g)].map((m) => m[1])
    for (const track of tracks) expect(track).not.toMatch(/(^|[\s(,])\d*fr\b(?![^(]*\))/)
  })

  it('never shrinks the Top Assignees count — the name ellipsises instead', () => {
    const count = ruleBody(css, '.ps-assignee-count')
    expect(count).toMatch(/flex-shrink:\s*0/)
    expect(count).toMatch(/white-space:\s*nowrap/)
    expect(ruleBody(css, '.ps-assignee-name')).toMatch(/text-overflow:\s*ellipsis/)
    expect(read('pages/ProjectSummaryPage/ProjectSummaryPage.jsx'))
      .toMatch(/className="ps-assignee-name" title=\{name\}/)
  })
})

describe('JL-493 — Dashboard Filter Results', () => {
  const css = read('pages/DashboardPage/DashboardPage.css')
  const gadget = read('components/dashboard/gadgets/FilterResultsGadget.jsx')

  beforeEach(() => window.localStorage.clear())

  it('defaults to the full row in a new dashboard and when added', () => {
    const { result } = renderHook(() => useDashboardLayout())
    const filterResults = result.current.gadgets.find((g) => g.type === 'filterResults')
    expect(filterResults.size).toBe('full')
    expect(read('components/dashboard/AddGadgetModal.jsx'))
      .toMatch(/type: 'filterResults',[\s\S]*?defaultSize: 'full'/)
  })

  it('keeps every cell on one line', () => {
    const cells = ruleBody(css, '.filter-results-table th,\n.filter-results-table td')
    expect(cells).toMatch(/white-space:\s*nowrap/)
    expect(cells).toMatch(/overflow:\s*hidden/)
  })

  it('gives Status and Created enough width, and the shares still sum to 100%', () => {
    const widths = Object.fromEntries(
      [...gadget.matchAll(/key: '(\w+)', label: '[^']+', width: '(\d+)%'/g)].map((m) => [m[1], Number(m[2])]),
    )
    expect(Object.keys(widths)).toHaveLength(6)
    expect(Object.values(widths).reduce((a, b) => a + b, 0)).toBe(100)
    expect(widths.status).toBeGreaterThanOrEqual(16)
    expect(widths.createdAt).toBeGreaterThanOrEqual(15)
  })

  it('ellipsises a long assignee with the full value in a tooltip', () => {
    expect(gadget).toMatch(/className="filter-results-clip" title=\{issue\.assignee \|\| undefined\}/)
    expect(ruleBody(css, '.filter-results-clip')).toMatch(/text-overflow:\s*ellipsis/)
  })
})

describe('JL-493 — List row actions', () => {
  const css = read('pages/ListPage/IssueListPage.css')

  it('fits the 28px "…" trigger inside the actions column', () => {
    const colWidth = Number(ruleBody(css, '.jira-list-table .col-plus').match(/width:\s*(\d+)px/)[1])
    const cell = ruleBody(css, '.jira-list-row-actions-cell')
    const padding = Number(cell.match(/padding:\s*0 (\d+)px/)[1])
    const trigger = Number(ruleBody(css, '.jira-list-row-menu-trigger').match(/\bwidth:\s*(\d+)px/)[1])
    expect(colWidth - 2 * padding).toBeGreaterThanOrEqual(trigger)
    expect(cell).toMatch(/overflow:\s*visible/)
  })

  it('pins the actions column to the right with an opaque background', () => {
    const sticky = ruleBody(css, '.jira-list-table .col-plus,\n.jira-list-row-actions-cell')
    expect(sticky).toMatch(/position:\s*sticky/)
    expect(sticky).toMatch(/right:\s*0/)
    expect(css).toMatch(/\.jira-list-row-actions-cell\s*\{\s*background:\s*var\(--list-surface\)/)
    expect(css).toMatch(/tr:hover \.jira-list-row-actions-cell\s*\{\s*background:/)
    expect(css).toMatch(/tr\.row-selected \.jira-list-row-actions-cell\s*\{\s*background:/)
  })
})

describe('JL-493 — Workflow editor transition rules', () => {
  it('renders rules as stacked cards, not a table squeezed into the inspector', () => {
    const jsx = read('pages/WorkflowEditorPage/WorkflowPropertiesPanels.jsx')
    expect(jsx).not.toMatch(/className="wfe-rules-table"/)
    expect(jsx).toMatch(/<ul className="wfe-rule-list" aria-label="Transition rules">/)
    const css = read('pages/WorkflowEditorPage/WorkflowEditorPage.css')
    expect(ruleBody(css, '.wfe-rule-head')).toMatch(/flex-wrap:\s*wrap/)
    expect(ruleBody(css, '.wfe-rule-actions')).toMatch(/flex-shrink:\s*0/)
  })
})
