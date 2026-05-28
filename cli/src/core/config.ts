/**
 * ConfigLoader — parses aeon.yml into a typed AeonConfig.
 *
 * Mirrors the dashboard's `dashboard/lib/config.ts` shape so we don't
 * diverge from the existing UI source-of-truth. In W6 the dashboard
 * switches to calling the CLI for config reads, retiring its own parser.
 */
import { readFile } from 'node:fs/promises'
import { parseDocument, isMap, isSeq, isScalar } from 'yaml'

export interface SkillConfig {
  enabled: boolean
  schedule: string
  /** Optional default `var` value passed to the skill. */
  var: string
  /** Per-skill model override. */
  model: string
}

export type GatewayProvider = 'direct' | 'bankr'

export interface GatewayConfig {
  provider: GatewayProvider
}

export interface ChainStep {
  /** A single skill to run at this step. */
  skill?: string
  /** Multiple skills to run concurrently at this step. */
  parallel?: string[]
  /** Skill names whose outputs should be injected as context. */
  consume?: string[]
}

export interface ChainConfig {
  schedule: string
  on_error: 'fail-fast' | 'continue'
  steps: ChainStep[]
}

export interface AeonConfig {
  /** Default model — used when neither CLI flag nor per-skill override is set. */
  model: string
  gateway: GatewayConfig
  jsonrenderEnabled: boolean
  skills: Record<string, SkillConfig>
  chains: Record<string, ChainConfig>
}

const DEFAULT_MODEL = 'claude-opus-4-7'

function readScalar(node: unknown): string | undefined {
  if (isScalar(node) && typeof node.value === 'string') return node.value
  if (typeof node === 'string') return node
  return undefined
}

function readBool(node: unknown, fallback: boolean): boolean {
  if (isScalar(node) && typeof node.value === 'boolean') return node.value
  if (typeof node === 'boolean') return node
  return fallback
}

function readSeqOfStrings(node: unknown): string[] {
  if (!isSeq(node)) return []
  const out: string[] = []
  for (const item of node.items) {
    const v = readScalar(item)
    if (v) out.push(v)
  }
  return out
}

export function parseConfig(raw: string): AeonConfig {
  const doc = parseDocument(raw)

  const topModel = readScalar(doc.get('model')) ?? DEFAULT_MODEL

  // gateway: { provider: ... }
  const gatewayNode = doc.get('gateway')
  let gatewayProvider: GatewayProvider = 'direct'
  if (isMap(gatewayNode)) {
    const p = readScalar(gatewayNode.get('provider'))
    if (p === 'bankr') gatewayProvider = 'bankr'
  }

  const jsonrenderEnabled = readBool(doc.get('jsonrenderEnabled'), true)

  // skills: { name: { enabled, schedule, var, model } }
  const skills: Record<string, SkillConfig> = {}
  const skillsNode = doc.get('skills')
  if (isMap(skillsNode)) {
    for (const item of skillsNode.items) {
      if (!isScalar(item.key)) continue
      const name = String(item.key.value)
      const v = item.value
      if (!isMap(v)) continue
      skills[name] = {
        enabled: readBool(v.get('enabled'), false),
        schedule: readScalar(v.get('schedule')) ?? '',
        var: readScalar(v.get('var')) ?? '',
        model: readScalar(v.get('model')) ?? '',
      }
    }
  }

  // chains: { name: { schedule, on_error, steps: [...] } }
  const chains: Record<string, ChainConfig> = {}
  const chainsNode = doc.get('chains')
  if (isMap(chainsNode)) {
    for (const item of chainsNode.items) {
      if (!isScalar(item.key)) continue
      const name = String(item.key.value)
      const v = item.value
      if (!isMap(v)) continue
      const onErrRaw = readScalar(v.get('on_error'))
      const steps: ChainStep[] = []
      const stepsNode = v.get('steps')
      if (isSeq(stepsNode)) {
        for (const stepNode of stepsNode.items) {
          if (!isMap(stepNode)) continue
          const step: ChainStep = {}
          const single = readScalar(stepNode.get('skill'))
          if (single) step.skill = single
          const parallel = readSeqOfStrings(stepNode.get('parallel'))
          if (parallel.length > 0) step.parallel = parallel
          const consume = readSeqOfStrings(stepNode.get('consume'))
          if (consume.length > 0) step.consume = consume
          steps.push(step)
        }
      }
      chains[name] = {
        schedule: readScalar(v.get('schedule')) ?? '',
        on_error: onErrRaw === 'continue' ? 'continue' : 'fail-fast',
        steps,
      }
    }
  }

  return {
    model: topModel,
    gateway: { provider: gatewayProvider },
    jsonrenderEnabled,
    skills,
    chains,
  }
}

export async function loadConfig(path: string): Promise<AeonConfig> {
  const raw = await readFile(path, 'utf8')
  return parseConfig(raw)
}

/**
 * Resolve the model to use for a skill run, applying the same precedence
 * as `.github/workflows/aeon.yml` lines 278–287:
 *
 *   CLI flag override → per-skill `model:` in aeon.yml → top-level `model:` → default
 */
export function resolveModel(
  config: AeonConfig,
  skillName: string,
  cliOverride?: string,
): string {
  if (cliOverride && cliOverride !== '(config default)') return cliOverride
  const skill = config.skills[skillName]
  if (skill?.model) return skill.model
  return config.model || DEFAULT_MODEL
}
