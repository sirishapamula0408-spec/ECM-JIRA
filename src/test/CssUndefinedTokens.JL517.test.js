import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const srcRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')

function collectCssFiles(dir) {
  const out = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) out.push(...collectCssFiles(full))
    else if (entry.endsWith('.css')) out.push(full)
  }
  return out
}

const RETIRED_UNDEFINED_TOKENS = [
  '--jira-text-subtle',
  '--bg-input',
  '--bg-subtle',
  '--bg-elevated',
  '--color-warning',
]

describe('JL-517 — retired undefined CSS tokens stay eliminated', () => {
  const cssFiles = collectCssFiles(srcRoot)

  for (const token of RETIRED_UNDEFINED_TOKENS) {
    it(`no CSS file references undefined token ${token}`, () => {
      const offenders = []
      const re = new RegExp(`var\\(\\s*${token}\\b`)
      for (const file of cssFiles) {
        const text = readFileSync(file, 'utf8')
        if (re.test(text)) offenders.push(file.replace(`${srcRoot}/`, ''))
      }
      expect(offenders).toEqual([])
    })
  }

  it('ImportExportModal.css does not reference undefined var(--text)', () => {
    const css = readFileSync(resolve(srcRoot, 'components/issues/ImportExportModal.css'), 'utf8')
    expect(css).not.toMatch(/var\(\s*--text\s*[,)]/)
  })
})
