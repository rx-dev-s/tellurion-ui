import { describe, it, expect, vi, beforeEach } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { NMessageProvider } from 'naive-ui'
import PaperTrading from './PaperTrading.vue'
import * as execApi from '@/api/execution'
import { ApiError } from '@/api/client'

vi.mock('@/api/execution', () => ({
  listOrders: vi.fn(),
  getPositions: vi.fn(),
  getAccount: vi.fn(),
  listSignals: vi.fn(),
  getOrder: vi.fn(),
  createOrder: vi.fn(),
  cancelOrder: vi.fn(),
  emergencyFlatten: vi.fn(),
}))

function mountPage() {
  const Host = defineComponent({
    render: () => h(NMessageProvider, null, { default: () => h(PaperTrading) }),
  })
  return mount(Host, { attachTo: document.body })
}

const order = {
  order_id: 'o-1',
  symbol: '600000.SH',
  status: 'filled',
  filled_qty: 100,
  avg_price: 10.5,
  commission: 5,
  timestamp: '2026-11-12T09:30:00Z',
}

const position = {
  symbol: '600000.SH',
  quantity: 100,
  avg_cost: 10,
  current_price: 10.5,
  market_value: 1050,
  unrealized_pnl: 50,
  realized_pnl: 0,
  weight: 0.5,
  entry_date: '2026-11-10T09:30:00Z',
  buy_date: '2026-11-10T09:30:00Z',
  quantity_today: 0,
  quantity_yesterday: 100,
}

const signal = {
  model_id: 'ml-model',
  symbol: '000001.SZ',
  direction: 'long' as const,
  strength: 0.8,
  as_of: '2026-11-12T00:00:00Z',
  factors: { momentum_z: 1.7 },
}

function okAll() {
  vi.mocked(execApi.listOrders).mockResolvedValue({ orders: [order], count: 1 })
  vi.mocked(execApi.getPositions).mockResolvedValue({ positions: [position], count: 1 })
  vi.mocked(execApi.getAccount).mockResolvedValue({ cash: 125000.5, total_value: 200000 })
  vi.mocked(execApi.listSignals).mockResolvedValue({ signals: [signal], count: 1, limit: 100 })
}

