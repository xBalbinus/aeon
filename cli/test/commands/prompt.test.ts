import { describe, it, expect } from 'vitest'
import { buildPrompt, DEFAULT_ALLOWED_TOOLS } from '../../src/commands/prompt.js'

describe('buildPrompt', () => {
  it('matches the workflow base shape when no var or chain context', () => {
    const p = buildPrompt({ today: '2026-05-27', skillName: 'heartbeat' })
    expect(p).toBe(
      'Today is 2026-05-27. Read and execute the skill defined in skills/heartbeat/SKILL.md',
    )
  })

  it('appends a var override block after the base prompt', () => {
    const p = buildPrompt({ today: '2026-05-27', skillName: 'article', var: 'rust' })
    expect(p).toBe(
      'Today is 2026-05-27. Read and execute the skill defined in skills/article/SKILL.md\n' +
      '\n' +
      'Use this variable (override the default in the skill file):\n' +
      'var=rust',
    )
  })

  it('injects chain context with the workflow-style heading', () => {
    const p = buildPrompt({
      today: '2026-05-27',
      skillName: 'morning-brief',
      chainContext: 'TOKEN_MOVERS_OUTPUT\nHN_DIGEST_OUTPUT',
    })
    expect(p).toBe(
      'Today is 2026-05-27.\n' +
      '\n' +
      '## Context from prior chain steps\n' +
      'TOKEN_MOVERS_OUTPUT\nHN_DIGEST_OUTPUT\n' +
      '\n' +
      'Read and execute the skill defined in skills/morning-brief/SKILL.md\n' +
      'Use the chain context above instead of re-running those skills. Synthesize and build on their outputs.',
    )
  })

  it('appends var to the chain context shape too', () => {
    const p = buildPrompt({
      today: '2026-05-27',
      skillName: 'morning-brief',
      chainContext: 'context body',
      var: 'focus=v2',
    })
    expect(p).toContain('## Context from prior chain steps\ncontext body')
    expect(p.endsWith('var=focus=v2')).toBe(true)
  })

  it('treats empty string var as no override (matches workflow [-n "$VAR"] guard)', () => {
    const p = buildPrompt({ today: '2026-05-27', skillName: 'x', var: '' })
    expect(p).not.toContain('Use this variable')
  })

  it('treats empty string chain context as no context', () => {
    const p = buildPrompt({ today: '2026-05-27', skillName: 'x', chainContext: '' })
    expect(p).not.toContain('## Context from prior chain steps')
  })
})

describe('DEFAULT_ALLOWED_TOOLS', () => {
  it('matches the workflow allowedTools surface exactly', () => {
    // Sourced from .github/workflows/aeon.yml lines 451-456.
    expect(DEFAULT_ALLOWED_TOOLS).toEqual([
      'Read', 'Write', 'Edit', 'Glob', 'Grep', 'WebFetch', 'WebSearch',
      'Bash(curl:*)', 'Bash(gh:*)', 'Bash(git:*)', 'Bash(jq:*)',
      'Bash(./notify:*)', 'Bash(./notify-jsonrender:*)',
      'Bash(mkdir:*)', 'Bash(ls:*)', 'Bash(cat:*)', 'Bash(chmod:*)',
      'Bash(date:*)', 'Bash(echo:*)', 'Bash(node:*)', 'Bash(npm:*)', 'Bash(npx:*)',
      'Bash(head:*)', 'Bash(tail:*)', 'Bash(wc:*)', 'Bash(sort:*)', 'Bash(grep:*)',
    ])
  })

  it('is frozen to prevent accidental mutation', () => {
    expect(Object.isFrozen(DEFAULT_ALLOWED_TOOLS)).toBe(true)
  })
})
