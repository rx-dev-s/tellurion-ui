import { describe, it, expect, beforeEach, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import ManualOrderRiskParamsCard from './ManualOrderRiskParamsCard.vue'
import { ApiError } from '@/api/client'
import type { RiskParamSnapshot } from '@/api/riskParams'

/**
 * 配置卡片的判据（ADR-055 / `UI-V2-W5-V42-RISK-PARAMS-ENTRY`）：
 *   - 缺值写「未登记」而不是 0；四层来源与治理值同屏；
 *   - 治理面优先必须显式写「已保存但当前不生效」；
 *   - 门未接线（applicable=false）时禁用编辑；
 *   - 本地范围校验、409 stale、503 读不到都各有说法；
 *   - 回滚 = 用旧值再写一行（source=rollback），不删历史。
 */

const { getMock, putMock } = vi.hoisted(() => ({
  getMock: vi.fn(),
  putMock: vi.fn(),
}))

vi.mock('@/api/riskParams', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/riskParams')>()
  return {
    ...actual,
    getManualOrderRiskParams: getMock,
    updateManualOrderRiskParams: putMock,
  }
})

const TURNOVER = 'risk.turnover.daily_fraction'
const CAP = 'risk.liquidity.participation_cap'

function snapshot(overrides: Partial<RiskParamSnapshot> = {}): RiskParamSnapshot {
  return {
    params: [
      {
        key: TURNOVER,
        effective_value: 0.2,
        effective_source: 'config_seed',
        stored_value: null,
        governance_value: null,
        seed_value: 0.2,
        applicable: true,
        range: { min_exclusive: 0, max_inclusive: 1 },
        effective_hint: '当日换手账未开账则立即生效；已开账则自下一交易日起生效',
      },
      {
        key: CAP,
        effective_value: 0.1,
        effective_source: 'config_seed',
        stored_value: null,
        governance_value: null,
        seed_value: 0.1,
        applicable: true,
        range: { min_exclusive: 0, max_inclusive: 1 },
        effective_hint: '即时生效；治理面已登记时以治理面为准',
      },
    ],
    history: [],
    ...overrides,
  }
}

async function mountCard() {
  const wrapper = mount(ManualOrderRiskParamsCard)
  await flushPromises()
  return wrapper
}

beforeEach(() => {
  getMock.mockReset()
  putMock.mockReset()
})

describe('ManualOrderRiskParamsCard — 读面语义', () => {
  it('缺值写「未登记」，不渲染成 0', async () => {
    const data = snapshot()
    data.params[1].effective_value = null
    data.params[1].effective_source = 'not_registered'
    data.params[1].stored_value = null
    data.params[1].seed_value = null
    getMock.mockResolvedValue(data)

    const w = await mountCard()
    expect(w.find(`[data-testid="risk-param-effective-${CAP}"]`).text()).toBe('未登记')
    expect(w.find(`[data-testid="risk-param-stored-${CAP}"]`).text()).toBe('未登记')
    expect(w.find(`[data-testid="risk-param-seed-${CAP}"]`).text()).toBe('未登记')
    expect(w.find(`[data-testid="risk-param-source-${CAP}"]`).text()).toBe('未登记')
  })

  it('治理面优先：生效值取治理值、覆盖值单独上屏并提示不生效', async () => {
    const data = snapshot()
    data.params[1].effective_value = 0.15
    data.params[1].effective_source = 'governance'
    data.params[1].governance_value = 0.15
    data.params[1].stored_value = 0.25
    data.params[1].seed_value = 0.1
    getMock.mockResolvedValue(data)

    const w = await mountCard()
    expect(w.find(`[data-testid="risk-param-effective-${CAP}"]`).text()).toBe('0.15')
    expect(w.find(`[data-testid="risk-param-source-${CAP}"]`).text()).toBe('治理面登记')
    expect(w.find(`[data-testid="risk-param-stored-${CAP}"]`).text()).toBe('0.25')
    expect(w.find(`[data-testid="risk-param-governance-${CAP}"]`).text()).toBe('0.15')

    const warning = w.find(`[data-testid="risk-param-governance-warning-${CAP}"]`)
    expect(warning.exists()).toBe(true)
    expect(warning.text()).toContain('当前不生效')
    expect(warning.text()).toContain('治理面优先')
  })

  it('门未接线：输入禁用并写出原因', async () => {
    const data = snapshot()
    data.params[0].applicable = false
    data.params[0].applicable_reason = '换手门未接线（缺换手账本 / 交易日历 / 账户身份）'
    getMock.mockResolvedValue(data)

    const w = await mountCard()
    expect(w.find(`[data-testid="risk-param-inapplicable-${TURNOVER}"]`).text()).toContain('未接线')
    expect(
      w.find(`[data-testid="risk-param-input-${TURNOVER}"]`).attributes('disabled'),
    ).toBeDefined()
    expect(
      w.find(`[data-testid="risk-param-save-${TURNOVER}"]`).attributes('disabled'),
    ).toBeDefined()
  })

  it('换手比例必须提示回测记账口径不热更新', async () => {
    getMock.mockResolvedValue(snapshot())
    const w = await mountCard()
    expect(w.find('[data-testid="risk-param-turnover-backtest-hint"]').text()).toContain('回测')
  })

  it('读面 503：只报错不渲染可编辑快照', async () => {
    getMock.mockRejectedValue(new ApiError(503, '服务暂时不可用'))
    const w = await mountCard()
    expect(w.find('[data-testid="risk-params-error"]').text()).toContain('读取风险参数失败')
    expect(w.find(`[data-testid="risk-param-input-${CAP}"]`).exists()).toBe(false)
  })
})

