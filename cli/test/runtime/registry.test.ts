import { describe, it, expect } from 'vitest'
import { createDefaultRegistry } from '../../src/runtime/index.js'
import { RuntimeNotImplementedError } from '../../src/core/interfaces/runtime.js'
import { LOCAL_TENANT } from '../../src/core/tenant.js'
import { newTrace } from '../../src/core/tracer.js'

describe('createDefaultRegistry', () => {
  it('registers all four advertised adapters', () => {
    const reg = createDefaultRegistry()
    expect([...reg.adapters.keys()].sort()).toEqual(['api', 'claude-code', 'codex', 'grok-build'])
  })

  it('resolves claude-* models to claude-code', () => {
    const reg = createDefaultRegistry()
    expect(reg.resolve('claude-opus-4-7').id).toBe('claude-code')
    expect(reg.resolve('claude-sonnet-4-6').id).toBe('claude-code')
    expect(reg.resolve('claude-haiku-4-5-20251001').id).toBe('claude-code')
  })

  it('routes gpt-* and codex* models to the codex stub', () => {
    const reg = createDefaultRegistry()
    expect(reg.resolve('gpt-5.2').id).toBe('codex')
    expect(reg.resolve('codex-mini').id).toBe('codex')
  })

  it('routes grok* models to the grok-build stub', () => {
    const reg = createDefaultRegistry()
    expect(reg.resolve('grok-3').id).toBe('grok-build')
  })

  it('routes gemini/kimi/qwen models to the generic api stub', () => {
    const reg = createDefaultRegistry()
    expect(reg.resolve('gemini-3-pro').id).toBe('api')
    expect(reg.resolve('kimi-k2.5').id).toBe('api')
    expect(reg.resolve('qwen3-coder').id).toBe('api')
  })

  it('falls back to claude-code for unknown prefixes', () => {
    const reg = createDefaultRegistry()
    expect(reg.resolve('mystery-model').id).toBe('claude-code')
  })

  it('all stub adapters throw RuntimeNotImplementedError on invoke', async () => {
    const reg = createDefaultRegistry()
    const invocation = {
      tenant: LOCAL_TENANT,
      trace: newTrace(),
      skillName: 'whatever',
      prompt: '',
      model: 'x',
      allowedTools: [],
      cwd: '/tmp',
      env: {},
    }
    for (const id of ['codex', 'grok-build', 'api'] as const) {
      const adapter = reg.adapters.get(id)!
      await expect(adapter.invoke(invocation)).rejects.toBeInstanceOf(RuntimeNotImplementedError)
    }
  })

  it('honors overrides passed at construction', () => {
    const fake = {
      id: 'claude-code',
      async invoke() { throw new Error('test') },
    }
    const reg = createDefaultRegistry({ overrides: { 'claude-code': fake } })
    expect(reg.resolve('claude-opus-4-7')).toBe(fake)
  })
})
