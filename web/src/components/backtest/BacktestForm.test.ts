// BacktestForm.test.ts —— A（成本口径单源）后的契约：
//   - 滑点 / 手续费**恒只读**：引擎不消费请求里的这两个字段，能在界面上改就是
//     「可改但没用」的死旋钮，且与锁定档案不一致时必被 locked_params_drift 拒绝；
//   - 只读展示的值由页面传入（= 锁定档案 = 引擎口径），表单不自己编默认值。
//
// 破坏腿：把任一成本输入的 :disabled 去掉 ⇒ 本文件第一条用例红。

import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import BacktestForm from './BacktestForm.vue'

function render(overrides: Record<string, unknown> = {}) {
  return mount(BacktestForm, {
    props: {
      strategy: 'momentum',
      stockPool: '600000.SH',
      startDate: '2024-01-01',
      endDate: '2024-06-30',
      initialCapital: 1000000,
      commissionRate: 0.0003,
      slippageRate: 0.001,
      loading: false,
      strategies: ['momentum'],
      ...overrides,
    },
  })
}

function inputValue(wrapper: ReturnType<typeof render>, testid: string): number {
  const el = wrapper.find(`[data-testid="${testid}"] input`).element as HTMLInputElement
  return Number(el.value)
}

describe('BacktestForm.vue（A：成本口径只读）', () => {
  it('滑点 / 手续费只读，不提供可编辑旋钮', () => {
    const wrapper = render()
    expect(wrapper.find('[data-testid="form-slippage"] input').attributes('disabled')).toBeDefined()
    expect(wrapper.find('[data-testid="form-commission"] input').attributes('disabled')).toBeDefined()
  })

  it('成本输入展示页面传入的引擎口径（不是表单自己的默认值）', () => {
    const wrapper = render({ slippageRate: 0.002, commissionRate: 0.0005 })
    expect(inputValue(wrapper, 'form-slippage')).toBeCloseTo(0.002, 9)
    expect(inputValue(wrapper, 'form-commission')).toBeCloseTo(0.0005, 9)
  })

  it('只读原因写在表单上：成本口径由引擎决定，不在此调整', () => {
    const wrapper = render()
    const hint = wrapper.find('[data-testid="form-locked-hint"]')
    expect(hint.exists()).toBe(true)
    expect(hint.text()).toContain('只读')
    expect(hint.text()).toContain('引擎')
  })
})
