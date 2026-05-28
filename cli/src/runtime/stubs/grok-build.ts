/**
 * GrokBuildRuntime — STUB adapter. See codex.ts for the rationale.
 */
import { type Runtime, type RuntimeInvocation, type RuntimeResult, RuntimeNotImplementedError } from '../../core/interfaces/runtime.js'

export class GrokBuildRuntime implements Runtime {
  readonly id = 'grok-build'
  async invoke(_call: RuntimeInvocation): Promise<RuntimeResult> {
    throw new RuntimeNotImplementedError(
      this.id,
      'Grok adapter is a stub — set a Claude-backed model in aeon.yml or pass --model with a claude-* identifier',
    )
  }
}
