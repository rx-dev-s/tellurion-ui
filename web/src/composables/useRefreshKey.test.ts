// useRefreshKey.test.ts —— UI-REDESIGN-A11Y-KEYBOARD：
// R 只触发传进来的重拉函数；输入中与带修饰键时不抢键。

import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { useRefreshKey } from './useRefreshKey'

function mounted(refresh: () => void) {
  const Comp = defineComponent({
    setup() {
      useRefreshKey(refresh)
      return () => h('button', { class: 'outside' }, '出发')
    },
  })
  return mount(Comp, { attachTo: document.body })
}

function press(key: string, init: KeyboardEventInit = {}, target: EventTarget = window) {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...init }))
}

describe('useRefreshKey', () => {
  it('R 触发重拉', () => {
    const refresh = vi.fn()
    const w = mounted(refresh)
    press('r')
    expect(refresh).toHaveBeenCalledTimes(1)
    w.unmount()
  })

  it('⌘R / Ctrl+R 不拦截（留给浏览器刷新）', () => {
    const refresh = vi.fn()
    const w = mounted(refresh)
    press('r', { metaKey: true })
    press('r', { ctrlKey: true })
    expect(refresh).not.toHaveBeenCalled()
    w.unmount()
  })

  it('输入框里打 r 不触发（不抢用户的字）', async () => {
    const refresh = vi.fn()
    const w = mounted(refresh)
    const input = document.createElement('input')
    document.body.appendChild(input)
    input.focus()
    press('r', {}, input)
    expect(refresh).not.toHaveBeenCalled()
    w.unmount()
  })
})
