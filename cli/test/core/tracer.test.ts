import { describe, it, expect } from 'vitest'
import { newTrace, childSpan, parseTraceparent } from '../../src/core/tracer.js'

describe('Tracer', () => {
  describe('newTrace', () => {
    it('produces a 32-hex trace id and 16-hex span id', () => {
      const t = newTrace()
      expect(t.traceId).toMatch(/^[0-9a-f]{32}$/)
      expect(t.spanId).toMatch(/^[0-9a-f]{16}$/)
      expect(t.parentSpanId).toBeUndefined()
    })

    it('serializes a valid W3C traceparent header', () => {
      const t = newTrace()
      expect(t.traceparent).toBe(`00-${t.traceId}-${t.spanId}-01`)
    })

    it('generates unique IDs across calls', () => {
      const a = newTrace()
      const b = newTrace()
      expect(a.traceId).not.toBe(b.traceId)
      expect(a.spanId).not.toBe(b.spanId)
    })
  })

  describe('childSpan', () => {
    it('preserves the parent trace id', () => {
      const parent = newTrace()
      const child = childSpan(parent)
      expect(child.traceId).toBe(parent.traceId)
    })

    it('mints a fresh span id and records the parent', () => {
      const parent = newTrace()
      const child = childSpan(parent)
      expect(child.spanId).not.toBe(parent.spanId)
      expect(child.parentSpanId).toBe(parent.spanId)
    })

    it('serializes traceparent with the new span id', () => {
      const parent = newTrace()
      const child = childSpan(parent)
      expect(child.traceparent).toBe(`00-${child.traceId}-${child.spanId}-01`)
    })
  })

  describe('parseTraceparent', () => {
    it('round-trips a freshly minted traceparent', () => {
      const t = newTrace()
      const parsed = parseTraceparent(t.traceparent)
      expect(parsed).not.toBeNull()
      expect(parsed!.traceId).toBe(t.traceId)
      expect(parsed!.spanId).toBe(t.spanId)
    })

    it('rejects malformed inputs', () => {
      expect(parseTraceparent('not-a-header')).toBeNull()
      expect(parseTraceparent('00-abc-def-01')).toBeNull()
      expect(parseTraceparent('00-' + 'g'.repeat(32) + '-' + '0'.repeat(16) + '-01')).toBeNull()
    })

    it('rejects all-zero trace/span IDs per the W3C spec', () => {
      const zeroTrace = `00-${'0'.repeat(32)}-${'a'.repeat(16)}-01`
      const zeroSpan = `00-${'a'.repeat(32)}-${'0'.repeat(16)}-01`
      expect(parseTraceparent(zeroTrace)).toBeNull()
      expect(parseTraceparent(zeroSpan)).toBeNull()
    })

    it('is case-insensitive and tolerates whitespace', () => {
      const t = newTrace()
      const upper = t.traceparent.toUpperCase()
      const padded = `   ${upper}   `
      const parsed = parseTraceparent(padded)
      expect(parsed).not.toBeNull()
      expect(parsed!.traceId).toBe(t.traceId.toLowerCase())
    })
  })
})
