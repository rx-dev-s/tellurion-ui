import { describe, it, expect, vi, beforeEach } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import ManualOrderPanel from './ManualOrderPanel.vue'
import * as execApi from '@/api/execution'
import { ApiError } from '@/api/client'

vi.mock('@/api/execution', () => ({
  createOrder: vi.fn(),
}))

const baseOrder = {
  order_id: 'ord-1',
  symbol: '600000.SH',
  status: 'filled',
  filled_qty: 100,
  avg_price: 10.5,
  commission: 5,
  timestamp: '2026-12-01T09:30:00Z',
}

const chain = {
  preset: 'manual_order' as const,
  verdict: 'not_adjudicated' as const,
  summary: '本次订单未经任何风控闸门裁决（来源 manual_order：6 道门全部未评估）',
  gate_order_version: 'gate-order-v1',
  gate_order_hash: 'ab3784f0c1e2d3a4b5c6d7e8f90123456789abcdef0123456789abcdef012345',
  evaluated: 0,
  not_evaluated: 6,
  gates: [
    { gate: 'freshness' as const, class: 'veto' as const, position: 0, status: 'not_evaluated' as const, reason: '无预测输入' },
    { gate: 'breaker' as const, class: 'veto' as const, position: 1, status: 'not_evaluated' as const, reason: '无触发源' },
    { gate: 'cooldown' as const, class: 'veto' as const, position: 2, status: 'not_evaluated' as const, reason: '无事件源' },
    { gate: 'turnover' as const, class: 'veto' as const, position: 3, status: 'not_evaluated' as const, reason: '无预算输入' },
    { gate: 'bounds' as const, class: 'veto' as const, position: 4, status: 'not_evaluated' as const, reason: '无参数包' },
    { gate: 'liquidity' as const, class: 'clip' as const, position: 5, status: 'not_evaluated' as const, reason: '无 ADT' },
  ],
}

const CLIENT_ORDER_ID = /^core-[0-9a-f]+$/

function mountPanel() {
  return mount(ManualOrderPanel)
}

async function fillAndSubmit(w: ReturnType<typeof mountPanel>) {
  await w.find('[data-testid="manual-order-symbol"] input').setValue('600000.SH')
  await w.find('[data-testid="manual-order-quantity"] input').setValue('100')
  await w.find('[data-testid="manual-order-submit"]').trigger('click')
  await flushPromises()
}

describe('ManualOrderPanel — 提交前就说明这条路径没有风控在判', () => {
  beforeEach(() => {
    vi.mocked(execApi.createOrder).mockReset()
  })

  it('未提交时就显示「只有硬边界会真判、其余五道未评估」，不是等结果出来才说', () => {
    const w = mountPanel()

    const preflight = w.find('[data-testid="manual-order-preflight"]')
    expect(preflight.exists()).toBe(true)
    expect(preflight.text()).toContain('硬边界')
    expect(preflight.text()).toContain('未评估')
    expect(preflight.text()).toContain('manual_order')
    // 未提交时没有任何结论块 —— 不凭空画一个 verdict
    expect(w.find('[data-testid="risk-chain-verdict"]').exists()).toBe(false)
    expect(w.find('[data-testid="risk-chain-unavailable"]').exists()).toBe(false)
  })
})

describe('ManualOrderPanel — 201 的 risk_chain 原样上屏', () => {
  beforeEach(() => {
    vi.mocked(execApi.createOrder).mockReset()
  })

  it('提交请求体按表单发出，价格未填时不带 price，且带幂等键', async () => {
    vi.mocked(execApi.createOrder).mockResolvedValue({ ...baseOrder, risk_chain: chain })
    const w = mountPanel()

    await fillAndSubmit(w)

    expect(execApi.createOrder).toHaveBeenCalledTimes(1)
    const req = vi.mocked(execApi.createOrder).mock.calls[0][0]
    expect(req).toEqual(
      expect.objectContaining({
        symbol: '600000.SH',
        side: 'long',
        type: 'market',
        quantity: 100,
      }),
    )
    expect(req).not.toHaveProperty('price')
    expect(req.client_order_id).toMatch(CLIENT_ORDER_ID)
    // 写请求不自动重发
    expect(vi.mocked(execApi.createOrder).mock.calls.length).toBe(1)
  })

  it('返回带 risk_chain：总体结论与六门未评估同时可见，且结论不在明细里', async () => {
    vi.mocked(execApi.createOrder).mockResolvedValue({ ...baseOrder, risk_chain: chain })
    const w = mountPanel()

    await fillAndSubmit(w)

    expect(w.find('[data-testid="manual-order-result"]').text()).toContain('ord-1')
    expect(w.find('[data-testid="risk-chain-verdict-label"]').text()).toBe('未经任何风控闸门裁决')
    expect(w.find('[data-testid="risk-chain-summary"]').text()).toContain(
      '本次订单未经任何风控闸门裁决',
    )
    const gates = w.find('[data-testid="risk-chain-gates"]')
    expect(gates.findAll('[data-gate-status="not-evaluated"]').length).toBe(6)
    expect(gates.text()).not.toContain('本次订单未经任何风控闸门裁决')
  })

  it('返回不带 risk_chain：写「读不到」，不当成没有闸门或全部通过', async () => {
    vi.mocked(execApi.createOrder).mockResolvedValue({ ...baseOrder })
    const w = mountPanel()

    await fillAndSubmit(w)

    expect(w.find('[data-testid="risk-chain-unavailable"]').exists()).toBe(true)
    expect(w.find('[data-testid="risk-chain-gates"]').exists()).toBe(false)
    expect(w.find('[data-testid="manual-order-result"]').text()).not.toContain('已裁决')
  })

  it('提交失败：显示后端原话，且不渲染任何结论块', async () => {
    vi.mocked(execApi.createOrder).mockRejectedValue(new ApiError(403, '无权限：需要 trader 角色'))
    const w = mountPanel()

    await fillAndSubmit(w)

    expect(w.find('[data-testid="manual-order-error"]').text()).toContain('需要 trader 角色')
    expect(w.find('[data-testid="manual-order-result"]').exists()).toBe(false)
    expect(w.find('[data-testid="risk-chain-verdict"]').exists()).toBe(false)
  })

  it('recovered=true：标明是查单找回的旧单，不冒充本次新成交', async () => {
    vi.mocked(execApi.createOrder).mockResolvedValue({ ...baseOrder, recovered: true })
    const w = mountPanel()

    await fillAndSubmit(w)

    const recovered = w.find('[data-testid="manual-order-recovered"]')
    expect(recovered.exists()).toBe(true)
    expect(recovered.text()).toContain('旧单')
    expect(w.find('[data-testid="manual-order-result"]').text()).toContain('ord-1')
  })
})

