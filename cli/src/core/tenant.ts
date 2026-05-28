/**
 * TenantContext — identifies the tenant on whose behalf an operation runs.
 *
 * Every cross-cutting interface (Runtime, StateBackend, SecretVault,
 * NotificationChannel) takes a TenantContext so that the same code path
 * works locally (where there's only ever one tenant) and in Cloud (where
 * tenant isolation is a hard requirement).
 *
 * In local/self-host mode, callers pass `LOCAL_TENANT` and impls ignore
 * the value. Cloud impls partition state, secrets, runs, etc. by tenant.id.
 *
 * Designing this in from day one is the single most expensive shortcut to
 * skip — retrofitting tenancy after the fact is a rewrite.
 */
export interface TenantContext {
  /** Stable identifier. `"self"` in local mode; opaque ID in Cloud. */
  readonly id: string
  /** Display label for logs and traces. Never load-bearing. */
  readonly label?: string
}

/**
 * The tenant used in local/self-host mode. Pass this explicitly rather than
 * defaulting — making tenant context a required parameter keeps every call
 * site honest.
 */
export const LOCAL_TENANT: TenantContext = Object.freeze({
  id: 'self',
  label: 'local',
})