describe('ManualOrderRiskParamsCard — 本地校验与写入', () => {
  it('1.0001 / 0 / 非数 一律拦下并点名键', async () => {
    getMock.mockResolvedValue(snapshot())
    const w = await mountCard()
    const input = w.find(`[data-testid="risk-param-input-${CAP}"]`)

    await input.setValue('1.0001')
    expect(w.find(`[data-testid="risk-param-validation-${CAP}"]`).exists()).toBe(true)
    expect(w.find(`[data-testid="risk-param-save-${CAP}"]`).attributes('disabled')).toBeDefined()

    await input.setValue('0')
    expect(w.find(`[data-testid="risk-param-validation-${CAP}"]`).text()).toContain('大于 0')

    await input.setValue('')
    expect(w.find(`[data-testid="risk-param-validation-${CAP}"]`).exists()).toBe(false)
    expect(w.find(`[data-testid="risk-param-save-${CAP}"]`).attributes('disabled')).toBeDefined()
  })

  it('保存带 expected_value（当前覆盖值）并提示生效时机', async () => {
    const data = snapshot()
    data.params[0].stored_value = 0.2
    data.params[0].effective_source = 'runtime_override'
    getMock.mockResolvedValue(data)
    putMock.mockResolvedValue(data)

    const w = await mountCard()
    await w.find(`[data-testid="risk-param-input-${TURNOVER}"]`).setValue('0.3')
    await w.find(`[data-testid="risk-param-save-${TURNOVER}"]`).trigger('click')
    await flushPromises()

    expect(putMock).toHaveBeenCalledWith(
      [{ key: TURNOVER, value: 0.3, expected_value: 0.2 }],
      { reason: 'system-admin 手工编辑' },
    )
    const message = w.find('[data-testid="risk-params-message"]').text()
    expect(message).toContain('已保存')
    expect(message).toContain('下一交易日')
  })

  it('409 stale：提示被他人修改并重新读面', async () => {
    getMock.mockResolvedValue(snapshot())
    putMock.mockRejectedValue(new ApiError(409, '冲突'))
    const w = await mountCard()
    expect(getMock).toHaveBeenCalledTimes(1)

    await w.find(`[data-testid="risk-param-input-${CAP}"]`).setValue('0.2')
    await w.find(`[data-testid="risk-param-save-${CAP}"]`).trigger('click')
    await flushPromises()

    expect(w.find('[data-testid="risk-params-stale"]').text()).toContain('已被他人修改')
    expect(getMock).toHaveBeenCalledTimes(2)
  })

  it('回滚用旧值再写一行（source=rollback），历史不删', async () => {
    const data = snapshot({
      history: [
        {
          id: 7,
          key: CAP,
          old_value: 0.1,
          new_value: 0.25,
          source: 'api',
          actor: 'admin:admin',
          reason: '临时放宽',
          request_id: 'req-7',
          created_at: '2026-12-16T02:00:00Z',
        },
      ],
    })
    getMock.mockResolvedValue(data)
    putMock.mockResolvedValue(data)

    const w = await mountCard()
    const rollback = w.find('[data-testid="risk-param-rollback-7"]')
    expect(rollback.exists()).toBe(true)
    await rollback.trigger('click')
    await flushPromises()

    expect(putMock).toHaveBeenCalledWith([{ key: CAP, value: 0.1 }], {
      reason: '回滚审计 #7',
      source: 'rollback',
    })
    expect(w.find('[data-testid="risk-params-message"]').text()).toContain('已回滚')
  })
})
