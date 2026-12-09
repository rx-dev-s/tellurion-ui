import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import NotWired from './NotWired.vue'
import { NOT_WIRED } from '@/constants/notWired'

/**
 * 「能力未接线」空态的机械腿（UI-REDESIGN-GAP-SURFACES）。
 *
 * 破坏验证的锚点：
 *  - 把它渲染成错误态（出现「重试」按钮 / `data-state="error"`）⇒ 第一条用例红；
 *  - 往矩阵文案里写时间承诺（「即将」「敬请期待」）⇒ grep 用例红。
 */

const COPY = {
  title: '批量结果暂不支持 CSV 导出',
  fact: '批量接口只提供 JSON 结果；CSV 导出端点当前直接回 501（未实现）。',
  prerequisite: '需要 core 侧实现 CSV 序列化并登记该端点。',
}

describe('NotWired · 诚实空态', () => {
  it('有事实句与前置条件，且没有提交按钮、没有「重试」', () => {
    const w = mount(NotWired, { props: COPY })
    expect(w.text()).toContain(COPY.fact)
    expect(w.text()).toContain(COPY.prerequisite)
    expect(w.findAll('button')).toHaveLength(0)
    expect(w.text()).not.toContain('重试')
    expect(w.attributes('data-state')).toBe('not-wired')
  })

  it('没给替代路径时不留任何可点的假入口', () => {
    const w = mount(NotWired, { props: COPY, global: { stubs: { RouterLink: true } } })
    expect(w.findAll('a')).toHaveLength(0)
  })

  it('替代路径指向真实路由', () => {
    const w = mount(NotWired, {
      props: { ...COPY, alternative: { label: '看 JSON 结果', to: '/walkforward' } },
      global: {
        stubs: {
          RouterLink: {
            props: ['to'],
            template: '<a :href="to"><slot /></a>',
          },
        },
      },
    })
    const link = w.find('[data-testid="not-wired-alternative"]')
    expect(link.exists()).toBe(true)
    expect(link.attributes('href')).toBe('/walkforward')
  })
})

describe('NotWired · 文案矩阵同源且不承诺时间', () => {
  /** 矩阵里所有会被渲染的字符串（注释不在其列 —— 注释里可以写「不许出现即将」） */
  function renderedStrings(): string[] {
    return Object.values(NOT_WIRED).flatMap((entry) => [
      entry.title,
      entry.fact,
      entry.prerequisite,
      'alternative' in entry ? (entry.alternative?.label ?? '') : '',
    ])
  }

  it('矩阵里每一条都写全了事实与前置', () => {
    const entries = Object.values(NOT_WIRED)
    expect(entries.length).toBeGreaterThan(0)
    for (const entry of entries) {
      expect(entry.title.length).toBeGreaterThan(0)
      expect(entry.fact.length).toBeGreaterThan(0)
      expect(entry.prerequisite.length).toBeGreaterThan(0)
      // 禁止假按钮：替代路径必须是站内绝对路径
      const alternative = 'alternative' in entry ? entry.alternative : undefined
      if (alternative) expect(alternative.to.startsWith('/')).toBe(true)
    }
  })

  it('不出现时间承诺类措辞（即将 / 马上 / 敬请期待 / 后续版本）', () => {
    const banned = /即将|马上|敬请期待|后续版本|稍后上线/
    const hits = renderedStrings().filter((text) => banned.test(text))
    expect(hits, `承诺性措辞：${hits.length} 处`).toHaveLength(0)
  })
})
