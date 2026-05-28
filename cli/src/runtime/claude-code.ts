/**
 * ClaudeCodeRuntime — wraps `claude -p` to invoke a skill.
 *
 * Behavior mirrors `.github/workflows/aeon.yml` Run step (lines 245–509):
 *
 *   - Reads bytes from stdin as the prompt
 *   - Passes `--model` and `--allowedTools`
 *   - Uses `--output-format json` so we can parse `.result` and `.usage.*`
 *   - Captures stderr for error signatures
 *   - Throws RuntimeExecutionError on non-zero exit or malformed output
 *
 * The subprocess command (`claude -p -`) is injectable so tests can swap
 * in a fake binary without monkey-patching child_process or making real
 * API calls.
 */
import { spawn, type SpawnOptions, type ChildProcess } from 'node:child_process'
import { childSpan } from '../core/tracer.js'
import {
  type Runtime,
  type RuntimeInvocation,
  type RuntimeResult,
  type RuntimeUsage,
  RuntimeExecutionError,
} from '../core/interfaces/runtime.js'

const ADAPTER_ID = 'claude-code'
const DEFAULT_BINARY = 'claude'
const DEFAULT_ARGS = ['-p', '-', '--output-format', 'json']
const ERROR_SIGNATURE_MAX = 200

export interface ClaudeCodeRuntimeOptions {
  /** Override the `claude` binary path. Default: `"claude"` on PATH. */
  binary?: string
  /**
   * Subprocess spawner — injectable for testing. Default: node's spawn.
   * Tests pass a fake spawner that simulates the binary's behavior.
   */
  spawner?: typeof spawn
}

interface ParsedClaudeJson {
  result?: string
  usage?: {
    input_tokens?: number
    output_tokens?: number
    cache_read_input_tokens?: number
    cache_creation_input_tokens?: number
  }
}

function parseUsage(parsed: ParsedClaudeJson): RuntimeUsage {
  const inputTokens = parsed.usage?.input_tokens ?? 0
  const outputTokens = parsed.usage?.output_tokens ?? 0
  const cacheReadTokens = parsed.usage?.cache_read_input_tokens ?? 0
  const cacheCreationTokens = parsed.usage?.cache_creation_input_tokens ?? 0
  return {
    inputTokens,
    outputTokens,
    cacheReadTokens,
    cacheCreationTokens,
    totalTokens: inputTokens + outputTokens,
  }
}

function compactSignature(text: string): string {
  // Matches aeon.yml line 487: `tail -c 500 | tr '\n' ' ' | cut -c1-200`
  const tail = text.length > 500 ? text.slice(-500) : text
  const oneLine = tail.replace(/\n/g, ' ').replace(/\s+/g, ' ').trim()
  return oneLine.slice(0, ERROR_SIGNATURE_MAX)
}

export class ClaudeCodeRuntime implements Runtime {
  readonly id = ADAPTER_ID
  private readonly binary: string
  private readonly spawner: typeof spawn

  constructor(opts: ClaudeCodeRuntimeOptions = {}) {
    this.binary = opts.binary ?? DEFAULT_BINARY
    this.spawner = opts.spawner ?? spawn
  }

  async invoke(call: RuntimeInvocation): Promise<RuntimeResult> {
    const span = childSpan(call.trace)
    const args = [
      ...DEFAULT_ARGS,
      '--model', call.model,
      '--allowedTools', call.allowedTools.join(','),
    ]

    const spawnOpts: SpawnOptions = {
      cwd: call.cwd,
      env: { ...call.env },
      stdio: ['pipe', 'pipe', 'pipe'],
    }

    let stdout = ''
    let stderr = ''

    const child: ChildProcess = this.spawner(this.binary, args, spawnOpts)

    if (!child.stdin || !child.stdout || !child.stderr) {
      throw new RuntimeExecutionError(
        ADAPTER_ID,
        'spawned process is missing stdio streams',
        'missing-stdio',
      )
    }

    // Write the prompt to the child's stdin, mirroring `echo "$PROMPT" | claude -p -`.
    child.stdin.write(call.prompt)
    child.stdin.end()

    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => {
      stdout += chunk
      call.onChunk?.(chunk)
    })

    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (chunk: string) => {
      stderr += chunk
    })

    const exitInfo = await new Promise<{ code: number | null; signal: NodeJS.Signals | null; err?: Error }>(
      (resolve) => {
        child.on('error', (err) => resolve({ code: null, signal: null, err }))
        child.on('close', (code, signal) => resolve({ code, signal }))
      },
    )

    if (exitInfo.err) {
      const sig = compactSignature(exitInfo.err.message)
      throw new RuntimeExecutionError(
        ADAPTER_ID,
        `failed to spawn claude binary: ${exitInfo.err.message}`,
        sig,
      )
    }

    if (exitInfo.code !== 0) {
      // Combine stdout+stderr for the signature, matching the workflow:
      // `claude -p ... 2>&1` → both streams capture into CLAUDE_OUTPUT.
      const combined = (stderr + stdout).trim() || `exit ${exitInfo.code}`
      const sig = compactSignature(combined)
      throw new RuntimeExecutionError(
        ADAPTER_ID,
        `claude exited with code ${exitInfo.code}`,
        sig,
        stderr,
      )
    }

    let parsed: ParsedClaudeJson
    try {
      parsed = JSON.parse(stdout) as ParsedClaudeJson
    } catch {
      const sig = compactSignature(stdout)
      throw new RuntimeExecutionError(
        ADAPTER_ID,
        'claude output was not valid JSON (--output-format json expected)',
        sig,
        stderr,
      )
    }

    const text = parsed.result ?? ''
    return {
      text,
      usage: parseUsage(parsed),
      trace: span,
      model: call.model,
    }
  }
}
