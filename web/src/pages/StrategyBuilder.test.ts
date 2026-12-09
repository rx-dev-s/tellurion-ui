// StrategyBuilder.test.ts —— UI-REDESIGN-STRATEGY 断言 1（保存侧）：
// 保存写面在 strategy 服务、core 没有路由，所以编辑器里不能出现「保存策略」
// 按钮；必须显示「能力未接线」事实与前置。破坏验证：把保存按钮加回来 ⇒ 红。

import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { NMessageProvider } from 'naive-ui'

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: vi.fn().mockResolvedValue(undefined) }),
}))

import StrategyBuilder from './StrategyBuilder.vue'

function render() {
  return mount(
    defineComponent({
      render: () => h(NMessageProvider, null, { default: () => h(StrategyBuilder) }),
    }),
  )
}

describe('StrategyBuilder — 保存未接线', () => {
  it('没有可点击的保存按钮，且写明事实与前置', () => {
    const w = render()

    const saveButtons = w.findAll('button').filter((b) => /保存/.test(b.text()))
    expect(saveButtons).toHaveLength(0)

    const notWired = w.get('[data-testid="builder-save-not-wired"]')
    expect(notWired.text()).toContain('保存策略未接线')
    expect(notWired.text()).toContain('POST /api/strategies')
    expect(notWired.findAll('button')).toHaveLength(0)
  })

  it('保留真实可做的一步：回测跳转入口仍在', () => {
    const w = render()
    expect(w.text()).toContain('跳转回测')
    expect(w.text()).toContain('预览配置')
  })
})
