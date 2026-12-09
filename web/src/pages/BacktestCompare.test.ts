// BacktestCompare.test.ts —— UI-REDESIGN-BACKTEST-COMPARE-WF：
// 1. `invalid` 运行显式列出原因，且**不进入差异表**、不参与差值计算；
// 2. 差异逐行带符号（相对第一列基准；百分比类用 pp）；
// 3. 无权益数据时明说「跳过图表」，不画空图冒充。

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises, enableAutoUnmount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { NMessageProvider } from 'naive-ui'
import type { CompareEntry, CompareReport } from '@/api/backtest'
import { clearCompareIds } from '@/constants/backtest'

const holder = vi.hoisted(() => ({
  compare: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRoute: () => ({ query: {} }),
  useRouter: () => ({ replace: vi.fn().mockResolvedValue(undefined) }),
}))

vi.mock('@/constants/backtest', () => ({
  loadCompareIds: () => ['bt-1', 'bt-2'],
  clearCompareIds: vi.fn(),
}))

vi.mock('@/api/backtest', () => ({
  compareBacktests: (...args: unknown[]) => holder.compare(...args),
}))

// Chart.js 在 jsdom 里没有 2D 上下文；这里只关心页面是否该画图，不关心画成什么样
vi.mock('chart.js', () => ({
  Chart: class {
    static register() {}
    destroy() {}
  },
  registerables: [],
}))

import BacktestCompare from './BacktestCompare.vue'

// 页面用 useRefreshKey 往 window 挂 keydown 监听；不卸载就会让后续用例按一次 R
// 触发前几个用例残留的实例（实测一次 R 打了 2 次请求）。
enableAutoUnmount(afterEach)

function makeEntry(overrides: Partial<CompareEntry> = {}): CompareEntry {
  return {
    id: 'bt-1',
    strategy: 'ma_cross',
    start_date: '2024-01-01',
    end_date: '2024-06-30',
    total_return: 0.1,
    annual_return: 0.12,
    sharpe_ratio: 1.0,
    sortino_ratio: 1.2,
    max_drawdown: -0.08,
    calmar_ratio: 0.9,
    win_rate: 0.5,
    total_trades: 10,
    win_trades: 5,
    lose_trades: 5,
    avg_holding_days: 6,
    initial_capital: 1_000_000,
    universe: '600000.SH',
    has_equity_data: false,
    ...overrides,
  }
}

function makeReport(overrides: Partial<CompareReport> = {}): CompareReport {
  return {
    generated_at: '2026-12-10T00:00:00Z',
    requested: 3,
    resolved: 2,
    entries: [
      makeEntry({ id: 'bt-1', strategy: 'ma_cross', total_return: 0.1, sharpe_ratio: 1.0 }),
      makeEntry({ id: 'bt-2', strategy: 'momentum', total_return: 0.25, sharpe_ratio: 0.5 }),
    ],
    invalid: [{ id: 'bt-3', strategy: 'broken', invalid_reasons: ['empty_universe'] }],
    missing: [],
    best: { total_return_id: 'bt-2', sharpe_ratio_id: 'bt-1' },
    ...overrides,
  }
}

async function render() {
  const wrapper = mount(
    defineComponent({
      render: () => h(NMessageProvider, null, { default: () => h(BacktestCompare) }),
    }),
  )
  await flushPromises()
  return wrapper
}

describe('BacktestCompare.vue — invalid 排除与差异', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('invalid 显式列原因，且不进差异表、不参与差值', async () => {
    holder.compare.mockResolvedValue(makeReport())
    const wrapper = await render()

    const excluded = wrapper.find('[data-testid="compare-invalid"]')
    expect(excluded.exists()).toBe(true)
    expect(excluded.text()).toContain('不参与任何差值计算')
    // 原因走全站唯一口径（runStatus）：empty_universe → 中文事实句，不是原始码
    expect(excluded.text()).toContain('股票池为空')
    expect(excluded.text()).toContain('bt-3')

    // 表头只有两个有效条目；invalid 的差值格根本不存在
    expect(wrapper.findAll('th').filter((th) => th.text().includes('bt-3'))).toHaveLength(0)
    expect(wrapper.find('[data-testid="delta-total_return-bt-3"]').exists()).toBe(false)
  })

  it('差值带符号：相对第一列基准，百分比用 pp，负差带负号', async () => {
    holder.compare.mockResolvedValue(makeReport())
    const wrapper = await render()

    // 基准列写明「基准」，不与自己相减成 +0.00pp
    expect(wrapper.find('[data-testid="delta-total_return-bt-1"]').text()).toBe('基准')

    // 25% - 10% = +15 个百分点
    expect(wrapper.find('[data-testid="delta-total_return-bt-2"]').text()).toBe('+15.00pp')
    // Sharpe 0.5 - 1.0 = -0.50（负差必须带负号，不能被绝对值糊掉）
    expect(wrapper.find('[data-testid="delta-sharpe_ratio-bt-2"]').text()).toBe('-0.50')
  })

  // UI-REDESIGN-A11Y-KEYBOARD：`R` 只重拉 GET 报告，不动选集（不重写 localStorage）
  it('按 R 重拉一次对比报告，不改选集也不写存储', async () => {
    holder.compare.mockResolvedValue(makeReport())
    await render()
    const before = holder.compare.mock.calls.length

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'r' }))
    await flushPromises()

    expect(holder.compare.mock.calls.length).toBe(before + 1)
    expect(clearCompareIds).not.toHaveBeenCalled()
  })

  it('无权益数据时明说「跳过图表」，不画空图', async () => {
    holder.compare.mockResolvedValue(
      makeReport({
        entries: [
          makeEntry({ id: 'bt-1', has_equity_data: false }),
          makeEntry({ id: 'bt-2', has_equity_data: false }),
        ],
      }),
    )
    const wrapper = await render()

    expect(wrapper.text()).toContain('跳过图表')
    expect(wrapper.find('.chart-wrap').exists()).toBe(false)
  })
})
