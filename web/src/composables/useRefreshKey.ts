// useRefreshKey.ts —— UI-REDESIGN-A11Y-KEYBOARD：`R` 刷新当前页读数。
//
// 三条纪律：
//  1. **只传 GET 重拉函数**。这个 composable 只负责按键，不判断调用的是什么；
//     把写操作（提交 / 取消 / 重试）挂进来就会变成「按一下 R 重发一次订单」。
//  2. 正在输入时不抢键：焦点在 input / textarea / select / contenteditable 里时直接放行。
//  3. 带修饰键不处理（⌘R / Ctrl+R 留给浏览器刷新）。

import { onMounted, onUnmounted } from 'vue'

function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  if (!el) return false
  if (el.isContentEditable) return true
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT'
}

export function useRefreshKey(refresh: () => void) {
  function onKeydown(e: KeyboardEvent) {
    if (e.key.toLowerCase() !== 'r') return
    if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
    if (isTypingTarget(e.target)) return
    e.preventDefault()
    refresh()
  }

  onMounted(() => window.addEventListener('keydown', onKeydown))
  onUnmounted(() => window.removeEventListener('keydown', onKeydown))
}
