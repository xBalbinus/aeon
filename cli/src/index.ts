/**
 * Aeon CLI entry point.
 *
 * Parses argv and dispatches to subcommand handlers. We deliberately use
 * Node's built-in `util.parseArgs` rather than a CLI framework — keeps
 * dependencies minimal and the argv model close to the existing GHA
 * workflow_dispatch shape.
 */
import { parseArgs, type ParseArgsConfig } from 'node:util'
import { createLogger } from './core/logger.js'
import {
  runSkill,
  InvalidSkillNameError,
  SkillNotFoundError,
} from './commands/run.js'
import { RuntimeNotImplementedError, RuntimeExecutionError } from './core/interfaces/runtime.js'

const VERSION = '0.1.0'

const HELP = `aeon — portable runtime for Aeon skills

Usage:
  aeon run <skill> [--model <id>] [--var <value>] [--chain-context <path>]
  aeon --help
  aeon --version

Commands:
  run <skill>           Execute a single skill via the runtime interface.

Options:
  --model <id>          Override the model (default: resolved from aeon.yml).
  --var <value>         Variable passed to the skill (overrides skill default).
  --chain-context <p>   Path to a chain context file (set by chain runner).
  --log <level>         Log level: debug|info|warn|error (default: info).
  --quiet               Suppress info logs (equivalent to --log warn).
  --help                Show this help.
  --version             Print version and exit.

Examples:
  aeon run heartbeat
  aeon run article --var "rust"
  aeon run pr-review --model claude-sonnet-4-6
`

const PARSE_OPTIONS: ParseArgsConfig['options'] = {
  model: { type: 'string' },
  var: { type: 'string' },
  'chain-context': { type: 'string' },
  log: { type: 'string' },
  quiet: { type: 'boolean', default: false },
  help: { type: 'boolean', short: 'h', default: false },
  version: { type: 'boolean', short: 'v', default: false },
}

export interface RunCliArgs {
  argv: string[]
  /** Optional override for the process.exit-equivalent. */
  exit?: (code: number) => never
  /** Output sink — defaults to stdout. */
  stdout?: (s: string) => void
  /** Error sink — defaults to stderr. */
  stderr?: (s: string) => void
}

export async function runCli(args: RunCliArgs): Promise<number> {
  const stdout = args.stdout ?? ((s: string) => process.stdout.write(s))
  const stderr = args.stderr ?? ((s: string) => process.stderr.write(s))

  let parsed
  try {
    parsed = parseArgs({
      args: args.argv,
      options: PARSE_OPTIONS,
      allowPositionals: true,
      strict: true,
    })
  } catch (err) {
    stderr(`error: ${(err as Error).message}\n\n${HELP}`)
    return 2
  }

  const values = parsed.values as Record<string, string | boolean | undefined>
  const { positionals } = parsed

  if (values.version) {
    stdout(`aeon ${VERSION}\n`)
    return 0
  }
  if (values.help || positionals.length === 0) {
    stdout(HELP)
    return 0
  }

  const [command, ...rest] = positionals
  switch (command) {
    case 'run':
      return runRunCommand(rest, values, stdout, stderr)
    default:
      stderr(`error: unknown command "${command}"\n\n${HELP}`)
      return 2
  }
}

async function runRunCommand(
  positionals: string[],
  values: Record<string, unknown>,
  stdout: (s: string) => void,
  stderr: (s: string) => void,
): Promise<number> {
  const [skillName] = positionals
  if (!skillName) {
    stderr(`error: "run" requires a skill name\n\nusage: aeon run <skill>\n`)
    return 2
  }

  const level = (values.quiet ? 'warn' : (values.log as string | undefined) ?? 'info') as
    | 'debug' | 'info' | 'warn' | 'error'

  const logger = createLogger({ level })

  try {
    const outcome = await runSkill({
      skillName,
      modelOverride: values.model as string | undefined,
      var: values.var as string | undefined,
      chainContextFile: values['chain-context'] as string | undefined,
      logger,
    })

    // Print the skill's text result to stdout, matching `claude -p`.
    stdout(outcome.result.text)
    if (!outcome.result.text.endsWith('\n')) stdout('\n')
    return 0
  } catch (err) {
    if (err instanceof InvalidSkillNameError || err instanceof SkillNotFoundError) {
      stderr(`error: ${err.message}\n`)
      return 2
    }
    if (err instanceof RuntimeNotImplementedError) {
      stderr(`error: ${err.message}\n`)
      return 64
    }
    if (err instanceof RuntimeExecutionError) {
      stderr(`error: ${err.message}\n`)
      if (err.stderr) stderr(err.stderr)
      return 1
    }
    stderr(`error: ${(err as Error).message}\n`)
    return 1
  }
}

// Execute when invoked as the entry point (not when imported by tests).
// Uses the standard ESM `import.meta.url` vs `process.argv[1]` comparison.
import { pathToFileURL } from 'node:url'

const isMain = (() => {
  try {
    const entry = process.argv[1]
    if (!entry) return false
    return import.meta.url === pathToFileURL(entry).href
  } catch {
    return false
  }
})()

if (isMain) {
  runCli({ argv: process.argv.slice(2) })
    .then((code) => process.exit(code))
    .catch((err) => {
      process.stderr.write(`fatal: ${(err as Error).message}\n`)
      process.exit(1)
    })
}