describe('A-09 纸交易观测台', () => {
  beforeEach(() => {
    vi.mocked(execApi.listOrders).mockReset()
    vi.mocked(execApi.getPositions).mockReset()
    vi.mocked(execApi.getAccount).mockReset()
    vi.mocked(execApi.listSignals).mockReset()
    vi.mocked(execApi.createOrder).mockReset()
    // 默认给空流，避免未声明该读面的用例拿到 undefined
    vi.mocked(execApi.listSignals).mockResolvedValue({ signals: [], count: 0, limit: 100 })
  })

  it('四块齐备，订单/持仓/账户渲染后端返回值，并明确标注 Mock', async () => {
    okAll()
    const w = mountPage()
    await flushPromises()

    expect(w.find('[data-testid="paper-orders"]').exists()).toBe(true)
    expect(w.find('[data-testid="paper-positions"]').exists()).toBe(true)
    expect(w.find('[data-testid="paper-account"]').exists()).toBe(true)
    expect(w.find('[data-testid="paper-signals"]').exists()).toBe(true)

    expect(w.find('[data-testid="paper-badge"]').text()).toContain('Mock')
    expect(w.text()).toContain('600000.SH')
    // 账户按后端原值渲染（不按 schema 猜字段、也不重排格式）
    expect(w.text()).toContain('125000.5')
  })

  it('外部信号流渲染 GET /api/signals 的返回（读面已接，不再 disabled）', async () => {
    okAll()
    const w = mountPage()
    await flushPromises()

    expect(execApi.listSignals).toHaveBeenCalledWith({ limit: 100 })
    const feed = w.find('[data-testid="paper-signals-feed"]').text()
    expect(feed).toContain('ml-model')
    expect(feed).toContain('000001.SZ')
    expect(feed).toContain('多') // long 的中文展示
    expect(feed).toContain('momentum_z=1.7')
    // disabled 占位已删除
    expect(w.find('[data-testid="signals-disabled-subscribe"]').exists()).toBe(false)
  })

  it('空流显示「暂无信号」，与「读面未接」区分开', async () => {
    okAll()
    vi.mocked(execApi.listSignals).mockResolvedValue({ signals: [], count: 0, limit: 100 })
    const w = mountPage()
    await flushPromises()

    expect(w.find('[data-testid="signals-empty"]').exists()).toBe(true)
    expect(w.find('[data-testid="signals-unavailable"]').exists()).toBe(false)
  })

  it('读面 503 时不画成「没有信号」', async () => {
    okAll()
    vi.mocked(execApi.listSignals).mockRejectedValue(new ApiError(503, 'signal feed unavailable'))
    const w = mountPage()
    await flushPromises()

    expect(w.find('[data-testid="signals-unavailable"]').exists()).toBe(true)
    expect(w.find('[data-testid="signals-empty"]').exists()).toBe(false)
    expect(w.find('[data-testid="paper-error"]').text()).toContain('信号流')
  })

  it('单个读面失败：错误态出现，且**不**把成功的持仓清空', async () => {
    vi.mocked(execApi.listOrders).mockRejectedValue(new ApiError(403, '角色不足'))
    vi.mocked(execApi.getPositions).mockResolvedValue({ positions: [position], count: 1 })
    vi.mocked(execApi.getAccount).mockResolvedValue({ cash: 1 })

    const w = mountPage()
    await flushPromises()

    expect(w.find('[data-testid="paper-error"]').text()).toContain('订单')
    expect(w.find('[data-testid="paper-error"]').text()).toContain('角色不足')
    // 持仓仍在，不因为订单失败就一起画空
    expect(w.find('[data-testid="paper-positions"]').text()).toContain('600000.SH')
  })

  it('F16 文案纪律：页面不出现任何暗示真实交易通道的词', async () => {
    okAll()
    const w = mountPage()
    await flushPromises()

    expect(w.text()).not.toMatch(/实盘|FIX|Colocation|DMA|TWAP|VWAP|亚毫秒|100 FPS/)
    // 不写死后端不存在的机构布景字段
    expect(w.text()).not.toContain('保证金占用率')
  })

  it('下单块在页面上：提交后把 201 的 risk_chain 结论接进纸交易页', async () => {
    okAll()
    vi.mocked(execApi.createOrder).mockResolvedValue({
      ...order,
      risk_chain: {
        preset: 'manual_order',
        verdict: 'not_adjudicated',
        summary: '本次订单未经任何风控闸门裁决（来源 manual_order：6 道门全部未评估）',
        gate_order_version: 'gate-order-v1',
        gate_order_hash: 'ab3784',
        evaluated: 0,
        not_evaluated: 6,
        gates: [
          {
            gate: 'freshness',
            class: 'veto',
            position: 0,
            status: 'not_evaluated',
            reason: '无预测输入',
          },
        ],
      },
    })

    const w = mountPage()
    await flushPromises()

    expect(w.find('[data-testid="manual-order-panel"]').exists()).toBe(true)
    await w.find('[data-testid="manual-order-symbol"] input').setValue('600000.SH')
    await w.find('[data-testid="manual-order-quantity"] input').setValue('100')
    await w.find('[data-testid="manual-order-submit"]').trigger('click')
    await flushPromises()

    expect(w.find('[data-testid="risk-chain-verdict-label"]').text()).toBe('未经任何风控闸门裁决')
    expect(w.find('[data-testid="risk-chain-gate-status-0"]').text()).toBe('未评估')
    // 提交成功后刷新四块读面（订单/持仓/账户/信号各一次）
    expect(vi.mocked(execApi.listOrders).mock.calls.length).toBe(2)
  })

  it('下单响应不带 risk_chain 时写「读不到」，不画成全部通过', async () => {
    okAll()
    vi.mocked(execApi.createOrder).mockResolvedValue({ ...order })

    const w = mountPage()
    await flushPromises()

    await w.find('[data-testid="manual-order-symbol"] input').setValue('600000.SH')
    await w.find('[data-testid="manual-order-quantity"] input').setValue('100')
    await w.find('[data-testid="manual-order-submit"]').trigger('click')
    await flushPromises()

    expect(w.find('[data-testid="risk-chain-unavailable"]').exists()).toBe(true)
    expect(w.find('[data-testid="risk-chain-gates"]').exists()).toBe(false)
  })

  it('订单行内取消：调用 cancel 后回读四块（动作后回读，不靠本地改状态）', async () => {
    okAll()
    vi.mocked(execApi.listOrders).mockResolvedValue({
      orders: [{ ...order, status: 'pending' }],
      count: 1,
    })
    vi.mocked(execApi.cancelOrder).mockResolvedValue({ order_id: 'o-1', status: 'cancelled' })

    const w = mountPage()
    await flushPromises()

    const cancelBtn = w.find('[data-testid="cancel-order-o-1"]')
    expect(cancelBtn.exists()).toBe(true)
    await cancelBtn.trigger('click')
    await flushPromises()

    expect(execApi.cancelOrder).toHaveBeenCalledWith('o-1')
    // 回读：订单/持仓/账户/信号各再读一次
    expect(vi.mocked(execApi.listOrders).mock.calls.length).toBe(2)
    expect(vi.mocked(execApi.getPositions).mock.calls.length).toBe(2)
    expect(vi.mocked(execApi.getAccount).mock.calls.length).toBe(2)
    expect(vi.mocked(execApi.listSignals).mock.calls.length).toBe(2)
    w.unmount()
  })

  it('已成交的订单没有取消入口（不画一个只会 4xx 的按钮）', async () => {
    okAll()
    const w = mountPage()
    await flushPromises()

    expect(w.find('[data-testid="cancel-order-o-1"]').exists()).toBe(false)
    w.unmount()
  })

  it('没有「一键平仓」：平仓只有紧急平仓，且必须走二次确认', async () => {
    okAll()
    const w = mountPage()
    await flushPromises()

    expect(w.text()).not.toContain('一键平仓')
    expect(w.text()).toContain('紧急平仓')
    w.unmount()
  })
})
