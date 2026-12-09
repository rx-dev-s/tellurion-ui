// variables.test.ts —— UI-REDESIGN-A11Y-KEYBOARD 断言 4：
// 减少动效下过渡降到近零；焦点环是承重件，不得被删。
//
// 这两条是 CSS 层的事实，组件用例看不到它们，所以直接对 token 文件做冻结断言。

import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const css = readFileSync(resolve(__dirname, 'variables.css'), 'utf8')

describe('设计 token — 可达性', () => {
  it('prefers-reduced-motion 下 --q-transition 降到 0.01ms', () => {
    expect(css).toMatch(
      /@media \(prefers-reduced-motion: reduce\)[\s\S]*?--q-transition:\s*0\.01ms/,
    )
  })

  it('焦点环 --q-focus 仍在（键盘可达性的承重件）', () => {
    expect(css).toMatch(/--q-focus:\s*#[0-9a-fA-F]{3,8}/)
  })
})
