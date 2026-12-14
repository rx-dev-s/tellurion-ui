/**
 * 浏览器侧 W3C trace 传播 与 OTLP/HTTP 上报（X-QA-AGENTIC-OPS P3 的 ui 腿）。
 *
 * 目标（伞条 P3 验收）：「一次 UI → analysis → data 请求在 Tempo 是完整一条 trace，
 * 错误 span 带 request_id」。UI 要做的是两件事：
 *
 *   1. **传播**：每个出站 API 请求带 W3C `traceparent` 与 `X-Request-ID`，
 *      analysis-service 的 `tellurion-kit/otel` 中间件据此把浏览器当父上下文，
 *      并把 `X-Request-ID` 记成 `http.request_id` 属性（与 kit 同口径）。
 *   2. **上报**：配了 `VITE_OTEL_EXPORTER_OTLP_ENDPOINT` 时，为每个请求发一条
 *      OTLP/HTTP JSON span（kind=CLIENT）；没配就只传播不导出（与 kit 的
 *      「零值可用」一致）。
 *
 * 为什么不用 @opentelemetry/web：本仓出站只有一个 fetch 出口（`api/client.ts`），
 * 需要的只是「生成 traceparent + 一条 span」。引 Web SDK 会带进 3 个新依赖、
 * auto-instrumentation 与浏览器 exporter，收益是同一件事。形状照
 * `tellurion-kit/otel`，两边属性名保持一致。
 *
 * **不假设 collector 的 CORS**：浏览器直发 OTLP 需要部署面
 * （k8s-gitops 的 Tempo / collector）放开 CORS；那是另一仓的事，本仓不验证、
 * 也不因此阻断业务请求 —— 上报失败一律吞掉。
 */

/** W3C Trace Context header（小写，HTTP header 大小写不敏感）。 */
export const TRACEPARENT_HEADER = 'traceparent'
/** 与 kit / core 日志关联的同一个 request token，不引入第二个 ID。 */
export const REQUEST_ID_HEADER = 'X-Request-ID'
/** 服务端回写的 trace_id（kit 中间件写入），浏览器侧只读不写。 */
export const TRACE_ID_HEADER = 'X-Trace-ID'

/** OTLP/HTTP 规范 trace 接收路径（与 kit `otel.defaultTracesPath` 同口径）。 */
export const DEFAULT_TRACES_PATH = '/v1/traces'

/** span 的 service.name；与部署面 `quant-lab-web` 一致。 */
export const SERVICE_NAME = 'quant-lab-web'
const SCOPE_NAME = SERVICE_NAME
/** 采样比例缺省 15%，落在 ADR-054 要求的 10–20% 区间。 */
const DEFAULT_SAMPLE_RATIO = 0.15

export interface TraceContext {
  traceId: string
  spanId: string
  sampled: boolean
}

const TRACEPARENT_RE = /^00-([0-9a-f]{32})-([0-9a-f]{16})-(0[01])$/

function randomHex(byteLength: number): string {
  const buf = new Uint8Array(byteLength)
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(buf)
  } else {
    // 老浏览器 / 测试环境的兜底：trace_id 只需要唯一，不需要密码学强度。
    for (let i = 0; i < buf.length; i += 1) buf[i] = Math.floor(Math.random() * 256)
  }
  return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('')
}

/** 32 位十六进制 trace_id；全零不是合法 trace_id，重取一次。 */
export function newTraceId(): string {
  let id = randomHex(16)
  while (/^0+$/.test(id)) id = randomHex(16)
  return id
}

/** 16 位十六进制 span_id / request_id。 */
export function newSpanId(): string {
  let id = randomHex(8)
  while (/^0+$/.test(id)) id = randomHex(8)
  return id
}

export function newRequestId(): string {
  return newSpanId()
}

function envValue(key: 'VITE_OTEL_EXPORTER_OTLP_ENDPOINT' | 'VITE_OTEL_TRACES_SAMPLER_ARG'): string {
  const value = import.meta.env[key]
  return typeof value === 'string' ? value.trim() : ''
}

