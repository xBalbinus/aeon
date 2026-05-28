# @aeon/cli

The Aeon CLI — a portable runtime for Aeon skills that runs anywhere Node 22 runs (your laptop, a long-running daemon, future Aeon Cloud), not just inside GitHub Actions.

## Status: W1 — Core scaffolding + Runtime interface

This package is the first slice of the six-week extraction-from-GHA build plan. It establishes the architectural layering that everything else snaps into, and ships a real `Runtime` interface backed by `ClaudeCodeRuntime` (a wrapper around `claude -p` that mirrors the current `.github/workflows/aeon.yml` behavior).

### What works today

- `aeon run <skill>` invokes a skill via the runtime interface (not direct `exec`)
- Model resolution: CLI flag → per-skill `model:` in `aeon.yml` → top-level `model:` → `claude-opus-4-7`
- Prompt assembly matches `aeon.yml` lines 462–480 (today date, optional chain context, optional var override)
- Token usage parsed from `claude --output-format json`
- Stub adapters for `codex` / `grok-build` / `api` conform to the runtime interface and fail with a clear "not implemented" message — matches what `workflow_dispatch` UI already advertises

### What's deferred to later weeks

- State backend (W2/W3)
- SecretVault enforcement (W2)
- Scheduler + chains + inbound messages (W4)
- Flue HTTP API (W5)
- `aeon start` daemon + `npx aeon` (W6)

## Layout

```
cli/
  bin/aeon              Entry point shebang
  src/
    core/               Cross-cutting primitives + interfaces
      tenant.ts         TenantContext (tenant-aware from day one)
      tracer.ts         W3LC tracecontext-compatible Tracer
      logger.ts         Structured Logger
      config.ts         aeon.yml ConfigLoader
      interfaces/       Runtime, StateBackend, SecretVault, NotificationChannel
    runtime/            Runtime adapter implementations
      claude-code.ts    Wraps `claude -p` — preserves all aeon.yml behavior
      stubs/            codex / grok-build / api — interface-conformance only
    state/              (W2) StateBackend impls
    secrets/            (W2) SecretVault impls
    notify/             (W4) NotificationChannel impls
    commands/           CLI subcommand handlers
      run.ts            `aeon run <skill>`
    api/                (W5) Flue HTTP server
    index.ts            CLI entry — argv parsing + dispatch
  test/                 Vitest suites
```

## Running

```bash
cd cli
npm install
npm test                   # vitest, mock-runtime only (no API calls)
npm run typecheck

# Manual invocation against the real Claude CLI:
./bin/aeon run heartbeat   # requires `claude` CLI on PATH + auth
```

## Design principles (carried through all six weeks)

1. **Interfaces land before implementations.** No code couples directly to `fs`/`exec`/`process.env` — everything goes through Runtime/StateBackend/SecretVault/NotificationChannel.
2. **Tenant-aware from day one.** Every interface takes a `TenantContext`. Local hardcodes `{ tenant: "self" }` — Cloud migration is mechanical, not a rewrite.
3. **Trace IDs through every boundary.** W3LC tracecontext-compatible spans propagate through runtime calls, state writes, vault reads, and (later) HTTP boundaries.
4. **GHA stays one execution environment among many.** Same CLI code runs locally, in GHA, in Cloud. GHA workflows become thin shells calling the CLI in W4.
