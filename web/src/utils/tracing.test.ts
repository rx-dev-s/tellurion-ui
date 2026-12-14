import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_TRACES_PATH,
  buildOtlpPayload,
  exportSpans,
  formatTraceparent,
  newTraceContext,
  parseTraceparent,
  sampleRatio,
  SERVICE_NAME,
  tracesURL,
  tracedFetch,
  type SpanRecord,
} from '@/utils/tracing'

// 这一层钉住 X-QA-AGENTIC-OPS P3 的 ui 腿：UI → analysis 的请求必须带
// W3C traceparent 与 X-Request-ID；配了 OTLP 端点时还要发一条 CLIENT span。
// 三条最要紧的性质（与 tellurion-kit/otel 的判据同口径）：
//   1. 未采样也必须注入合法 traceparent（只是 flags=00），否则链路在这一跳断；
//   2. base URL 必须补 /v1/traces（2026-12-14 集群实测：路径为空时 Tempo 404 丢 span）；
//   3. 上报失败 / 未配置端点绝不能影响业务请求。

function makeResponse(status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? 'OK' : 'Err',
    json: () => Promise.resolve({}),
  } as Response
}

type FetchCall = { url: string; init: RequestInit }

function installFetch(handler: (url: string, init: RequestInit) => Promise<Response>) {
  const calls: FetchCall[] = []
  const mock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
    calls.push({ url, init: init || {} })
    return handler(url, init || {})
  })
  vi.stubGlobal('fetch', mock)
  return { mock, calls }
}

function headersOf(init: RequestInit): Record<string, string> {
  return (init.headers || {}) as Record<string, string>
}

describe('traceparent 编解码', () => {
  it('32 位 trace + 16 位 span + flags，round-trip 解析回同一值', () => {
    const ctx = newTraceContext(true)
    const header = formatTraceparent(ctx)
    expect(header).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/)
    expect(parseTraceparent(header)).toEqual(ctx)
  })

  it('未采样的上下文同样产出合法 traceparent（flags=00）', () => {
    expect(formatTraceparent(newTraceContext(false))).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-00$/)
  })

  it('形状不合法 / 全零 id / 空值一律解析为 null（不猜不修补）', () => {
    expect(parseTraceparent(null)).toBeNull()
    expect(parseTraceparent('')).toBeNull()
    expect(parseTraceparent('00-abc-def-01')).toBeNull()
    expect(parseTraceparent(`00-${'0'.repeat(32)}-${'a'.repeat(16)}-01`)).toBeNull()
    expect(parseTraceparent(`00-${'a'.repeat(32)}-${'0'.repeat(16)}-01`)).toBeNull()
    expect(parseTraceparent(`01-${'a'.repeat(32)}-${'b'.repeat(16)}-01`)).toBeNull()
  })
})

describe('采样比例', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('缺省 0.15', () => {
    vi.stubEnv('VITE_OTEL_TRACES_SAMPLER_ARG', '')
    expect(sampleRatio()).toBe(0.15)
  })

  it('非法值回落 0.15，越界夹到 [0, 1]', () => {
    vi.stubEnv('VITE_OTEL_TRACES_SAMPLER_ARG', 'not-a-number')
    expect(sampleRatio()).toBe(0.15)
    vi.stubEnv('VITE_OTEL_TRACES_SAMPLER_ARG', '5')
    expect(sampleRatio()).toBe(1)
    vi.stubEnv('VITE_OTEL_TRACES_SAMPLER_ARG', '-1')
    expect(sampleRatio()).toBe(0)
  })
})

describe('OTLP 端点：base URL 补默认路径', () => {
  it('无路径 / 只有根斜杠 ⇒ /v1/traces', () => {
    expect(tracesURL('http://tempo.observability.svc:4318')).toBe(
      `http://tempo.observability.svc:4318${DEFAULT_TRACES_PATH}`,
    )
    expect(tracesURL('http://tempo.observability.svc:4318/')).toBe(
      `http://tempo.observability.svc:4318${DEFAULT_TRACES_PATH}`,
    )
  })

  it('显式路径一字不改（不得二次拼接）', () => {
    expect(tracesURL('http://tempo:4318/v1/traces')).toBe('http://tempo:4318/v1/traces')
    expect(tracesURL('http://tempo:4318/otlp/custom')).toBe('http://tempo:4318/otlp/custom')
  })

  it('空端点返回空串（= 只传播不导出）', () => {
    expect(tracesURL('')).toBe('')
  })
})

