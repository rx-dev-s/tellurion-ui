import { describe, it, expect, afterEach, vi } from 'vitest'
import {
  getManualOrderRiskParams,
  riskParamLabel,
  riskParamSourceLabel,
  updateManualOrderRiskParams,
  validateRiskParamInput,
} from './riskParams'

/**
 * 风险参数配置面的 API 层判据（ADR-055）：
 *   - 读写路径与请求体形状与 core openapi 一致；
 *   - 本地范围校验与 core 同口径 `0 < x ≤ 1`（空串 / 非数 / 0 / 1.0001 都拦）；
 *   - 来源标签是唯一措辞源（页面与判据共用）。
 */
interface Captured {
  url: string
  method: string
  body: string
}

function captureFetch(): Captured[] {
  const calls: Captured[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: unknown, init?: { method?: string; body?: string }) => {
      calls.push({
        url: String(input),
        method: init?.method ?? 'GET',
        body: typeof init?.body === 'string' ? init.body : '',
      })
      const payload =
        init?.method === 'PUT'
          ? { params: [], history: [] }
          : { params: [], history: [] }
      return {
        ok: true,
        status: 200,
        statusText: 'OK',
        json: () => Promise.resolve(payload),
      } as Response
    }),
  )
  return calls
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('riskParams API', () => {
  it('读面走 GET /api/risk/manual-order-params', async () => {
    const calls = captureFetch()
    await getManualOrderRiskParams()
    expect(calls[0].url).toBe('/api/risk/manual-order-params')
    expect(calls[0].method).toBe('GET')
  })

  it('写面走 PUT 且带 changes / reason / source', async () => {
    const calls = captureFetch()
    await updateManualOrderRiskParams(
      [{ key: 'risk.liquidity.participation_cap', value: 0.2, expected_value: null }],
      { reason: '降低冲击' },
    )
    expect(calls[0].url).toBe('/api/risk/manual-order-params')
    expect(calls[0].method).toBe('PUT')
    const body = JSON.parse(calls[0].body)
    expect(body.source).toBe('api')
    expect(body.reason).toBe('降低冲击')
    expect(body.changes).toEqual([
      { key: 'risk.liquidity.participation_cap', value: 0.2, expected_value: null },
    ])
  })

  it('回滚走 source=rollback', async () => {
    const calls = captureFetch()
    await updateManualOrderRiskParams(
      [{ key: 'risk.turnover.daily_fraction', value: 0.2 }],
      { source: 'rollback' },
    )
    expect(JSON.parse(calls[0].body).source).toBe('rollback')
  })
})

describe('validateRiskParamInput 与 core 同口径', () => {
  it('空串 / 非数 / 0 / 负数 / 大于 1 一律拦下', () => {
    expect(validateRiskParamInput('')).not.toBe('')
    expect(validateRiskParamInput('  ')).not.toBe('')
    expect(validateRiskParamInput('abc')).not.toBe('')
    expect(validateRiskParamInput('0')).not.toBe('')
    expect(validateRiskParamInput('-0.1')).not.toBe('')
    expect(validateRiskParamInput('1.0001')).not.toBe('')
  })

  it('(0,1] 内的值通过', () => {
    expect(validateRiskParamInput('0.1')).toBe('')
    expect(validateRiskParamInput('1')).toBe('')
    expect(validateRiskParamInput(' 0.25 ')).toBe('')
  })
})

describe('展示措辞', () => {
  it('来源四态各有中文标签，未登记不能写成 0', () => {
    expect(riskParamSourceLabel('governance')).toBe('治理面登记')
    expect(riskParamSourceLabel('runtime_override')).toBe('运行时覆盖')
    expect(riskParamSourceLabel('config_seed')).toBe('配置种子')
    expect(riskParamSourceLabel('not_registered')).toBe('未登记')
  })

  it('参数键有可读名', () => {
    expect(riskParamLabel('risk.turnover.daily_fraction')).toBe('日换手比例')
    expect(riskParamLabel('risk.liquidity.participation_cap')).toBe('单笔参与率上限')
  })
})
