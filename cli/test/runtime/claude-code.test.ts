import { describe, it, expect, vi } from 'vitest'
import { EventEmitter, Readable, Writable } from 'node:stream'
import { ClaudeCodeRuntime } from '../../src/runtime/claude-code.js'
import {
  RuntimeExecutionError,
  type RuntimeInvocation,
} from '../../src/core/interfaces/runtime.js'
import { LOCAL_TENANT } from '../../src/core/tenant.js'
import { newTrace } from '../../src/core/tracer.js'

interface FakeChildOptions {
  stdoutPayloads: string[]
  stderrPayloads?: string[]
  exitCode?: number | null
  exitSignal?: NodeJS.Signals | null
  /** Throw a synchronous spawn error after construction. */
  spawnError?: Error
}

/**
 * Build a fake ChildProcess that:
 *  - exposes stdin as a sink (so we can assert the prompt was piped in)
 *  - emits stdout/stderr chunks asynchronously
 *  - resolves a `close` event with the configured exit code
 *
 * Mirrors enough of node:child_process for ClaudeCodeRuntime's usage.
 */
function buildFakeChild(opts: FakeChildOptions) {
  const child = new EventEmitter() as EventEmitter & {
    stdin: Writable
    stdout: Readable
    stderr: Readable
    promptWritten: string
  }
  let promptWritten = ''
  child.stdin = new Writable({
    write(chunk, _enc, cb) {
      promptWritten += chunk.toString()
      cb()
    },
  })
  child.stdout = new Readable({ read() {} })
  child.stderr = new Readable({ read() {} })

  // We populate child.promptWritten after stdin closes so tests can read it.
  child.stdin.on('finish', () => { child.promptWritten = promptWritten })

  // Drive the lifecycle on next tick so listeners can attach first.
  setImmediate(() => {
    if (opts.spawnError) {
      child.emit('error', opts.spawnError)
      return
    }
    for (const chunk of opts.stdoutPayloads) {
      child.stdout.push(chunk)
    }
    child.stdout.push(null)
    for (const chunk of opts.stderrPayloads ?? []) {
      child.stderr.push(chunk)
    }
    child.stderr.push(null)
    child.emit('close', opts.exitCode ?? 0, opts.exitSignal ?? null)
  })

  return child
}

function makeInvocation(overrides: Partial<RuntimeInvocation> = {}): RuntimeInvocation {
  return {
    tenant: LOCAL_TENANT,
    trace: newTrace(),
    skillName: 'heartbeat',
    prompt: 'Today is 2026-05-27. Read and execute the skill defined in skills/heartbeat/SKILL.md',
    model: 'claude-opus-4-7',
    allowedTools: ['Read', 'Write', 'Bash(./notify:*)'],
    cwd: '/tmp/aeon-test',
    env: { PATH: '/usr/bin' },
    ...overrides,
  }
}