describe('ManualOrderPanel — 决策身份（decision_id）是必填输入', () => {
  beforeEach(() => {
    vi.mocked(execApi.createOrder).mockReset()
  })

  it('填写后随请求发出（trim 后的值）', async () => {
    vi.mocked(execApi.createOrder).mockResolvedValue({ ...baseOrder })
    const w = mountPanel()

    await w.find('[data-testid="manual-order-decision-id"] input').setValue('  0a1b2c3d4e5f60718293a4b5c6d7e8f9  ')
    await fillAndSubmit(w)

    expect(execApi.createOrder).toHaveBeenCalledTimes(1)
    const req = vi.mocked(execApi.createOrder).mock.calls[0][0]
    expect(req.decision_id).toBe('0a1b2c3d4e5f60718293a4b5c6d7e8f9')
  })

  it('缺 decision_id 被 core 400 时：显示后端原话 + code + 引导，不伪造成功态', async () => {
    vi.mocked(execApi.createOrder).mockRejectedValue(
      new ApiError(400, 'decision_id is required: 手工单必须引用一条已存在的决策（空串会让订单→决策的身份链断裂，fail-closed 失效）', {
        status: 'invalid_request',
        code: 'decision_id_required',
        field: 'decision_id',
      }),
    )
    const w = mountPanel()

    await fillAndSubmit(w)

    expect(w.find('[data-testid="manual-order-error-message"]').text()).toContain('decision_id is required')
    expect(w.find('[data-testid="manual-order-error-code"]').text()).toContain('decision_id_required')
    expect(w.find('[data-testid="manual-order-error-code"]').text()).toContain('decision_id')
    expect(w.find('[data-testid="manual-order-error-hint"]').text()).toContain('不会代生成')
    expect(w.find('[data-testid="manual-order-result"]').exists()).toBe(false)
  })
})

describe('ManualOrderPanel — 同一笔订单意图复用同一个 client_order_id', () => {
  beforeEach(() => {
    vi.mocked(execApi.createOrder).mockReset()
  })

  it('首次失败后原样重提：复用同一个幂等键', async () => {
    vi.mocked(execApi.createOrder).mockRejectedValue(new ApiError(503, '通道暂不可用'))
    const w = mountPanel()

    await fillAndSubmit(w)
    await w.find('[data-testid="manual-order-submit"]').trigger('click')
    await flushPromises()

    expect(execApi.createOrder).toHaveBeenCalledTimes(2)
    const first = vi.mocked(execApi.createOrder).mock.calls[0][0]
    const second = vi.mocked(execApi.createOrder).mock.calls[1][0]
    expect(first.client_order_id).toMatch(CLIENT_ORDER_ID)
    expect(second.client_order_id).toBe(first.client_order_id)
  })

  it('成功之后再次提交：换新键（这是另一笔意图）', async () => {
    vi.mocked(execApi.createOrder).mockResolvedValue({ ...baseOrder })
    const w = mountPanel()

    await fillAndSubmit(w)
    await w.find('[data-testid="manual-order-submit"]').trigger('click')
    await flushPromises()

    expect(execApi.createOrder).toHaveBeenCalledTimes(2)
    const ids = vi
      .mocked(execApi.createOrder)
      .mock.calls.map((c) => c[0].client_order_id)
    expect(ids[0]).toMatch(CLIENT_ORDER_ID)
    expect(ids[1]).toMatch(CLIENT_ORDER_ID)
    expect(ids[1]).not.toBe(ids[0])
  })

  it('失败后改了表单再提交：换新键（意图已变）', async () => {
    vi.mocked(execApi.createOrder).mockRejectedValue(new ApiError(503, '通道暂不可用'))
    const w = mountPanel()

    await fillAndSubmit(w)
    await w.find('[data-testid="manual-order-quantity"] input').setValue('200')
    await w.find('[data-testid="manual-order-submit"]').trigger('click')
    await flushPromises()

    expect(execApi.createOrder).toHaveBeenCalledTimes(2)
    const ids = vi
      .mocked(execApi.createOrder)
      .mock.calls.map((c) => c[0].client_order_id)
    expect(ids[0]).toMatch(CLIENT_ORDER_ID)
    expect(ids[1]).toMatch(CLIENT_ORDER_ID)
    expect(ids[1]).not.toBe(ids[0])
  })
})