describe('tracedFetch — 传播', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_OTEL_EXPORTER_OTLP_ENDPOINT', '')
    vi.stubEnv('VITE_OTEL_TRACES_SAMPLER_ARG', '1')
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it('注入合法 traceparent 与 X-Request-ID，且不额外发上报请求', async () => {
    const { mock, calls } = installFetch(() => Promise.resolve(makeResponse(200)))

    await tracedFetch('/api/backtest/1')

    expect(calls).toHaveLength(1)
    const headers = headersOf(calls[0].init)
    expect(headers.traceparent).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/)
    expect(headers['X-Request-ID']).toMatch(/^[0-9a-f]{16}$/)
    // 没配端点 ⇒ 零上报（fetch 只被业务请求调用一次）
    expect(mock).toHaveBeenCalledTimes(1)
  })

  it('采样率为 0 时仍然注入 traceparent（只是 flags=00）', async () => {
    vi.stubEnv('VITE_OTEL_TRACES_SAMPLER_ARG', '0')
    const { calls } = installFetch(() => Promise.resolve(makeResponse(200)))

    await tracedFetch('/api/x')

    expect(headersOf(calls[0].init).traceparent).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-00$/)
  })

  it('显式传入的 traceparent / X-Request-ID 优先，不被覆盖', async () => {
    const parent = `00-${'a'.repeat(32)}-${'b'.repeat(16)}-01`
    const { calls } = installFetch(() => Promise.resolve(makeResponse(200)))

    await tracedFetch('/api/x', { headers: { traceparent: parent, 'X-Request-ID': 'rid-fixed' } })

    const headers = headersOf(calls[0].init)
    expect(headers.traceparent).toBe(parent)
    expect(headers['X-Request-ID']).toBe('rid-fixed')
  })
})

describe('tracedFetch — 上报', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_OTEL_EXPORTER_OTLP_ENDPOINT', 'http://tempo.observability.svc:4318')
    vi.stubEnv('VITE_OTEL_TRACES_SAMPLER_ARG', '1')
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it('成功请求上报一条 CLIENT span，属性含 method / path / status / request_id', async () => {
    const { calls } = installFetch(() => Promise.resolve(makeResponse(200)))

    await tracedFetch('/api/backtest/1', { method: 'POST' })

    expect(calls).toHaveLength(2)
    const exportCall = calls[1]
    expect(exportCall.url).toBe('http://tempo.observability.svc:4318/v1/traces')
    expect((exportCall.init.headers as Record<string, string>)['Content-Type']).toBe('application/json')

    const payload = JSON.parse(String(exportCall.init.body)) as {
      resourceSpans: Array<{
        resource: { attributes: Array<{ key: string; value: { stringValue?: string } }> }
        scopeSpans: Array<{
          spans: Array<{
            traceId: string
            spanId: string
            name: string
            kind: number
            startTimeUnixNano: string
            endTimeUnixNano: string
            attributes: Array<{ key: string; value: Record<string, unknown> }>
            status: { code: number }
          }>
        }>
      }>
    }

    const resource = payload.resourceSpans[0].resource
    expect(resource.attributes[0]).toEqual({ key: 'service.name', value: { stringValue: SERVICE_NAME } })

    const span = payload.resourceSpans[0].scopeSpans[0].spans[0]
    expect(span.name).toBe('POST /api/backtest/1')
    expect(span.kind).toBe(3) // SPAN_KIND_CLIENT
    expect(span.status.code).toBe(1)
    // span 的 trace_id 必须与出站 traceparent 同一个（否则 Tempo 里是两条 trace）
    const traceparent = headersOf(calls[0].init).traceparent
    expect(span.traceId).toBe(traceparent.split('-')[1])
    expect(span.spanId).toBe(traceparent.split('-')[2])

    const attrs = Object.fromEntries(span.attributes.map((a) => [a.key, a.value]))
    expect(attrs['http.request.method']).toEqual({ stringValue: 'POST' })
    expect(attrs['url.path']).toEqual({ stringValue: '/api/backtest/1' })
    expect(attrs['http.response.status_code']).toEqual({ intValue: '200' })
    // 关键：错误 span 要能用同一个 request_id 与 core 日志对齐
    expect(attrs['http.request_id']).toEqual({ stringValue: headersOf(calls[0].init)['X-Request-ID'] })

    // 时间戳是纳秒十进制字符串，且 end >= start
    expect(span.startTimeUnixNano).toMatch(/^\d{19}$/)
    expect(BigInt(span.endTimeUnixNano) >= BigInt(span.startTimeUnixNano)).toBe(true)
  })

  it('网络失败上报 ERROR span（message 带原因）后原样抛出', async () => {
    const { calls } = installFetch((url) => {
      if (url.includes(DEFAULT_TRACES_PATH)) return Promise.resolve(makeResponse(200))
      return Promise.reject(new Error('network down'))
    })

    await expect(tracedFetch('/api/x')).rejects.toThrow('network down')

    const body = JSON.parse(String(calls[1].init.body)) as {
      resourceSpans: Array<{ scopeSpans: Array<{ spans: Array<{ status: { code: number; message?: string }; attributes: Array<{ key: string }> }> }> }>
    }
    const span = body.resourceSpans[0].scopeSpans[0].spans[0]
    expect(span.status.code).toBe(2)
    expect(span.status.message).toBe('network down')
    // 没有响应就不写 status_code 属性
    expect(span.attributes.map((a) => a.key)).not.toContain('http.response.status_code')
  })

  it('5xx 记为 ERROR', async () => {
    const { calls } = installFetch(() => Promise.resolve(makeResponse(503)))

    await tracedFetch('/api/x')

    const body = JSON.parse(String(calls[1].init.body)) as {
      resourceSpans: Array<{ scopeSpans: Array<{ spans: Array<{ status: { code: number } }> }> }>
    }
    expect(body.resourceSpans[0].scopeSpans[0].spans[0].status.code).toBe(2)
  })

  it('上报 fetch 失败不影响业务请求（返回 200 照常）', async () => {
    installFetch((url) => {
      if (url.includes(DEFAULT_TRACES_PATH)) return Promise.reject(new Error('collector 挂了'))
      return Promise.resolve(makeResponse(200))
    })

    const res = await tracedFetch('/api/x')
    expect(res.status).toBe(200)
  })
})