describe('ClaudeCodeRuntime', () => {
  it('id is "claude-code"', () => {
    expect(new ClaudeCodeRuntime().id).toBe('claude-code')
  })

  it('invokes the binary with the right args and parses JSON output', async () => {
    const recorded: { cmd: string; args: readonly string[] } = { cmd: '', args: [] }
    const fakeSpawn = vi.fn((cmd: string, args: readonly string[]) => {
      recorded.cmd = cmd
      recorded.args = args
      return buildFakeChild({
        stdoutPayloads: [JSON.stringify({
          result: 'heartbeat ran fine',
          usage: {
            input_tokens: 1200,
            output_tokens: 350,
            cache_read_input_tokens: 80,
            cache_creation_input_tokens: 0,
          },
        })],
      }) as never
    })

    const rt = new ClaudeCodeRuntime({ spawner: fakeSpawn as never })
    const out = await rt.invoke(makeInvocation())

    expect(recorded.cmd).toBe('claude')
    expect(recorded.args).toEqual([
      '-p', '-', '--output-format', 'json',
      '--model', 'claude-opus-4-7',
      '--allowedTools', 'Read,Write,Bash(./notify:*)',
    ])
    expect(out.text).toBe('heartbeat ran fine')
    expect(out.usage).toEqual({
      inputTokens: 1200,
      outputTokens: 350,
      cacheReadTokens: 80,
      cacheCreationTokens: 0,
      totalTokens: 1550,
    })
    expect(out.model).toBe('claude-opus-4-7')
  })

  it('respects the binary override', async () => {
    const recorded: { cmd: string } = { cmd: '' }
    const fakeSpawn = vi.fn((cmd: string) => {
      recorded.cmd = cmd
      return buildFakeChild({ stdoutPayloads: [JSON.stringify({ result: 'x', usage: {} })] }) as never
    })
    const rt = new ClaudeCodeRuntime({ binary: '/opt/claude/bin/claude', spawner: fakeSpawn as never })
    await rt.invoke(makeInvocation())
    expect(recorded.cmd).toBe('/opt/claude/bin/claude')
  })

  it('writes the prompt to the child stdin', async () => {
    let captured: EventEmitter | null = null
    const fakeSpawn = vi.fn(() => {
      const child = buildFakeChild({ stdoutPayloads: [JSON.stringify({ result: 'ok', usage: {} })] })
      captured = child
      return child as never
    })
    const rt = new ClaudeCodeRuntime({ spawner: fakeSpawn as never })
    await rt.invoke(makeInvocation({ prompt: 'PROMPT_CONTENT' }))
    // The fake records promptWritten after stdin closes.
    expect((captured as unknown as { promptWritten?: string })!.promptWritten).toBe('PROMPT_CONTENT')
  })

  it('streams stdout chunks to onChunk when provided', async () => {
    const chunks: string[] = []
    const fakeSpawn = vi.fn(() => buildFakeChild({
      stdoutPayloads: ['{"res', 'ult": "', 'streamed"', ', "usage": {}}'],
    }) as never)
    const rt = new ClaudeCodeRuntime({ spawner: fakeSpawn as never })
    const out = await rt.invoke(makeInvocation({ onChunk: (c) => chunks.push(c) }))
    expect(chunks.join('')).toBe('{"result": "streamed", "usage": {}}')
    expect(out.text).toBe('streamed')
  })

  it('throws RuntimeExecutionError on non-zero exit and exposes a short signature', async () => {
    const fakeSpawn = vi.fn(() => buildFakeChild({
      stdoutPayloads: [],
      stderrPayloads: ['boom\n'.repeat(120)],
      exitCode: 1,
    }) as never)
    const rt = new ClaudeCodeRuntime({ spawner: fakeSpawn as never })
    let caught: unknown
    try {
      await rt.invoke(makeInvocation())
    } catch (err) {
      caught = err
    }
    expect(caught).toBeInstanceOf(RuntimeExecutionError)
    const err = caught as RuntimeExecutionError
    expect(err.adapter).toBe('claude-code')
    expect(err.signature.length).toBeLessThanOrEqual(200)
    expect(err.signature).toContain('boom')
    expect(err.stderr).toContain('boom')
  })

  it('throws RuntimeExecutionError when JSON output is malformed', async () => {
    const fakeSpawn = vi.fn(() => buildFakeChild({
      stdoutPayloads: ['not json at all'],
    }) as never)
    const rt = new ClaudeCodeRuntime({ spawner: fakeSpawn as never })
    await expect(rt.invoke(makeInvocation())).rejects.toMatchObject({
      name: 'RuntimeExecutionError',
      adapter: 'claude-code',
    })
  })

  it('throws RuntimeExecutionError when spawn errors synchronously', async () => {
    const fakeSpawn = vi.fn(() => buildFakeChild({
      stdoutPayloads: [],
      spawnError: new Error('ENOENT: claude not found'),
    }) as never)
    const rt = new ClaudeCodeRuntime({ spawner: fakeSpawn as never })
    await expect(rt.invoke(makeInvocation())).rejects.toMatchObject({
      name: 'RuntimeExecutionError',
      signature: expect.stringContaining('ENOENT'),
    })
  })

  it('handles missing usage fields by defaulting to zero', async () => {
    const fakeSpawn = vi.fn(() => buildFakeChild({
      stdoutPayloads: [JSON.stringify({ result: 'ok' })],
    }) as never)
    const rt = new ClaudeCodeRuntime({ spawner: fakeSpawn as never })
    const out = await rt.invoke(makeInvocation())
    expect(out.usage).toEqual({
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheCreationTokens: 0,
      totalTokens: 0,
    })
  })

  it('child trace is anchored under the caller trace', async () => {
    const fakeSpawn = vi.fn(() => buildFakeChild({
      stdoutPayloads: [JSON.stringify({ result: 'ok', usage: {} })],
    }) as never)
    const rt = new ClaudeCodeRuntime({ spawner: fakeSpawn as never })
    const callerTrace = newTrace()
    const out = await rt.invoke(makeInvocation({ trace: callerTrace }))
    expect(out.trace.traceId).toBe(callerTrace.traceId)
    expect(out.trace.parentSpanId).toBe(callerTrace.spanId)
    expect(out.trace.spanId).not.toBe(callerTrace.spanId)
  })
})
