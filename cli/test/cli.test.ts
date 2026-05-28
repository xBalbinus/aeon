import { describe, it, expect } from 'vitest'
import { runCli } from '../src/index.js'

function captureSinks() {
  let stdout = ''
  let stderr = ''
  return {
    get stdout() { return stdout },
    get stderr() { return stderr },
    write(target: 'stdout' | 'stderr', s: string) {
      if (target === 'stdout') stdout += s; else stderr += s
    },
  }
}

describe('runCli', () => {
  it('prints help and exits 0 with --help', async () => {
    const c = captureSinks()
    const code = await runCli({
      argv: ['--help'],
      stdout: (s) => c.write('stdout', s),
      stderr: (s) => c.write('stderr', s),
    })
    expect(code).toBe(0)
    expect(c.stdout).toContain('aeon — portable runtime')
    expect(c.stdout).toContain('Usage:')
    expect(c.stdout).toContain('aeon run <skill>')
  })

  it('prints version with --version', async () => {
    const c = captureSinks()
    const code = await runCli({
      argv: ['--version'],
      stdout: (s) => c.write('stdout', s),
      stderr: (s) => c.write('stderr', s),
    })
    expect(code).toBe(0)
    expect(c.stdout).toMatch(/^aeon \d+\.\d+\.\d+/)
  })

  it('prints help with no args and exits 0', async () => {
    const c = captureSinks()
    const code = await runCli({
      argv: [],
      stdout: (s) => c.write('stdout', s),
      stderr: (s) => c.write('stderr', s),
    })
    expect(code).toBe(0)
    expect(c.stdout).toContain('Usage:')
  })

  it('rejects unknown commands with exit 2', async () => {
    const c = captureSinks()
    const code = await runCli({
      argv: ['bogus'],
      stdout: (s) => c.write('stdout', s),
      stderr: (s) => c.write('stderr', s),
    })
    expect(code).toBe(2)
    expect(c.stderr).toContain('unknown command')
  })

  it('rejects `run` with no skill name and exit 2', async () => {
    const c = captureSinks()
    const code = await runCli({
      argv: ['run'],
      stdout: (s) => c.write('stdout', s),
      stderr: (s) => c.write('stderr', s),
    })
    expect(code).toBe(2)
    expect(c.stderr).toContain('requires a skill name')
  })

  it('rejects unknown options with exit 2', async () => {
    const c = captureSinks()
    const code = await runCli({
      argv: ['run', 'heartbeat', '--frobnicate'],
      stdout: (s) => c.write('stdout', s),
      stderr: (s) => c.write('stderr', s),
    })
    expect(code).toBe(2)
    expect(c.stderr).toContain('error:')
  })
})
