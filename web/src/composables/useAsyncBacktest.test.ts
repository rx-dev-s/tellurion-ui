// useAsyncBacktest.test.ts —— UI-REDESIGN-BACKTEST 断言 2：
// 异步提交 503 时必须保住后端点名的那条缺失配置，且**不自动重发**。
//
// 为什么不在页面里测：`api/client` 对 5xx 一律落状态码模板（信息泄露收口），
// 后端点名的 `ORCHESTRATION_URL` 只活在响应 body 里；如果 composable 不把它
// 取回来，页面就只能显示「服务暂时不可用」，用户无从知道该去改哪个配置。

import { beforeEach, describe, expect, it, vi } from 'vitest'

const holder = vi.hoisted(() => ({
  create: vi.fn(),
  getJob: vi.fn(),
  getReport: vi.fn(),
}))

vi.mock('@/api/backtest', () => ({
  createBacktestJob: (...args: unknown[]) => holder.create(...args),
  getBacktestJob: (...args: unknown[]) => holder.getJob(...args),
  getBacktestReport: (...args: unknown[]) => holder.getReport(...args),
}))

import { useAsyncBacktest } from './useAsyncBacktest'
import { ApiError } from '@/api/client'

const REQ = {
  strategy_id: 'momentum',
  universe: '600000.SH',
  start_date: '2024-01-01',
  end_date: '2024-06-30',
  locked_params: { fill_timing: 'next_open' as const, slippage_rate: 0.001, commission_rate: 0.0003 },
}

describe('useAsyncBacktest — 提交失败', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('503 保留后端点名的缺失配置，且只发一次（写操作不自动重发）', async () => {
    holder.create.mockRejectedValue(
      new ApiError(503, '服务暂时不可用，请稍后重试', {
        error:
          'async backtest requires ORCHESTRATION_URL (not configured); set ORCHESTRATION_URL to enable mode=async',
      }),
    )

    const { state, submit } = useAsyncBacktest()
    await submit(REQ)

    expect(holder.create).toHaveBeenCalledTimes(1)
    expect(state.value.status).toBe('failed')
    expect(state.value.error).toContain('ORCHESTRATION_URL')
    expect(state.value.error).toContain('503')
  })

  it('非 503 的错误保持原有文案（不把任意 5xx 的 body 当原话往外抛）', async () => {
    holder.create.mockRejectedValue(new ApiError(500, '服务器内部错误', { error: 'boom: internal' }))

    const { state, submit } = useAsyncBacktest()
    await submit(REQ)

    expect(state.value.status).toBe('failed')
    expect(state.value.error).toBe('服务器内部错误')
  })
})
