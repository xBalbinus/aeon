/**
 * StateBackend — abstracts how skills read and write state.
 *
 * STUB in W1. The concrete `FileStateBackend` (W2) and `SqliteStateBackend`
 * (W3) impls land later. This interface exists now so any code we write in
 * W1 that touches state (e.g. trace recording) talks to the abstraction
 * from day one.
 *
 * Three category methods are intentional — see the build plan's
 * "Three state categories explicitly separated" principle. Future impls
 * route structured to SQL, narrative to filesystem, secret-meta to vault.
 */
import type { TenantContext } from '../tenant.js'

export interface StateCallContext {
  readonly tenant: TenantContext
}

/**
 * Structured state — relational rows. Keys are dotted namespace strings
 * like `"cron_state.heartbeat.last_status"` or `"skill_health.article"`.
 */
export interface StructuredStateAccess {
  read<T = unknown>(ctx: StateCallContext, key: string): Promise<T | null>
  write<T = unknown>(ctx: StateCallContext, key: string, value: T): Promise<void>
  delete(ctx: StateCallContext, key: string): Promise<void>
}

/**
 * Narrative state — markdown/text content that humans read and edit.
 * Stays as files forever (MEMORY.md, topics/*.md, logs/*.md, issues/*.md).
 */
export interface NarrativeStateAccess {
  read(ctx: StateCallContext, path: string): Promise<string | null>
  write(ctx: StateCallContext, path: string, content: string): Promise<void>
  append(ctx: StateCallContext, path: string, content: string): Promise<void>
}

/**
 * Secret metadata — non-secret descriptive data about secrets (last
 * rotated, declared by skill, etc.). The secret values themselves go
 * through SecretVault.
 */
export interface SecretMetaAccess {
  read<T = unknown>(ctx: StateCallContext, key: string): Promise<T | null>
  write<T = unknown>(ctx: StateCallContext, key: string, value: T): Promise<void>
}

export interface StateBackend {
  readonly structured: StructuredStateAccess
  readonly narrative: NarrativeStateAccess
  readonly secretMeta: SecretMetaAccess
}
