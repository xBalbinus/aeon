/**
 * Runtime registry — resolves a model identifier to the right adapter.
 *
 * Selection rule: a model id whose prefix matches `claude-` routes to
 * ClaudeCodeRuntime. Other prefixes that the workflow advertises map to
 * their stub adapters. Unrecognized prefixes fall back to ClaudeCodeRuntime
 * (so a custom claude-* alias still works) and the adapter itself decides
 * whether to error.
 */
import type { Runtime } from '../core/interfaces/runtime.js'
import { ClaudeCodeRuntime, type ClaudeCodeRuntimeOptions } from './claude-code.js'
import { CodexRuntime } from './stubs/codex.js'
import { GrokBuildRuntime } from './stubs/grok-build.js'
import { GenericApiRuntime } from './stubs/api.js'

export { ClaudeCodeRuntime, type ClaudeCodeRuntimeOptions }
export { CodexRuntime, GrokBuildRuntime, GenericApiRuntime }

export interface RuntimeRegistry {
  /** All adapters by id. */
  readonly adapters: ReadonlyMap<string, Runtime>
  /** Resolve the adapter for a given model identifier. */
  resolve(model: string): Runtime
}

export interface RuntimeRegistryOptions {
  claude?: ClaudeCodeRuntimeOptions
  /** Override individual adapters (for tests or alternative impls). */
  overrides?: Partial<Record<string, Runtime>>
}

export function createDefaultRegistry(opts: RuntimeRegistryOptions = {}): RuntimeRegistry {
  const adapters = new Map<string, Runtime>([
    ['claude-code', new ClaudeCodeRuntime(opts.claude)],
    ['codex', new CodexRuntime()],
    ['grok-build', new GrokBuildRuntime()],
    ['api', new GenericApiRuntime()],
  ])
  if (opts.overrides) {
    for (const [id, impl] of Object.entries(opts.overrides)) {
      if (impl) adapters.set(id, impl)
    }
  }

  return {
    adapters,
    resolve(model: string): Runtime {
      const lower = model.toLowerCase()
      if (lower.startsWith('claude-')) return mustGet(adapters, 'claude-code')
      if (lower.startsWith('codex') || lower.startsWith('gpt-')) return mustGet(adapters, 'codex')
      if (lower.startsWith('grok')) return mustGet(adapters, 'grok-build')
      if (lower.startsWith('kimi') || lower.startsWith('qwen') || lower.startsWith('gemini')) {
        return mustGet(adapters, 'api')
      }
      // Default: assume claude-code so unknown claude-* aliases keep working.
      return mustGet(adapters, 'claude-code')
    },
  }
}

function mustGet(adapters: Map<string, Runtime>, id: string): Runtime {
  const adapter = adapters.get(id)
  if (!adapter) throw new Error(`Runtime adapter "${id}" not registered`)
  return adapter
}