/** OTLP/HTTP 目标；空 = 只传播不导出。 */
export function otlpEndpoint(): string {
  return envValue('VITE_OTEL_EXPORTER_OTLP_ENDPOINT')
}

/** 采样比例：非法值 / 缺省回落到 0.15，越界夹到 [0, 1]（与 kit clampRatio 同口径）。 */
export function sampleRatio(): number {
  const raw = envValue('VITE_OTEL_TRACES_SAMPLER_ARG')
  const parsed = raw === '' ? Number.NaN : Number(raw)
  if (!Number.isFinite(parsed)) return DEFAULT_SAMPLE_RATIO
  return Math.min(1, Math.max(0, parsed))
}

function shouldSample(): boolean {
  const ratio = sampleRatio()
  if (ratio <= 0) return false
  if (ratio >= 1) return true
  return Math.random() < ratio
}

/**
 * 新根上下文。采样决定写在 traceparent 的 flags 上：**未采样也必须注入合法
 * traceparent**（只是 flags=00），否则链路在这一跳就断了 —— 与 kit 的
 * `TestUnsampledRootStillPropagatesTraceparent` 同一条性质。
 */
export function newTraceContext(sampled: boolean = shouldSample()): TraceContext {
  return { traceId: newTraceId(), spanId: newSpanId(), sampled }
}

export function formatTraceparent(ctx: TraceContext): string {
  return `00-${ctx.traceId}-${ctx.spanId}-${ctx.sampled ? '01' : '00'}`
}

/** 解析入站 traceparent；形状不合法返回 null（不猜、不修补）。 */
export function parseTraceparent(value: string | null | undefined): TraceContext | null {
  if (!value) return null
  const m = TRACEPARENT_RE.exec(value.trim())
  if (!m) return null
  if (/^0+$/.test(m[1]) || /^0+$/.test(m[2])) return null
  return { traceId: m[1], spanId: m[2], sampled: m[3] === '01' }
}

/**
 * base URL 补默认路径，显式路径不动。与 kit `otel.traceEndpointURL` 同口径：
 * OTLP 的 `OTEL_EXPORTER_OTLP_ENDPOINT` 规范是 base URL，路径为空必须补
 * `/v1/traces`，否则请求落到根 `/` 被 collector 404（2026-12-14 集群实测）。
 */
export function tracesURL(endpoint: string): string {
  const raw = endpoint.trim()
  if (!raw) return raw
  try {
    const base = typeof window !== 'undefined' ? window.location.origin : 'http://localhost'
    const url = new URL(raw, base)
    if (url.pathname === '' || url.pathname === '/') url.pathname = DEFAULT_TRACES_PATH
    return url.toString()
  } catch {
    return raw
  }
}

export type AttributeValue = string | number | boolean

export interface SpanRecord {
  name: string
  traceId: string
  spanId: string
  startUnixNano: bigint
  endUnixNano: bigint
  attributes: Record<string, AttributeValue>
  /** OTLP StatusCode：1 = OK，2 = ERROR（0 = UNSET 不写）。 */
  statusCode: number
  statusMessage?: string
}

function otlpAttribute(key: string, value: AttributeValue): Record<string, unknown> {
  if (typeof value === 'number') {
    // OTLP JSON 映射：int64 用十进制字符串，避免 JS number 精度丢失。
    return { key, value: { intValue: String(value) } }
  }
  if (typeof value === 'boolean') return { key, value: { boolValue: value } }
  return { key, value: { stringValue: value } }
}

/** 组装 OTLP/HTTP JSON 请求体（resourceSpans → scopeSpans → spans）。 */
export function buildOtlpPayload(spans: SpanRecord[]): Record<string, unknown> {
  return {
    resourceSpans: [
      {
        resource: {
          attributes: [otlpAttribute('service.name', SERVICE_NAME)],
        },
        scopeSpans: [
          {
            scope: { name: SCOPE_NAME },
            spans: spans.map((span) => {
              const out: Record<string, unknown> = {
                traceId: span.traceId,
                spanId: span.spanId,
                name: span.name,
                // SPAN_KIND_CLIENT：浏览器是 analysis-service 的调用方。
                kind: 3,
                startTimeUnixNano: String(span.startUnixNano),
                endTimeUnixNano: String(span.endUnixNano),
                attributes: Object.entries(span.attributes).map(([key, value]) => otlpAttribute(key, value)),
              }
              if (span.statusCode !== 0) {
                const status: Record<string, unknown> = { code: span.statusCode }
                if (span.statusMessage) status.message = span.statusMessage
                out.status = status
              }
              return out
            }),
          },
        ],
      },
    ],
  }
}

