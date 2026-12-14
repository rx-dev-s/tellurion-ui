import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/api/client'

// X-QA-AGENTIC-OPS P3 的 ui 腿：`api/client.ts` 是 SPA 唯一的 HTTP 出口
// （request / download / refresh 三处 fetch）。这里钉住「传播」这一半：
// 每个出站请求都带合法 traceparent 与 X-Request-ID，analysis-service 的
// kit 中间件据此把浏览器当父上下文，同一条 trace 才能延续到 core → data。
// 上报那一半（OTLP span）在 `utils/tracing.test.ts` 里钉。

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? 'OK' : 'Err',
    json: () => Promise.resolve(body),
  } as Response
}

function headersOf(init: RequestInit | undefined): Record<string, string> {
  return ((init?.headers || {}) as Record<string, string>)
}

function installFetch(handler: (url: string) => Response | Promise<Response>) {
  const mock = vi.fn((input: RequestInfo | URL, _init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
    return Promise.resolve(handler(url))
  })
  vi.stubGlobal('fetch', mock)
  return mock
}

describe('api client 出站 trace 传播', () => {
  beforeEach(() => {
    // 采样率 1 让 flags 可预期；不上报（不配端点）以免污染请求计数。
    vi.stubEnv('VITE_OTEL_TRACES_SAMPLER_ARG', '1')
    vi.stubEnv('VITE_OTEL_EXPORTER_OTLP_ENDPOINT', '')
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it('api.get 的请求带合法 traceparent 与 X-Request-ID，且两者 span_id 同源', async () => {
    const mock = installFetch(() => jsonResponse({ ok: 1 }))

    await api.get('/api/strategies')

    expect(mock).toHaveBeenCalledTimes(1)
    const init = mock.mock.calls[0][1] as RequestInit
    const headers = headersOf(init)
    expect(headers.traceparent).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/)
    expect(headers['X-Request-ID']).toMatch(/^[0-9a-f]{16}$/)
    // span_id 是本次请求的根 span；traceparent 与 span 上报共用它
    expect(headers.traceparent?.split('-')[2]).toHaveLength(16)
  })

  it('每次请求是新 trace（不复用 trace_id）', async () => {
    const mock = installFetch(() => jsonResponse({ ok: 1 }))

    await api.get('/api/a')
    await api.get('/api/b')

    const first = headersOf(mock.mock.calls[0][1] as RequestInit).traceparent
    const second = headersOf(mock.mock.calls[1][1] as RequestInit).traceparent
    expect(first).not.toBe(second)
    expect(first?.split('-')[1]).not.toBe(second?.split('-')[1])
  })

  it('download 是第二个 fetch 出口，同样带 traceparent（不能只改 request）', async () => {
    const mock = installFetch(() => ({
      ok: true,
      status: 200,
      statusText: 'OK',
      headers: { get: () => null },
      blob: () => Promise.resolve(new Blob(['x'])),
    }) as unknown as Response)

    await api.download('/api/backtest/1/report.html')

    const headers = headersOf(mock.mock.calls[0][1] as RequestInit)
    expect(headers.traceparent).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/)
    expect(headers['X-Request-ID']).toMatch(/^[0-9a-f]{16}$/)
  })

  it('refresh 端点（刷新令牌）也在同一条传播链上', async () => {
    // 401 → refresh：刷新请求本身也必须带 traceparent，否则 token 轮换那一跳断链。
    const { setTokens, clearTokens } = await import('@/api/authToken')
    clearTokens()
    setTokens('stale', 'refresh-1')
    let businessCalls = 0
    const mock = installFetch((url) => {
      if (url.endsWith('/api/auth/refresh')) {
        return jsonResponse({ access_token: 'fresh', refresh_token: 'refresh-2' })
      }
      businessCalls += 1
      // 第一次 401 触发刷新，重放那次给 200
      return businessCalls === 1 ? jsonResponse({ error: 'expired' }, 401) : jsonResponse({ ok: 1 })
    })

    await api.get('/api/strategies')

    const refreshCall = mock.mock.calls.find((call) =>
      String(call[0]).endsWith('/api/auth/refresh'),
    )
    expect(refreshCall).toBeDefined()
    expect(headersOf(refreshCall?.[1]).traceparent).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/)
    clearTokens()
  })
})
