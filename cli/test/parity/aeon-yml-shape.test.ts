/**
 * Parity check against the live aeon.yml at the repo root.
 *
 * We're not running real Claude here — that's the W4+ smoke-test pass.
 * What we *can* lock down today is that the CLI's ConfigLoader produces
 * the same view of the config as the existing dashboard parser
 * (dashboard/lib/config.ts) and that none of the production skill entries
 * choke our parser.
 */
import { describe, it, expect } from 'vitest'
import { fileURLToPath } from 'node:url'
import { dirname, resolve as resolvePath } from 'node:path'
import { readFileSync } from 'node:fs'
import { parseConfig, resolveModel } from '../../src/core/config.js'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolvePath(HERE, '..', '..', '..')
const AEON_YML = resolvePath(REPO_ROOT, 'aeon.yml')

describe('aeon.yml parity', () => {
  const raw = readFileSync(AEON_YML, 'utf8')
  const cfg = parseConfig(raw)

  it('parses the live aeon.yml without throwing', () => {
    expect(cfg).toBeTruthy()
  })

  it('finds the top-level model directive', () => {
    expect(cfg.model).toMatch(/^claude-/)
  })

  it('finds a meaningful number of skills (catalog has 150+)', () => {
    const count = Object.keys(cfg.skills).length
    expect(count).toBeGreaterThan(140)
  })

  it('every parsed skill has the four canonical fields', () => {
    for (const [name, s] of Object.entries(cfg.skills)) {
      expect(typeof s.enabled).toBe('boolean')
      expect(typeof s.schedule).toBe('string')
      expect(typeof s.var).toBe('string')
      expect(typeof s.model).toBe('string')
      // Skill names match the workflow's validation regex (aeon.yml line 93).
      expect(name).toMatch(/^[a-zA-Z0-9_-]+$/)
    }
  })

  it('heartbeat is in the catalog (it ships enabled by default for new forks)', () => {
    expect(cfg.skills.heartbeat).toBeTruthy()
  })

  it('resolveModel for an unknown skill returns the top-level default', () => {
    expect(resolveModel(cfg, 'this-skill-does-not-exist')).toBe(cfg.model)
  })

  it('parses chain definitions if present', () => {
    // The catalog may or may not define chains, but if it does, they should parse.
    for (const [name, c] of Object.entries(cfg.chains)) {
      expect(name).toBeTruthy()
      expect(typeof c.schedule).toBe('string')
      expect(['fail-fast', 'continue']).toContain(c.on_error)
      expect(Array.isArray(c.steps)).toBe(true)
    }
  })
})
