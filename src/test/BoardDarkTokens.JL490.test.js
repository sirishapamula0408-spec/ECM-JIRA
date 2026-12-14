/**
 * JL-490 — dark mode on the board, the top bar and hand-rolled form controls.
 *
 * The UI audit found the board unreadable in dark mode: columns and cards kept
 * literal light backgrounds (#f1f2f4 / #ffffff) while the text they inherited
 * turned light grey, the board title stayed #172b4d on #1d2125, every native
 * input/select was a white box, and the top-bar icon buttons sat at 2.1:1.
 *
 * Guarded here:
 *   1. BoardPage.css paints no colour literal outside its token definitions,
 *      so a new rule cannot quietly reintroduce a light-only colour.
 *   2. Every --board-* token has both a light and a dark value.
 *   3. The text/background pairs the board actually uses meet WCAG AA
 *      (4.5:1) in BOTH themes, computed from the token values.
 *   4. Form controls and .icon-btn are themed through tokens/overrides.
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const srcRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const read = (rel) => readFileSync(resolve(srcRoot, rel), 'utf8').replace(/\r\n/g, '\n')
const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '')

const boardCss = stripComments(read('pages/BoardPage/BoardPage.css'))
const themeCss = stripComments(read('styles/theme.css'))
const variablesCss = stripComments(read('styles/variables.css'))
const sharedCss = stripComments(read('styles/shared.css'))

/** Declarations of the first top-level rule whose selector is exactly `selector`. */
function block(css, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const m = css.match(new RegExp(`(^|[}\\n])\\s*${escaped}\\s*\\{([^}]*)\\}`))
  return m ? m[2] : null
}

/** Custom properties declared in a block, as { name: value }. */
function props(body) {
  const out = {}
  for (const m of (body || '').matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[m[1]] = m[2].trim()
  return out
}

const COLOUR_LITERAL = /#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/i

const lightBoard = props(block(boardCss, ':root'))
const darkBoard = props(block(boardCss, '.app-theme-dark'))

// The --jira-* values the board tokens may point at, per theme.
const lightJira = props(block(variablesCss, ':root'))
const darkJira = { ...lightJira, ...props(block(themeCss, '.app-theme-dark')) }

function resolveColour(value, scopes) {
  let v = value
  for (let i = 0; i < 5 && v; i += 1) {
    const ref = v.match(/^var\(\s*(--[\w-]+)\s*(?:,\s*([^)]+))?\)$/)
    if (!ref) break
    v = scopes.map((s) => s[ref[1]]).find(Boolean) ?? ref[2]?.trim()
  }
  return v?.toLowerCase()
}

function luminance(hex) {
  const h = hex.replace('#', '')
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.slice(0, 6)
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

describe('JL-490 — the board paints only through its tokens', () => {
  it('has no colour literal in any non-token declaration', () => {
    const offenders = []
    for (const m of boardCss.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
      for (const decl of m[2].split(';')) {
        const d = decl.trim()
        if (!d || d.startsWith('--')) continue
        if (COLOUR_LITERAL.test(d)) offenders.push(`${m[1].trim()} → ${d}`)
      }
    }
    expect(offenders, 'add a --board-* token (with a dark value) instead').toEqual([])
  })

  it('defines every board token for both themes', () => {
    const light = Object.keys(lightBoard).filter((k) => k.startsWith('--board-'))
    const dark = Object.keys(darkBoard).filter((k) => k.startsWith('--board-'))
    expect(light.length).toBeGreaterThan(10)
    expect(dark.sort()).toEqual(light.sort())
  })

  it('references no undefined board token', () => {
    const used = new Set([...boardCss.matchAll(/var\(\s*(--board-[\w-]+)/g)].map((m) => m[1]))
    // --board-scroll-thumb(-hover) are set per element on .kanban-col-cards.
    used.delete('--board-scroll-thumb')
    used.delete('--board-scroll-thumb-hover')
    const missing = [...used].filter((t) => !(t in lightBoard))
    expect(missing).toEqual([])
  })
})

describe('JL-490 — board text meets WCAG AA in both themes', () => {
  // [foreground token, background token] pairs as the board uses them.
  const PAIRS = [
    ['--board-text', '--board-surface'], // card title, menu, settings panel
    ['--board-text-muted', '--board-surface'], // card meta, swimlane control
    ['--board-text-subtle', '--board-surface'], // quick-filter chip
    ['--board-link', '--board-surface'], // issue key on a card
    ['--board-text-muted', '--board-col-bg'], // column heading
    ['--board-text', '--board-surface-hover'], // swimlane label, estimate value
    ['--board-count-text', '--board-count-bg'], // column count
    ['--board-on-accent', '--board-accent'], // active chip, Save
    ['--board-on-danger', '--board-danger'], // over-WIP count
  ]

  for (const [theme, scopes] of [
    ['light', [lightBoard, lightJira]],
    ['dark', [darkBoard, lightBoard, darkJira]],
  ]) {
    it.each(PAIRS)(`${theme}: %s on %s is >= 4.5:1`, (fg, bg) => {
      const f = resolveColour(`var(${fg})`, scopes)
      const b = resolveColour(`var(${bg})`, scopes)
      expect(f, fg).toMatch(/^#[0-9a-f]{6}$/)
      expect(b, bg).toMatch(/^#[0-9a-f]{6}$/)
      expect(contrast(f, b)).toBeGreaterThanOrEqual(4.5)
    })
  }

  it('dark: the board title is legible on the dark canvas', () => {
    const title = resolveColour('var(--board-text)', [darkBoard])
    expect(contrast(title, '#1d2125')).toBeGreaterThanOrEqual(4.5)
  })

  it('dark: columns sit below the canvas and cards above them', () => {
    const col = resolveColour('var(--board-col-bg)', [darkBoard])
    const card = resolveColour('var(--board-surface)', [darkBoard])
    expect(luminance(col)).toBeLessThan(luminance('#1d2125'))
    expect(luminance(card)).toBeGreaterThan(luminance('#1d2125'))
  })
})

describe('JL-490 — hand-rolled form controls follow the theme', () => {
  it('the base input/select/textarea rule reads the control tokens', () => {
    const base = block(sharedCss, 'input,\nselect,\ntextarea')
    expect(base).toMatch(/background:\s*var\(--jira-control-bg\)/)
    expect(base).toMatch(/color:\s*var\(--jira-control-text\)/)
    expect(base).toMatch(/border:\s*1px solid var\(--jira-control-border\)/)
  })

  it('defines the control tokens for both themes, legibly in dark', () => {
    for (const t of ['--jira-control-bg', '--jira-control-text', '--jira-control-border']) {
      expect(lightJira[t], `light ${t}`).toBeTruthy()
      expect(props(block(themeCss, '.app-theme-dark'))[t], `dark ${t}`).toBeTruthy()
    }
    const bg = resolveColour('var(--jira-control-bg)', [darkJira])
    const fg = resolveColour('var(--jira-control-text)', [darkJira])
    expect(luminance(bg)).toBeLessThan(0.05)
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5)
  })
})

describe('JL-490 — top-bar icon buttons are visible in dark mode', () => {
  it('overrides .icon-btn with a colour >= 4.5:1 on the dark bar', () => {
    const body = block(themeCss, '.app-theme-dark .icon-btn')
    expect(body).not.toBeNull()
    const colour = resolveColour(body.match(/color:\s*([^;]+);/)[1].trim(), [darkJira])
    expect(contrast(colour, '#1d2125')).toBeGreaterThanOrEqual(4.5)
  })
})
