/**
 * GenericApiRuntime — STUB adapter for the catch-all "api" runtime slot
 * (intended for arbitrary HTTP-served models). See codex.ts for rationale.
 */
import { type Runtime, type RuntimeInvocation, type RuntimeResult, RuntimeNotImplementedError } from '../../core/interfaces/runtime.js'

export class GenericApiRuntime implements Runtime {
  readonly id = 'api'
  async invoke(_call: RuntimeInvocation): Promise<RuntimeResult> {
    throw new RuntimeNotImplementedError(
      this.id,
      'Generic API adapter is a stub — set a Claude-backed model in aeon.yml or pass --model with a claude-* identifier',
    )
  }
}
