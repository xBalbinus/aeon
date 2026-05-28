import { describe, it, expect } from 'vitest'
import { parseConfig, resolveModel } from '../../src/core/config.js'

const SAMPLE = `
model: claude-opus-4-7
gateway:
  provider: direct

skills:
  heartbeat:
    enabled: true
    schedule: "0 */8 * * *"
  article:
    enabled: false
    schedule: "0 14 * * *"
  token-report:
    enabled: true
    schedule: "30 12 * * *"
    model: claude-sonnet-4-6
    var: solana

chains:
  morning:
    schedule: "0 7 * * *"
    on_error: fail-fast
    steps:
      - parallel: [token-movers, hacker-news-digest]
      - skill: morning-brief
        consume: [token-movers, hacker-news-digest]
`

describe('parseConfig', () => {
  it('reads the top-level model', () => {
    const cfg = parseConfig(SAMPLE)
    expect(cfg.model).toBe('claude-opus-4-7')
  })

  it('reads the gateway provider with direct as default', () => {
    expect(parseConfig(SAMPLE).gateway.provider).toBe('direct')
    expect(parseConfig('model: x\n').gateway.provider).toBe('direct')
    expect(parseConfig('gateway:\n  provider: bankr\n').gateway.provider).toBe('bankr')
  })

  it('parses each skill with enabled, schedule, var, model', () => {
    const cfg = parseConfig(SAMPLE)
    expect(cfg.skills.heartbeat).toEqual({
      enabled: true, schedule: '0 */8 * * *', var: '', model: '',
    })
    expect(cfg.skills.article).toEqual({
      enabled: false, schedule: '0 14 * * *', var: '', model: '',
    })
    expect(cfg.skills['token-report']).toEqual({
      enabled: true, schedule: '30 12 * * *', var: 'solana', model: 'claude-sonnet-4-6',
    })
  })

  it('parses chain definitions with parallel + consume', () => {
    const cfg = parseConfig(SAMPLE)
    const chain = cfg.chains.morning
    expect(chain.schedule).toBe('0 7 * * *')
    expect(chain.on_error).toBe('fail-fast')
    expect(chain.steps.length).toBe(2)
    expect(chain.steps[0]!.parallel).toEqual(['token-movers', 'hacker-news-digest'])
    expect(chain.steps[1]!.skill).toBe('morning-brief')
    expect(chain.steps[1]!.consume).toEqual(['token-movers', 'hacker-news-digest'])
  })

  it('defaults on_error to fail-fast when omitted', () => {
    const cfg = parseConfig(`
chains:
  c:
    schedule: "0 0 * * *"
    steps:
      - skill: heartbeat
`)
    expect(cfg.chains.c!.on_error).toBe('fail-fast')
  })

  it('honors on_error: continue', () => {
    const cfg = parseConfig(`
chains:
  c:
    schedule: "0 0 * * *"
    on_error: continue
    steps:
      - skill: heartbeat
`)
    expect(cfg.chains.c!.on_error).toBe('continue')
  })

  it('survives empty config gracefully', () => {
    const cfg = parseConfig('')
    expect(cfg.model).toBe('claude-opus-4-7')
    expect(cfg.skills).toEqual({})
    expect(cfg.chains).toEqual({})
  })
})

describe('resolveModel', () => {
  const cfg = parseConfig(SAMPLE)

  it('uses CLI override when present and not the GHA sentinel', () => {
    expect(resolveModel(cfg, 'heartbeat', 'claude-haiku-4-5-20251001')).toBe('claude-haiku-4-5-20251001')
  })

  it('ignores the GHA "(config default)" sentinel', () => {
    expect(resolveModel(cfg, 'token-report', '(config default)')).toBe('claude-sonnet-4-6')
  })

  it('falls back to per-skill override before top-level', () => {
    expect(resolveModel(cfg, 'token-report')).toBe('claude-sonnet-4-6')
  })

  it('falls back to top-level model when no per-skill override', () => {
    expect(resolveModel(cfg, 'heartbeat')).toBe('claude-opus-4-7')
  })

  it('falls back to the hardcoded default when nothing is set', () => {
    const empty = parseConfig('')
    expect(resolveModel({ ...empty, model: '' }, 'unknown')).toBe('claude-opus-4-7')
  })
})
