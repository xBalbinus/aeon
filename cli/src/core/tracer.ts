/**
 * Tracer — minimal W3C tracecontext-compatible tracing primitive.
 *
 * Spec: https://www.w3.org/TR/trace-context/
 *
 * For W1 we just generate IDs and pass them around. In later weeks the same
 * IDs propagate through HTTP boundaries (W5 Flue), state writes (W3), and
 * notifications, giving every skill run an end-to-end audit trail.
 */
import { randomBytes } from 'node:crypto'

/** 16-byte trace ID rendered as 32 lowercase hex chars (W3C `trace-id`). */
export type TraceId = string

/** 8-byte span ID rendered as 16 lowercase hex chars (W3C `parent-id`). */
export type SpanId = string

export interface TraceContext {
  readonly traceId: TraceId
  readonly spanId: SpanId
  /** Parent span ID, if any — for nested spans within a single trace. */
  readonly parentSpanId?: SpanId
  /** W3C `traceparent` header serialization. */
  readonly traceparent: string
}

const VERSION = '00'
const FLAGS = '01' // sampled

function randomHex(bytes: number): string {
  return randomBytes(bytes).toString('hex')
}

function buildTraceparent(traceId: TraceId, spanId: SpanId): string {
  return `${VERSION}-${traceId}-${spanId}-${FLAGS}`
}

/** Start a new trace (no parent). */
export function newTrace(): TraceContext {
  const traceId = randomHex(16)
  const spanId = randomHex(8)
  return {
    traceId,
    spanId,
    traceparent: buildTraceparent(traceId, spanId),
  }
}

/** Start a child span under an existing trace. */
export function childSpan(parent: TraceContext): TraceContext {
  const spanId = randomHex(8)
  return {
    traceId: parent.traceId,
    spanId,
    parentSpanId: parent.spanId,
    traceparent: buildTraceparent(parent.traceId, spanId),
  }
}

/** Parse an incoming W3C `traceparent` header. Returns null if malformed. */
export function parseTraceparent(header: string): TraceContext | null {
  // `00-<32 hex>-<16 hex>-<2 hex>`
  const match = /^([0-9a-f]{2})-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/.exec(
    header.trim().toLowerCase(),
  )
  if (!match) return null
  const [, , traceId, spanId] = match
  // Per spec, all-zero trace/span IDs are invalid.
  if (/^0+$/.test(traceId!) || /^0+$/.test(spanId!)) return null
  return {
    traceId: traceId!,
    spanId: spanId!,
    traceparent: buildTraceparent(traceId!, spanId!),
  }
}