describe('exportSpans / buildOtlpPayload', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it('没有端点时 exportSpans 不发请求', () => {
    vi.stubEnv('VITE_OTEL_EXPORTER_OTLP_ENDPOINT', '')
    const { mock } = installFetch(() => Promise.resolve(makeResponse(200)))
    const span: SpanRecord = {
      name: 'GET /x',
      traceId: 'a'.repeat(32),
      spanId: 'b'.repeat(16),
      startUnixNano: 1n,
      endUnixNano: 2n,
      attributes: {},
      statusCode: 1,
    }
    exportSpans([span])
    expect(mock).not.toHaveBeenCalled()
  })

  it('空 span 列表不发请求', () => {
    vi.stubEnv('VITE_OTEL_EXPORTER_OTLP_ENDPOINT', 'http://tempo:4318')
    const { mock } = installFetch(() => Promise.resolve(makeResponse(200)))
    exportSpans([])
    expect(mock).not.toHaveBeenCalled()
  })

  it('statusCode=0（UNSET）不写 status 字段', () => {
    const payload = buildOtlpPayload([
      {
        name: 'GET /x',
        traceId: 'a'.repeat(32),
        spanId: 'b'.repeat(16),
        startUnixNano: 1n,
        endUnixNano: 2n,
        attributes: { 'http.request.method': 'GET', 'retry.attempt': 2, 'sampled.out': true },
        statusCode: 0,
      },
    ]) as {
      resourceSpans: Array<{ scopeSpans: Array<{ spans: Array<Record<string, unknown> & { attributes: Array<{ key: string; value: Record<string, unknown> }> }> }> }>
    }
    const span = payload.resourceSpans[0].scopeSpans[0].spans[0]
    expect('status' in span).toBe(false)
    const attrs = Object.fromEntries(span.attributes.map((a) => [a.key, a.value]))
    expect(attrs['retry.attempt']).toEqual({ intValue: '2' })
    expect(attrs['sampled.out']).toEqual({ boolValue: true })
  })
})
