/**
 * Prompt assembly — mirrors `.github/workflows/aeon.yml` lines 462–480.
 *
 * The exact format matters: skills are written assuming this preamble
 * is in place, and the parity harness compares CLI output to GHA output
 * byte-for-byte for the fixed test set.
 */
import { readFile } from 'node:fs/promises'

export interface PromptInput {
  /** UTC date as YYYY-MM-DD. */
  today: string
  /** Skill name (matches a directory under skills/). */
  skillName: string
  /** Optional `var` value to override the skill's default. */
  var?: string
  /** Optional chain context — contents of the prior chain step outputs. */
  chainContext?: string
}

export function buildPrompt(input: PromptInput): string {
  const { today, skillName, var: varValue, chainContext } = input

  let prompt: string
  if (chainContext && chainContext.length > 0) {
    prompt =
      `Today is ${today}.\n` +
      `\n` +
      `## Context from prior chain steps\n` +
      `${chainContext}\n` +
      `\n` +
      `Read and execute the skill defined in skills/${skillName}/SKILL.md\n` +
      `Use the chain context above instead of re-running those skills. Synthesize and build on their outputs.`
  } else {
    prompt = `Today is ${today}. Read and execute the skill defined in skills/${skillName}/SKILL.md`
  }

  if (varValue && varValue.length > 0) {
    prompt += `\n\nUse this variable (override the default in the skill file):\nvar=${varValue}`
  }

  return prompt
}

/** Allowed tools list — mirrors aeon.yml lines 451–456. */
export const DEFAULT_ALLOWED_TOOLS: readonly string[] = Object.freeze([
  'Read', 'Write', 'Edit', 'Glob', 'Grep', 'WebFetch', 'WebSearch',
  'Bash(curl:*)', 'Bash(gh:*)', 'Bash(git:*)', 'Bash(jq:*)',
  'Bash(./notify:*)', 'Bash(./notify-jsonrender:*)',
  'Bash(mkdir:*)', 'Bash(ls:*)', 'Bash(cat:*)', 'Bash(chmod:*)',
  'Bash(date:*)', 'Bash(echo:*)', 'Bash(node:*)', 'Bash(npm:*)', 'Bash(npx:*)',
  'Bash(head:*)', 'Bash(tail:*)', 'Bash(wc:*)', 'Bash(sort:*)', 'Bash(grep:*)',
])

/** Read a chain context file if a path was provided. Returns `undefined`
 * (no chain context) when the path is empty or the file is missing — both
 * match the workflow's behavior. */
export async function readChainContext(path: string | undefined): Promise<string | undefined> {
  if (!path) return undefined
  try {
    return await readFile(path, 'utf8')
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw err
  }
}
