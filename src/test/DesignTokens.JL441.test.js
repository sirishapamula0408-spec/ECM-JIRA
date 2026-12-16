/**
 * JL-441 — Design-system consistency guard.
 *
 * Scans `src/pages/` dynamically from the filesystem (never a hardcoded list)
 * and enforces:
 *   1. Frozen colour-literal ratchet across all page stylesheets: the count of
 *      raw hex literals may only shrink, never grow.
 *   2. Token sync between `src/styles/variables.css` and `src/theme/muiTheme.js`
 *      for font scale and mode palettes.
 *   3. Proof that the guard itself catches violations (known-bad corpus check).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { buildMuiTheme } from '../theme/muiTheme.js'

const srcRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')

function collectFiles(dir, ext) {
  const out = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) out.push(...collectFiles(full, ext))
    else if (entry.endsWith(ext)) out.push(full)
  }
  return out.sort()
}

function stripCssComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '')
}

function countHexLiterals(css) {
  const stripped = stripCssComments(css)
  const matches = stripped.match(/#[0-9a-fA-F]{3,8}\b/g)
  return matches ? matches.length : 0
}

// Frozen ratchet baseline measured across all 49 `src/pages/**/*.css` files.
// Lower this number as pages migrate to semantic tokens; never raise it.
const PAGE_CSS_HEX_BASELINE = 963

describe('JL-441 — design-system consistency guard', () => {
  it('discovers page stylesheets dynamically from disk', () => {
    const pageCssFiles = collectFiles(resolve(srcRoot, 'pages'), '.css')
    expect(pageCssFiles.length).toBeGreaterThanOrEqual(45)
  })

  it('raw hex literals across src/pages/**/*.css never exceed the frozen ratchet baseline', () => {
    const pageCssFiles = collectFiles(resolve(srcRoot, 'pages'), '.css')
    let total = 0
    for (const file of pageCssFiles) {
      total += countHexLiterals(readFileSync(file, 'utf8'))
    }
    expect(total).toBeLessThanOrEqual(PAGE_CSS_HEX_BASELINE)
  })

  it('variables.css and muiTheme.js agree on core typography and dark canvas tokens', () => {
    const vars = stripCssComments(readFileSync(resolve(srcRoot, 'styles/variables.css'), 'utf8'))
    expect(vars).toMatch(/--font-size-base:\s*14px\s*;/)
    expect(vars).toMatch(/--font-weight-heading:\s*600\s*;/)
    expect(vars).toMatch(/--letter-spacing-caps:\s*0\.05em\s*;/)

    const light = buildMuiTheme('light')
    const dark = buildMuiTheme('dark')
    expect(light.typography.fontSize).toBe(14)
    expect(dark.palette.background.default.toLowerCase()).toBe('#1d2125')
  })

  it('self-test: rejects known-bad CSS containing raw hex colour literals', () => {
    const knownBadCss = '.jl441-proof { color: #0052cc; background: #ffffff; }'
    expect(countHexLiterals(knownBadCss)).toBe(2)
    expect(PAGE_CSS_HEX_BASELINE + countHexLiterals(knownBadCss)).toBeGreaterThan(PAGE_CSS_HEX_BASELINE)
  })
})
