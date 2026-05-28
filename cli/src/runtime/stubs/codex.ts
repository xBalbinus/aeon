/**
 * CodexRuntime — STUB adapter.
 *
 * The `workflow_dispatch` UI in `.github/workflows/aeon.yml` lines 18–25
 * already lists codex/grok-build/api as model options, but no backend exists
 * for them. We ship a conformant stub so callers get a clear error instead
 * of a mysterious failure, and so future work just swaps in a real impl
 * without touching the rest of the system.
 */
import { type Runtime, type RuntimeInvocation, type RuntimeResult, RuntimeNotImplementedError } from '../../core/interfaces/runtime.js'

export class CodexRuntime implements Runtime {
  readonly id = 'codex'
  async invoke(_call: RuntimeInvocation): Promise<RuntimeResult> {
    throw new RuntimeNotImplementedError(
      this.id,
      'Codex adapter is a stub — set a Claude-backed model in aeon.yml or pass --model with a claude-* identifier',
    )
  }
}
