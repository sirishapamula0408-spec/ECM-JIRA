/**
 * JL-492 — board columns (UI audit #3).
 *
 * The audit measured ~125px columns on an eight-status board at 1440px (titles
 * wrapping mid-word, lozenges clipped to "T…", CANCELLED off the edge) and DONE
 * sitting fourth, ahead of In Testing / In Rework / In UAT.
 *
 * Root causes: `.kanban-col` had a 150px floor, so columns shrank instead of
 * scrolling; and default columns follow the project-statuses `position`, where
 * Done was seeded at 4 and QA statuses added later land after it.
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { orderStatusesForBoard } from '../utils/statusCategory'

const srcRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const read = (rel) => readFileSync(resolve(srcRoot, rel), 'utf8').replace(/\r\n/g, '\n')

describe('JL-492 — orderStatusesForBoard', () => {
  it('moves Done after the QA statuses that lead to it (the BPCL case)', () => {
    const positional = ['To Do', 'In Progress', 'Code Review', 'Done', 'In Testing', 'In Rework', 'In UAT', 'Cancelled']
    const categories = {
      'To Do': 'todo', 'In Progress': 'inprogress', 'Code Review': 'inprogress', Done: 'done',
      'In Testing': 'inprogress', 'In Rework': 'inprogress', 'In UAT': 'inprogress', Cancelled: 'done',
    }
    expect(orderStatusesForBoard(positional, categories)).toEqual(
      ['To Do', 'In Progress', 'Code Review', 'In Testing', 'In Rework', 'In UAT', 'Done', 'Cancelled'],
    )
  })

  it('puts cancellations after Done even when Cancelled is positioned first', () => {
    expect(orderStatusesForBoard(['Cancelled', 'To Do', 'Done'], { Cancelled: 'done', 'To Do': 'todo', Done: 'done' }))
      .toEqual(['To Do', 'Done', 'Cancelled'])
  })

  it('keeps the workflow order of open statuses, even a QA status tagged to-do', () => {
    // Project 8 tags "In Testing" as todo; sorting by category would hoist it
    // above In Progress. Only terminal statuses move.
    const names = ['To Do', 'In Progress', 'In Testing', 'Done']
    expect(orderStatusesForBoard(names, { 'In Testing': 'todo', Done: 'done' })).toEqual(names)
  })

  it('keeps several done-category statuses in their workflow order', () => {
    expect(orderStatusesForBoard(['Released', 'To Do', 'Done'], { Released: 'done', Done: 'done' }))
      .toEqual(['To Do', 'Released', 'Done'])
  })

  it('falls back to the name when there is no category map', () => {
    expect(orderStatusesForBoard(['Done', 'To Do', 'In Progress'])).toEqual(['To Do', 'In Progress', 'Done'])
  })

  it('leaves an already-correct board unchanged and does not mutate its input', () => {
    const names = ['To Do', 'In Progress', 'Code Review', 'Done']
    const copy = [...names]
    expect(orderStatusesForBoard(names, {})).toEqual(copy)
    expect(names).toEqual(copy)
  })

  it('handles empty and missing input', () => {
    expect(orderStatusesForBoard([], {})).toEqual([])
    expect(orderStatusesForBoard(undefined, {})).toEqual([])
  })
})

describe('JL-492 — column width', () => {
  const css = read('pages/BoardPage/BoardPage.css').replace(/\/\*[\s\S]*?\*\//g, '')
  const jsx = read('pages/BoardPage/BoardPage.jsx')

  it('gives .kanban-col a 272px floor', () => {
    const blocks = [...css.matchAll(/^\.kanban-col\s*\{([^}]*)\}/gm)].map((m) => m[1])
    const minWidth = blocks.map((b) => b.match(/min-width:\s*(\d+)px/)?.[1]).find(Boolean)
    expect(Number(minWidth)).toBe(272)
  })

  it('lets the grid scroll sideways rather than wrap or shrink columns', () => {
    const grid = css.match(/^\.kanban-grid\s*\{([^}]*)\}/m)[1]
    expect(grid).toMatch(/flex-wrap:\s*nowrap/)
    expect(grid).toMatch(/overflow-x:\s*auto/)
  })

  it('stops a resize drag at the same 272px floor', () => {
    expect(jsx).toMatch(/const MIN_COL_WIDTH = 272\b/)
  })

  it('orders only the DEFAULT columns; a saved layout keeps the admin’s order', () => {
    expect(jsx).toMatch(/orderStatusesForBoard\(names\.length > 0 \? names : STATUS_COLUMNS, statusCategories\)/)
    expect(jsx).toMatch(/return columns\.map\(\(col\) => withCategory\(/)
  })
})
