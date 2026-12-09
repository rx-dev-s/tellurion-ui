// PromoteGate 的判据（UI-REDESIGN-STRATEGY 断言 1）：
// 放行面在 core 没有路由（只登记了策略读面），所以这里必须是「能力未接线」——
// 保留坐标、写明前置，但**不能有可点击的提交按钮**，也不能渲染成失败 toast。
//
// 破坏验证：把 NotWired 换回一个 onClick 调 promote 的按钮 ⇒ 本文件红。

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import PromoteGate from './PromoteGate.vue'

const TARGET = { strategyId: 'st_9f3c2a1b', versionHash: '4d2e8c1f' }

describe('PromoteGate — 放行未接线', () => {
  let fetchMock: ReturnType<typeof vi.fn>

  beforeEach(() => {
    fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('保留坐标但不画可点按钮，也不偷偷发请求', () => {
    const w = mount(PromoteGate, { props: { target: TARGET } })

    const gate = w.get('[data-testid="promote-gate"]')
    expect(gate.text()).toContain(TARGET.strategyId)
    expect(gate.text()).toContain(TARGET.versionHash)

    // 没有「放行 / 确认 / 取消」任何按钮：一个注定 404 的入口不是入口
    expect(w.findAll('button')).toHaveLength(0)
    expect(w.find('[data-testid="promote-btn"]').exists()).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('写清事实与前置：strategy 服务 + core 无路由 + 必须本人身份', () => {
    const w = mount(PromoteGate, { props: { target: TARGET } })
    const text = w.get('[data-testid="promote-not-wired"]').text()

    expect(text).toContain('放行（promote）未接线')
    expect(text).toContain('strategy 服务')
    expect(text).toContain('没有 promote 路由')
    expect(text).toContain('本人身份')
    // 不是失败态：不出现「失败 / 错误 / 重试」
    expect(text).not.toMatch(/失败|错误|重试/)
  })
})
