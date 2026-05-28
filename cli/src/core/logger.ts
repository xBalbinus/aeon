/**
 * Logger — structured logging primitive.
 *
 * Logs are written as one JSON object per line to stderr so that stdout
 * stays clean for skill output (matches `claude -p` conventions). Every
 * log line carries the active tenant + trace context when present.
 */
import type { TenantContext } from './tenant.js'
import type { TraceContext } from './tracer.js'

export type LogLevel = 'debug' | 'info' | 'warn' | 'error'

export interface LogFields {
  [k: string]: unknown
}

export interface Logger {
  debug(msg: string, fields?: LogFields): void
  info(msg: string, fields?: LogFields): void
  warn(msg: string, fields?: LogFields): void
  error(msg: string, fields?: LogFields): void
  /** Derive a child logger that pins additional context onto every line. */
  child(fields: LogFields): Logger
}

interface LoggerOptions {
  level?: LogLevel
  tenant?: TenantContext
  trace?: TraceContext
  context?: LogFields
  /** Sink for serialized log lines. Defaults to `process.stderr.write`. */
  sink?: (line: string) => void
}

const LEVEL_ORDER: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
}

class ConsoleLogger implements Logger {
  private readonly level: LogLevel
  private readonly tenant?: TenantContext
  private readonly trace?: TraceContext
  private readonly context: LogFields
  private readonly sink: (line: string) => void

  constructor(opts: LoggerOptions = {}) {
    this.level = opts.level ?? 'info'
    this.tenant = opts.tenant
    this.trace = opts.trace
    this.context = opts.context ?? {}
    this.sink = opts.sink ?? ((line) => process.stderr.write(line + '\n'))
  }

  private emit(level: LogLevel, msg: string, fields?: LogFields) {
    if (LEVEL_ORDER[level] < LEVEL_ORDER[this.level]) return
    const payload: Record<string, unknown> = {
      ts: new Date().toISOString(),
      level,
      msg,
      ...this.context,
      ...(fields ?? {}),
    }
    if (this.tenant) payload.tenant = this.tenant.id
    if (this.trace) {
      payload.trace_id = this.trace.traceId
      payload.span_id = this.trace.spanId
    }
    this.sink(JSON.stringify(payload))
  }

  debug(msg: string, fields?: LogFields) { this.emit('debug', msg, fields) }
  info(msg: string, fields?: LogFields) { this.emit('info', msg, fields) }
  warn(msg: string, fields?: LogFields) { this.emit('warn', msg, fields) }
  error(msg: string, fields?: LogFields) { this.emit('error', msg, fields) }

  child(fields: LogFields): Logger {
    return new ConsoleLogger({
      level: this.level,
      tenant: this.tenant,
      trace: this.trace,
      context: { ...this.context, ...fields },
      sink: this.sink,
    })
  }
}

export function createLogger(opts: LoggerOptions = {}): Logger {
  return new ConsoleLogger(opts)
}
