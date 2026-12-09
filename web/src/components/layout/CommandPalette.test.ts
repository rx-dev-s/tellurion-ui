// CommandPalette.test.ts —— UI-REDESIGN-A11Y-KEYBOARD：
// ⌘K 打开、Esc 关闭、关闭后焦点回到打开它的元素；
// 命令面板只装「页面跳转」，四干预不进面板（它们改变 AI 行为，不是导航）。

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import CommandPalette from './CommandPalette.vue'

const push = vi.fn()
vi.mock('vue-router', () => ({ useRouter: () => ({ push }) }))

function mounted(show = false) {
  return mount(CommandPalette, { props: { show }, attachTo: document.body })
}

beforeEach(() => {
  document.body.innerHTML = ''
  push.mockReset()
})

describe('CommandPalette — 键盘可达性', () => {
  it('⌘K / Ctrl+K 切换面板', async () => {
    const w = mounted(false)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }))
    await nextTick()
    expect(w.emitted('update:show')).toEqual([[true]])

    // 父组件接受后（show 变 true），再按一次是关闭
    await w.setProps({ show: true })
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true }))
    await nextTick()
    expect(w.emitted('update:show')?.[1]).toEqual([false])
  })

  it('Esc 关闭面板', async () => {
    const w = mounted(true)
    await nextTick()
    const panel = document.querySelector('[data-testid="command-palette"]')
    expect(panel).not.toBeNull()
    panel!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await nextTick()
    expect(w.emitted('update:show')).toEqual([[false]])
  })

  it('关闭后焦点回到打开它的元素（不掉回 body）', async () => {
    const outside = document.createElement('button')
    outside.textContent = '出发'
    document.body.appendChild(outside)
    outside.focus()
    expect(document.activeElement).toBe(outside)

    const w = mounted(false)
    await w.setProps({ show: true })
    await nextTick()
    await nextTick()
    // 焦点进入面板（具体落在输入框还是其容器由 naive-ui 决定，不锁死标签名）
    expect(document.activeElement).not.toBe(outside)

    await w.setProps({ show: false })
    await nextTick()
    await nextTick()
    expect(document.activeElement).toBe(outside)
  })

  it('命令面板没有四干预项（叫停 / 指方向 / 追问 / 标记）', async () => {
    mounted(true)
    await nextTick()
    const text = document.body.textContent ?? ''
    for (const word of ['叫停', '指方向', '追问', '标记']) {
      expect(text).not.toContain(word)
    }
  })
})
