/**
 * 探索页深链的唯一判据（UI-REDESIGN-RESEARCH-EXPLORE）。
 *
 * 优先级：`?run=` > `localStorage.ql.lastRunId`。
 *
 * 为什么 query 优先：深链是**别人发给你的一条具体记录**，它必须压过你昨天自己
 * 看的那一条 —— 反过来的话，分享出去的链接在接收方会打开他自己上次的 run，
 * 而地址栏还写着别人那个 id，屏幕和 URL 说的不是同一件事。
 *
 * 为什么保留 localStorage 回退：没有深链时打开探索页，多数人是回来看**刚才那一轮**；
 * 每次都空着让人重新填 id，等于让用户记一个 UUID。
 */
export const LAST_RUN_KEY = 'ql.lastRunId'

function clean(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

export function resolveRunId(query: unknown, stored: string | null): string {
  const fromQuery = clean(query)
  if (fromQuery) return fromQuery
  return clean(stored)
}
