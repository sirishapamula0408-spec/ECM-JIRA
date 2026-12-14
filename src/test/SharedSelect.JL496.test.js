/**
 * JL-496 — one select treatment (UI audit #7).
 *
 * The audit found select carets wrapping under the value (Backlog "Sort:
 * Default", Board Swimlanes, Users Role/Status, List "Rows per page") and
 * native arrows doubled by a page's own caret. Every hand-rolled <select> now
 * gets one rule in shared.css: no platform arrow, one chevron drawn as a
 * background, room reserved for it, value kept on one line.
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

const SRC = path.resolve(__dirname, '..')
const read = (rel) => fs.readFileSync(path.join(SRC, rel), 'utf8').replace(/\r\n/g, '\n')

/** Body of the first rule whose selector list is exactly `selector`. */
function ruleBody(css, selector) {
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const re = /([^{}]+)\{([^{}]*)\}/g
  let m
  while ((m = re.exec(stripped))) {
    const selectors = m[1].split(',').map((s) => s.trim())
    if (selectors.includes(selector)) return m[2]
  }
  return null
}

function walk(dir, ext, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name !== 'test' && entry.name !== 'node_modules') walk(p, ext, out)
    } else if (p.endsWith(ext)) out.push(p)
  }
  return out
}

const SHARED_SELECTOR = 'select:not([multiple]):not([size]):not(.MuiNativeSelect-select)'

describe('JL-496 — the shared select rule', () => {
  const body = ruleBody(read('styles/shared.css'), SHARED_SELECTOR)

  it('exists in shared.css', () => {
    expect(body).not.toBeNull()
  })

  it('removes the platform arrow and draws exactly one chevron', () => {
    expect(body).toMatch(/appearance:\s*none/)
    expect(body).toMatch(/background-image:\s*var\(--jira-select-chevron\)/)
    expect(body).toMatch(/background-repeat:\s*no-repeat/)
  })

  it('reserves room for the chevron and keeps the value on one line', () => {
    const pad = Number(body.match(/padding-right:\s*(\d+)px/)?.[1])
    expect(pad).toBeGreaterThanOrEqual(28)
    expect(body).toMatch(/white-space:\s*nowrap/)
    expect(body).toMatch(/text-overflow:\s*ellipsis/)
  })

  it('leaves MUI NativeSelect alone, which draws its own icon', () => {
    expect(SHARED_SELECTOR).toContain(':not(.MuiNativeSelect-select)')
  })

  it('puts MUI small outlined NativeSelects on the same 36px line', () => {
    const small = ruleBody(read('styles/shared.css'), '.MuiOutlinedInput-root.MuiInputBase-sizeSmall .MuiNativeSelect-select')
    const px = (prop) => Number(small.match(new RegExp(`(^|[^-])${prop}:\\s*(\\d+)px`))?.[2])
    expect(px('height') + px('padding-top') + px('padding-bottom')).toBe(36)
  })

  it('does not impose a global select height (dense selects size themselves)', () => {
    expect(ruleBody(read('styles/shared.css'), 'select') || '').not.toMatch(/(^|[^-])height:/)
  })
})

describe('JL-496 — the chevron token', () => {
  const chevron = (css) => css.match(/--jira-select-chevron:\s*(url\([^;]+\));/)?.[1]

  it('is defined for light and overridden for dark', () => {
    const light = chevron(read('styles/variables.css'))
    const dark = chevron(read('styles/theme.css'))
    expect(light).toMatch(/^url\("data:image\/svg\+xml/)
    expect(dark).toMatch(/^url\("data:image\/svg\+xml/)
    expect(dark).not.toBe(light)
  })
})

describe('JL-496 — nothing brings a second arrow back', () => {
  it('no other stylesheet sets appearance (the shared rule owns it)', () => {
    const offenders = walk(SRC, '.css')
      .filter((f) => !f.endsWith(path.join('styles', 'shared.css')))
      .filter((f) => /(^|[;{\s])appearance\s*:/.test(fs.readFileSync(f, 'utf8')))
      .map((f) => path.relative(SRC, f))
    expect(offenders).toEqual([])
  })

  it('no <select> sets the background shorthand inline (it would erase the chevron)', () => {
    const offenders = []
    for (const file of walk(SRC, '.jsx')) {
      const src = fs.readFileSync(file, 'utf8')
      let i = -1
      while ((i = src.indexOf('<select', i + 1)) >= 0) {
        const stops = [src.indexOf('<option', i), src.indexOf('</select>', i), i + 1500].filter((n) => n > i)
        const tag = src.slice(i, Math.min(...stops))
        if (/style=\{\{[\s\S]*?(^|[\s,{])background\s*:/m.test(tag)) {
          offenders.push(`${path.relative(SRC, file)}:${src.slice(0, i).split('\n').length}`)
        }
      }
    }
    expect(offenders).toEqual([])
  })
})

describe('JL-496 — the audited toolbars', () => {
  const backlog = read('pages/BacklogPage/BacklogPage.css')

  it('Backlog search is at least 220px, so its placeholder is not clipped', () => {
    const body = ruleBody(backlog, '.backlog-search-input')
    expect(Number(body.match(/min-width:\s*(\d+)px/)?.[1])).toBeGreaterThanOrEqual(220)
    expect(body).toMatch(/height:\s*36px/)
    expect(body).toMatch(/box-sizing:\s*border-box/)
  })

  it('Backlog bulk, Backlog sort and Board swimlanes share the 36px height', () => {
    expect(ruleBody(backlog, '.bulk-status-select')).toMatch(/height:\s*36px/)
    expect(ruleBody(backlog, '.backlog-toolbar-left .backlog-sort-select')).toMatch(/height:\s*36px/)
    expect(ruleBody(read('pages/BoardPage/BoardPage.css'), '.board-swimlane-control select')).toMatch(/height:\s*36px/)
  })
})
