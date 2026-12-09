// UI-B05-FACTOR-HISTORY-READONLY —— `/factors` 只读历史页。
//
// 产品口径（2026-11-30，B-05 裁决）：保留「已退役」入口，但**只读** ——
// 能查已有的因子分析历史（列表 / 分位收益 / IC），不提供新建或启用；
// 退役状态机不变，页面上不许出现 `POST /api/factor-analytics/compute`。
//
// 判据：
//   1. 无历史 ⇒ 显式「未登记」，不编造任何数值；
//   2. 有历史 ⇒ 渲染列表，并自动拉第一个因子的分位收益与 IC；
//   3. 读取失败 ⇒ 显式错误 + 重试，不静默空白；
//   4. 只读：没有「计算 / 新建 / 启用」入口。

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'

const holder = vi.hoisted(() => ({
  list: vi.fn(),
  returns: vi.fn(),
  ic: vi.fn(),
}))

vi.mock('@/api/factorAnalytics', () => ({
  listFactorAnalytics: (...args: unknown[]) => holder.list(...args),
  getFactorReturns: (...args: unknown[]) => holder.returns(...args),
  getFactorIC: (...args: unknown[]) => holder.ic(...args),
}))

import FactorCitationPage from './FactorCitation.vue'

function mockSeries() {
  holder.returns.mockResolvedValue({
    factor_name: 'momentum',
    start_date: '2024-01-01',
    end_date: '2024-01-31',
    points: [
      {
        id: 1,
        factor_name: 'momentum',
        trade_date: '2024-01-02T00:00:00Z',
        quintile: 5,
        avg_return: 0.0123,
        cumulative_return: 0.0456,
        top_minus_bot: 0.0078,
      },
    ],
  })
  holder.ic.mockResolvedValue({
    factor_name: 'momentum',
    start_date: '2024-01-01',
    end_date: '2024-01-31',
    points: [
      {
        id: 1,
        factor_name: 'momentum',
        trade_date: '2024-01-02T00:00:00Z',
        ic: 0.0876,
        p_value: 0.021,
        top_ic: 0.15,
      },
    ],
  })
}

describe('FactorCitation 页面 —— 只读历史', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('没有历史时显式「未登记」，不展示任何因子数值', async () => {
    holder.list.mockResolvedValue({ factors: [], supported: ['momentum', 'value', 'quality'] })
    const w = mount(FactorCitationPage)
    await flushPromises()

    expect(w.text()).toContain('未登记')
    expect(w.find('[data-testid="factor-returns-table"]').exists()).toBe(false)
    expect(w.find('[data-testid="factor-ic-table"]').exists()).toBe(false)
  })

  it('有历史时渲染列表并自动加载第一个因子的分位收益与 IC', async () => {
    holder.list.mockResolvedValue({
      factors: [
        {
          factor_name: 'momentum',
          observations: 120,
          start_date: '2024-01-01',
          end_date: '2024-06-30',
          mean_ic: 0.0412,
          latest_ic: 0.0301,
        },
      ],
      supported: ['momentum', 'value', 'quality'],
    })
    mockSeries()

    const w = mount(FactorCitationPage)
    await flushPromises()

    expect(holder.returns).toHaveBeenCalledWith('momentum')
    expect(holder.ic).toHaveBeenCalledWith('momentum')

    // 列表摘要
    expect(w.text()).toContain('momentum')
    expect(w.text()).toContain('120')

    // 分位收益表（日期 + 分位 + 收益）
    const returnsTable = w.get('[data-testid="factor-returns-table"]')
    expect(returnsTable.text()).toContain('2024-01-02')
    expect(returnsTable.text()).toContain('Q5')
    expect(returnsTable.text()).toContain('1.23%')

    // IC 表
    const icTable = w.get('[data-testid="factor-ic-table"]')
    expect(icTable.text()).toContain('0.0876')
  })

  it('读取失败时显式报错并可重试，不静默留白', async () => {
    holder.list.mockRejectedValueOnce(new Error('boom'))
    holder.list.mockResolvedValueOnce({ factors: [], supported: [] })

    const w = mount(FactorCitationPage)
    await flushPromises()

    expect(w.text()).toContain('读取失败')
    const retry = w.findAll('button').find((b) => b.text().includes('重试'))
    expect(retry).toBeTruthy()

    await retry!.trigger('click')
    await flushPromises()
    expect(w.text()).toContain('未登记')
  })

  it('只读：没有「计算 / 新建 / 启用」入口，也不调用 compute', async () => {
    holder.list.mockResolvedValue({ factors: [], supported: [] })
    const w = mount(FactorCitationPage)
    await flushPromises()

    const labels = w.findAll('button').map((b) => b.text())
    for (const word of ['计算', '新建', '启用']) {
      expect(labels.some((l) => l.includes(word))).toBe(false)
    }
    expect(w.text()).toContain('只读')
  })

  it('切换因子失败 ⇒ 清空上一个因子的数据并显式报错（不把旧曲线留在屏上）', async () => {
    holder.list.mockResolvedValue({
      factors: [
        { factor_name: 'momentum', observations: 120, start_date: '2024-01-01', end_date: '2024-06-30', mean_ic: 0.04, latest_ic: 0.03 },
        { factor_name: 'value', observations: 80, start_date: '2024-01-01', end_date: '2024-06-30', mean_ic: 0.02, latest_ic: 0.01 },
      ],
      supported: ['momentum', 'value'],
    })
    mockSeries()

    const w = mount(FactorCitationPage)
    await flushPromises()
    expect(w.find('[data-testid="factor-returns-table"]').exists()).toBe(true)
    expect(w.find('[data-testid="factor-ic-table"]').exists()).toBe(true)

    // 切到 value 时读取失败：两份表必须一起消失，只留可读的错误
    holder.returns.mockRejectedValue(new Error('series down'))
    const select = w.findComponent({ name: 'Select' })
    select.vm.$emit('update:value', 'value')
    await flushPromises()

    expect(w.find('[data-testid="factor-series-error"]').exists()).toBe(true)
    expect(w.find('[data-testid="factor-series-error"]').text()).toContain('series down')
    expect(w.find('[data-testid="factor-returns-table"]').exists()).toBe(false)
    expect(w.find('[data-testid="factor-ic-table"]').exists()).toBe(false)
  })

  it('页面文字不出现写面与未实现能力词（compute / VERIFIED / Polars / Parquet / Barra）', async () => {
    holder.list.mockResolvedValue({ factors: [], supported: [] })
    const w = mount(FactorCitationPage)
    await flushPromises()

    const text = w.text()
    for (const word of ['factor-analytics/compute', 'VERIFIED', 'Polars', 'Parquet', 'Barra']) {
      expect(text).not.toContain(word)
    }
  })
})
