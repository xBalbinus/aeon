/**
 * Runtime — the abstraction for invoking an LLM-backed skill.
 *
 * Every skill execution path (CLI `aeon run`, the W4 scheduler, the W5
 * Flue HTTP server, the W6 daemon, the future Aeon Cloud) goes through
 * this interface. New runtime adapters (codex, grok-build, generic api)
 * conform to the same contract — the rest of the system doesn't know
 * which one is wired up.
 *
 * The first impl, `ClaudeCodeRuntime`, wraps `claude -p` and mirrors
 * the behavior of `.github/workflows/aeon.yml` lines 245–509 exactly.
 */
import type { TenantContext } from '../tenant.js'
import type { TraceContext } from '../tracer.js'

/** Tools the runtime is permitted to expose to the skill. */
export type AllowedTool = string

export interface RuntimeInvocation {
  /** Tenant on whose behalf we're invoking. */
  readonly tenant: TenantContext
  /** Active trace context. The runtime will create a child span. */
  readonly trace: TraceContext
  /** Skill name (matches a directory under skills/). */
  readonly skillName: string
  /** Fully assembled prompt that the runtime hands to the LLM. */
  readonly prompt: string
  /** Resolved model identifier (e.g. `claude-opus-4-7`). */
  readonly model: string
  /**
   * Allowlist of tools the skill may call. Format matches Claude Code's
   * `--allowedTools` (e.g. `"Read,Write,Bash(curl:*),Bash(./notify:*)"`).
   */
  readonly allowedTools: AllowedTool[]
  /**
   * Working directory for the underlying process. Used so the skill can
   * resolve relative paths (e.g. `skills/heartbeat/SKILL.md`).
   */
  readonly cwd: string
  /**
   * Environment variables to expose to the runtime subprocess. In W2 this
   * will be filtered by the SecretVault based on the skill's declared
   * `secrets:` frontmatter; in W1 we pass through the caller's choice.
   */
  readonly env: Readonly<Record<string, string>>
  /**
   * Optional sink for streaming output. If absent, the runtime buffers.
   * In W5 this is wired to SSE for Flue.
   */
  readonly onChunk?: (chunk: string) => void
}

export interface RuntimeUsage {
  readonly inputTokens: number
  readonly outputTokens: number
  readonly cacheReadTokens: number
  readonly cacheCreationTokens: number
  readonly totalTokens: number
}

export interface RuntimeResult {
  /** The skill's text output (Claude's `.result` field). */
  readonly text: string
  /** Token usage breakdown. */
  readonly usage: RuntimeUsage
  /** Trace context that wrapped the runtime call. */
  readonly trace: TraceContext
  /** Model the runtime actually used (may differ from request if rerouted). */
  readonly model: string
}

/**
 * Thrown when a runtime adapter is invoked but not implemented (stub
 * adapters like codex/grok-build/api in W1).
 */
export class RuntimeNotImplementedError extends Error {
  readonly adapter: string
  constructor(adapter: string, hint?: string) {
    super(
      `Runtime adapter "${adapter}" is not implemented in this build` +
        (hint ? ` — ${hint}` : ''),
    )
    this.name = 'RuntimeNotImplementedError'
    this.adapter = adapter
  }
}

/**
 * Thrown when the runtime executes but the underlying LLM call fails
 * (non-zero exit, malformed output, network error).
 */
export class RuntimeExecutionError extends Error {
  readonly adapter: string
  /** Short error signature suitable for `memory/cron-state.json#last_error`. */
  readonly signature: string
  readonly stderr?: string
  constructor(adapter: string, message: string, signature: string, stderr?: string) {
    super(message)
    this.name = 'RuntimeExecutionError'
    this.adapter = adapter
    this.signature = signature
    this.stderr = stderr
  }
}

export interface Runtime {
  /** Stable identifier for this adapter (e.g. `"claude-code"`). */
  readonly id: string
  /**
   * Invoke the runtime synchronously (resolves once the skill finishes).
   * Throws `RuntimeExecutionError` on failure, `RuntimeNotImplementedError`
   * if the adapter is a stub.
   */
  invoke(call: RuntimeInvocation): Promise<RuntimeResult>
}