/**
 * 上报一组 span。fire-and-forget：不在业务请求的关键路径上等待，失败静默
 * （collector 不可达 / CORS 未放开都不能让页面报错）。
 */
export function exportSpans(spans: SpanRecord[]): void {
  const endpoint = otlpEndpoint()
  if (!endpoint || spans.length === 0) return
  try {
    void fetch(tracesURL(endpoint), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildOtlpPayload(spans)),
      keepalive: true,
    }).catch(() => {
      /* 上报失败不影响业务请求 */
    })
  } catch {
    /* fetch 同步抛错（极端环境）同样吞掉 */
  }
}

function requestPath(input: RequestInfo | URL): string {
  const raw =
    typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
  try {
    const base = typeof window !== 'undefined' ? window.location.origin : 'http://localhost'
    return new URL(raw, base).pathname
  } catch {
    return raw
  }
}

function requestHost(input: RequestInfo | URL): string {
  const raw =
    typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
  try {
    const base = typeof window !== 'undefined' ? window.location.origin : 'http://localhost'
    return new URL(raw, base).host
  } catch {
    return ''
  }
}

/** 把 HeadersInit（Headers / 数组 / 记录）摊平成可写记录；同键后者覆盖前者。 */
function headerRecord(init?: HeadersInit): Record<string, string> {
  const out: Record<string, string> = {}
  if (!init) return out
  if (typeof Headers !== 'undefined' && init instanceof Headers) {
    init.forEach((value, key) => {
      out[key] = value
    })
    return out
  }
  if (Array.isArray(init)) {
    for (const [key, value] of init) out[key] = value
    return out
  }
  return { ...(init as Record<string, string>) }
}

function nowUnixNano(): bigint {
  return BigInt(Date.now()) * 1_000_000n
}

/**
 * 所有出站 API 请求的唯一包装：注入 `traceparent` + `X-Request-ID`，
 * 结束后上报一条 CLIENT span。显式传入的同名 header 优先（不覆盖调用方的决定）。
 */
export async function tracedFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const method = (init.method || 'GET').toUpperCase()
  const path = requestPath(input)
  const host = requestHost(input)
  const ctx = newTraceContext()
  const requestId = newRequestId()

  const headers = headerRecord(init.headers)
  if (!headers[TRACEPARENT_HEADER]) headers[TRACEPARENT_HEADER] = formatTraceparent(ctx)
  if (!headers[REQUEST_ID_HEADER]) headers[REQUEST_ID_HEADER] = requestId

  const startedAt = nowUnixNano()
  const finish = (statusCode: number, error?: unknown) => {
    const endedAt = nowUnixNano()
    const failed = error !== undefined || statusCode >= 500
    const attributes: Record<string, AttributeValue> = {
      'http.request.method': method,
      'url.path': path,
      'server.address': host,
      'http.request_id': requestId,
    }
    // 0 是「没拿到响应」（网络失败 / 取消），不是合法 HTTP 状态码，不写进属性。
    if (statusCode > 0) attributes['http.response.status_code'] = statusCode
    const span: SpanRecord = {
      name: `${method} ${path}`,
      traceId: ctx.traceId,
      spanId: ctx.spanId,
      startUnixNano: startedAt,
      endUnixNano: endedAt,
      attributes,
      statusCode: failed ? 2 : 1,
    }
    if (error !== undefined) {
      span.statusMessage = error instanceof Error ? error.message : String(error)
    }
    exportSpans([span])
  }

  try {
    const response = await fetch(input, { ...init, headers })
    finish(response.status)
    return response
  } catch (error) {
    finish(0, error)
    throw error
  }
}
