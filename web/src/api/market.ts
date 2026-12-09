import api from './client'
import type { MarketData, ScreenResult, StockCount, HealthStatus } from '@/types/api'

export function getMarketIndex(symbol?: string, date?: string): Promise<MarketData> {
  const params = new URLSearchParams()
  if (symbol) params.set('symbol', symbol)
  if (date) params.set('date', date)
  const qs = params.toString()
  return api.get<MarketData>(`/api/market/index${qs ? '?' + qs : ''}`)
}

export function getStockCount(): Promise<StockCount> {
  return api.get<StockCount>('/api/stocks/count')
}

/**
 * 存活探针。走 12 仓统一规范名 `/healthz`（core X-PROBE-CANONICAL-HEALTHZ）。
 *
 * `/api/health` 是**兼容期别名**：core 对它回 `Deprecation: true` 与
 * `Warning: 299 - "/health is deprecated; use /healthz"`，删别名是 core 的工单，
 * 但新代码没有理由继续打一个自己声明要退役的路径。
 *
 * 它不在 `/api` 前缀下，所以 dev（`web/vite.config.ts`）与生产
 * （`deploy/nginx-spa.conf`）各补了一条同名反代 —— 否则请求会落到 SPA 的
 * history 回退上，拿回一页 HTML 而不是 JSON。
 */
export function getHealth(): Promise<HealthStatus> {
  return api.get<HealthStatus>('/healthz')
}

export function screenStocks(params: Record<string, number>): Promise<ScreenResult> {
  return api.post<ScreenResult>('/api/screen', params)
}
