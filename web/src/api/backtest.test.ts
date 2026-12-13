import { describe, it, expect, afterEach, vi } from 'vitest'
import { getOHLCV } from './backtest'

/**
 * F9：data-service 的 `GET /ohlcv/{symbol}` 只认 `YYYYMMDD`
 * （tellurion-data `internal/httpapi/legacy_read.go` 的 parseCompactDateParam）。
 * 回测结果里的日期是 ISO，必须在这一层收敛，否则报告价格图 400 空掉。
 */
interface Captured {
  url: string
  method: string
}

function captureFetch(): Captured[] {
  const calls: Captured[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: unknown, init?: { method?: string }) => {
      calls.push({ url: String(input), method: init?.method ?? 'GET' })
      return {
        ok: true,
        status: 200,
        statusText: 'OK',
        json: () => Promise.resolve({ ohlcv: [] }),
      } as Response
    }),
  )
  return calls
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('getOHLCV 的日期口径（F9）', () => {
  it('ISO 日期转成 YYYYMMDD', async () => {
    const calls = captureFetch()
    await getOHLCV('600000.SH', '2024-01-01', '2024-06-30')
    expect(calls[0].url).toBe('/api/ohlcv/600000.SH?start_date=20240101&end_date=20240630')
  })

  it('已是 YYYYMMDD 的值原样保留', async () => {
    const calls = captureFetch()
    await getOHLCV('600000.SH', '20240101', '20240630')
    expect(calls[0].url).toBe('/api/ohlcv/600000.SH?start_date=20240101&end_date=20240630')
  })

  it('带时间的 ISO 只取日期部分', async () => {
    const calls = captureFetch()
    await getOHLCV('600000.SH', '2024-01-01T00:00:00Z', '2024-06-30T15:00:00Z')
    expect(calls[0].url).toBe('/api/ohlcv/600000.SH?start_date=20240101&end_date=20240630')
  })

  it('无法识别的值原样透传，让后端报自己的原因（不在前端猜日期）', async () => {
    const calls = captureFetch()
    await getOHLCV('600000.SH', 'not-a-date', '')
    expect(calls[0].url).toBe('/api/ohlcv/600000.SH?start_date=not-a-date&end_date=')
  })
})
