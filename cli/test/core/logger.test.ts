import { describe, it, expect } from 'vitest'
import { createLogger } from '../../src/core/logger.js'
import { LOCAL_TENANT } from '../../src/core/tenant.js'
import { newTrace } from '../../src/core/tracer.js'

function captureSink() {
  const lines: string[] = []
  return {
    lines,
    sink: (s: string) => { lines.push(s) },
  }
}

describe('Logger', () => {
  it('writes JSON one line per emit', () => {
    const cap = captureSink()
    const logger = createLogger({ sink: cap.sink })
    logger.info('hello', { count: 3 })
    expect(cap.lines.length).toBe(1)
    const parsed = JSON.parse(cap.lines[0]!)
    expect(parsed.level).toBe('info')
    expect(parsed.msg).toBe('hello')
    expect(parsed.count).toBe(3)
    expect(parsed.ts).toMatch(/^\d{4}-\d{2}-\d{2}T/)
  })

  it('filters by level', () => {
    const cap = captureSink()
    const logger = createLogger({ level: 'warn', sink: cap.sink })
    logger.debug('hidden')
    logger.info('hidden too')
    logger.warn('shown')
    logger.error('also shown')
    expect(cap.lines.length).toBe(2)
    expect(JSON.parse(cap.lines[0]!).msg).toBe('shown')
    expect(JSON.parse(cap.lines[1]!).msg).toBe('also shown')
  })

  it('includes tenant id when provided', () => {
    const cap = captureSink()
    const logger = createLogger({ tenant: LOCAL_TENANT, sink: cap.sink })
    logger.info('hi')
    expect(JSON.parse(cap.lines[0]!).tenant).toBe('self')
  })

  it('includes trace + span ids when trace context is provided', () => {
    const cap = captureSink()
    const trace = newTrace()
    const logger = createLogger({ trace, sink: cap.sink })
    logger.info('hi')
    const parsed = JSON.parse(cap.lines[0]!)
    expect(parsed.trace_id).toBe(trace.traceId)
    expect(parsed.span_id).toBe(trace.spanId)
  })

  it('child loggers inherit base context and merge new fields', () => {
    const cap = captureSink()
    const logger = createLogger({ context: { a: 1 }, sink: cap.sink })
    const child = logger.child({ b: 2 })
    child.info('hi', { c: 3 })
    const parsed = JSON.parse(cap.lines[0]!)
    expect(parsed.a).toBe(1)
    expect(parsed.b).toBe(2)
    expect(parsed.c).toBe(3)
  })

  it('child loggers share level threshold', () => {
    const cap = captureSink()
    const logger = createLogger({ level: 'error', sink: cap.sink })
    const child = logger.child({ x: 1 })
    child.info('hidden')
    child.error('shown')
    expect(cap.lines.length).toBe(1)
  })

  it('per-call fields override base context with same key', () => {
    const cap = captureSink()
    const logger = createLogger({ context: { skill: 'old' }, sink: cap.sink })
    logger.info('hi', { skill: 'new' })
    expect(JSON.parse(cap.lines[0]!).skill).toBe('new')
  })
})
