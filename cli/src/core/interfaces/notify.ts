/**
 * NotificationChannel — abstracts outbound delivery (Telegram, Discord,
 * Slack, Email, json-render). STUB in W1; concrete impls land in W4
 * alongside the scheduler/chain extraction.
 *
 * The interface keeps a single send() shape so that Runtime adapters
 * don't need to know which channels are configured — they just hand a
 * Notification to the channel set and each impl decides whether to
 * deliver based on configuration.
 */
import type { TenantContext } from '../tenant.js'
import type { TraceContext } from '../tracer.js'

export interface Notification {
  readonly tenant: TenantContext
  readonly trace: TraceContext
  /** Plain-text body. Channel impls handle any per-channel formatting. */
  readonly text: string
  /** Source skill name, for routing + dedup. */
  readonly skillName: string
}

export interface NotificationResult {
  /** Channel id (e.g. `telegram`). */
  readonly channel: string
  readonly delivered: boolean
  /** Reason for non-delivery: `not_configured`, `duplicate`, `error`, etc. */
  readonly reason?: string
}

export interface NotificationChannel {
  readonly id: string
  /** Is this channel configured to deliver for the given tenant? */
  isConfigured(tenant: TenantContext): Promise<boolean>
  send(notification: Notification): Promise<NotificationResult>
}
