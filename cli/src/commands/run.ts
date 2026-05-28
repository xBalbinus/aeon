/**
 * `aeon run <skill>` — execute a single skill via the runtime interface.
 *
 * Replicates the work done by `.github/workflows/aeon.yml` Run step
 * (lines 242–509), minus the GHA-only concerns (cron-state writes, Fleet
 * Watcher pre/postflight, json-render conversion, notify-pending drain).
 * Those land in W4 alongside the scheduler/chain extraction.
 */
import { access } from 'node:fs/promises'
import { join, resolve as resolvePath } from 'node:path'
import type { Logger } from '../core/logger.js'
import { newTrace } from '../core/tracer.js'
import type { TenantContext } from '../core/tenant.js'
import { LOCAL_TENANT } from '../core/tenant.js'
import { loadConfig, resolveModel, type AeonConfig } from '../core/config.js'
import type { Runtime, RuntimeResult } from '../core/interfaces/runtime.js'
import { createDefaultRegistry, type RuntimeRegistry } from '../runtime/index.js'
import { buildPrompt, readChainContext, DEFAULT_ALLOWED_TOOLS } from './prompt.js'

const SKILL_NAME_PATTERN = /^[a-zA-Z0-9_-]+$/

export interface RunCommandOptions {
  /** Skill directory name. */
  skillName: string
  /** Optional CLI `--model` override. */
  modelOverride?: string
  /** Optional `--var` argument passed through to the skill. */
  var?: string
  /** Optional path to a chain context file. */
  chainContextFile?: string
  /** Working directory — defaults to process.cwd(). */
  cwd?: string
  /** Path to aeon.yml — defaults to `<cwd>/aeon.yml`. */
  configPath?: string
  /** Tenant on whose behalf we're running. Defaults to LOCAL_TENANT. */
  tenant?: TenantContext
  /** Subset of process.env to pass through. Defaults to process.env. */
  env?: Readonly<Record<string, string | undefined>>
  /** Runtime registry — injectable for tests. Defaults to `createDefaultRegistry`. */
  registry?: RuntimeRegistry
  /** Logger — defaults to a no-op logger so the command stays quiet by default. */
  logger?: Logger
  /** Override "today" — useful for deterministic tests. Defaults to UTC today. */
  today?: string
}

export interface RunCommandResult {
  readonly skillName: string
  readonly model: string
  readonly adapter: string
  readonly result: RuntimeResult
}

export class SkillNotFoundError extends Error {
  readonly skillName: string
  readonly path: string
  constructor(skillName: string, path: string) {
    super(`Skill "${skillName}" not found at ${path}`)
    this.name = 'SkillNotFoundError'
    this.skillName = skillName
    this.path = path
  }
}

export class InvalidSkillNameError extends Error {
  constructor(name: string) {
    super(`Invalid skill name "${name}" — must match ^[a-zA-Z0-9_-]+$`)
    this.name = 'InvalidSkillNameError'
  }
}

function utcToday(): string {
  const now = new Date()
  const y = now.getUTCFullYear()
  const m = String(now.getUTCMonth() + 1).padStart(2, '0')
  const d = String(now.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function sanitizeEnv(env: Readonly<Record<string, string | undefined>>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(env)) {
    if (typeof v === 'string') out[k] = v
  }
  return out
}

export async function runSkill(opts: RunCommandOptions): Promise<RunCommandResult> {
  if (!SKILL_NAME_PATTERN.test(opts.skillName)) {
    throw new InvalidSkillNameError(opts.skillName)
  }

  const cwd = opts.cwd ?? process.cwd()
  const tenant = opts.tenant ?? LOCAL_TENANT
  const configPath = opts.configPath ?? join(cwd, 'aeon.yml')
  const env = opts.env ? sanitizeEnv(opts.env) : sanitizeEnv(process.env)

  const skillDir = resolvePath(cwd, 'skills', opts.skillName)
  const skillFile = join(skillDir, 'SKILL.md')
  try {
    await access(skillFile)
  } catch {
    throw new SkillNotFoundError(opts.skillName, skillFile)
  }

  const config: AeonConfig = await loadConfig(configPath)
  const model = resolveModel(config, opts.skillName, opts.modelOverride)
  const trace = newTrace()
  const logger = opts.logger?.child({
    skill: opts.skillName,
    model,
    tenant: tenant.id,
    trace_id: trace.traceId,
  })

  const registry = opts.registry ?? createDefaultRegistry()
  const runtime: Runtime = registry.resolve(model)

  logger?.info('run.start', { adapter: runtime.id })

  const chainContext = await readChainContext(opts.chainContextFile)
  const prompt = buildPrompt({
    today: opts.today ?? utcToday(),
    skillName: opts.skillName,
    var: opts.var,
    chainContext,
  })

  try {
    const result = await runtime.invoke({
      tenant,
      trace,
      skillName: opts.skillName,
      prompt,
      model,
      allowedTools: [...DEFAULT_ALLOWED_TOOLS],
      cwd,
      env,
    })

    logger?.info('run.success', {
      adapter: runtime.id,
      input_tokens: result.usage.inputTokens,
      output_tokens: result.usage.outputTokens,
      total_tokens: result.usage.totalTokens,
    })

    return {
      skillName: opts.skillName,
      model,
      adapter: runtime.id,
      result,
    }
  } catch (err) {
    logger?.error('run.failure', {
      adapter: runtime.id,
      error: (err as Error).message,
    })
    throw err
  }
}
