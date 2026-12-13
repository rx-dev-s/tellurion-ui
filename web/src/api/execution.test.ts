import { describe, expect, it, vi, beforeEach } from 'vitest'
import api from './client'
import {
  cancelOrder,
  createOrder,
  getAccount,
  getOrder,
  getPositions,
  listOrders,
  listSignals,
} from './execution'

vi.mock('./client', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), del: vi.fn() },
}))

/** A-09：执行域 6 条读/写面逐条钉住路径与方法（openapi:2020-2158）。 */
describe('execution api', () => {
  beforeEach(() => {
    vi.mocked(api.get).mockReset()
    vi.mocked(api.post).mockReset()
  })

  it('listOrders → GET /api/execution/orders', async () => {
    vi.mocked(api.get).mockResolvedValue({ orders: [], count: 0 })
    await listOrders()
    expect(api.get).toHaveBeenCalledWith('/api/execution/orders')
  })

  it('getOrder → GET /api/execution/orders/{id}', async () => {
    vi.mocked(api.get).mockResolvedValue({})
    await getOrder('ord 1')
    expect(api.get).toHaveBeenCalledWith('/api/execution/orders/ord%201')
  })

  it('createOrder → POST /api/execution/orders 原样透传请求体（含必填 decision_id）', async () => {
    vi.mocked(api.post).mockResolvedValue({})
    const req = {
      symbol: '600000.SH',
      side: 'long' as const,
      quantity: 100,
      decision_id: '0a1b2c3d4e5f60718293a4b5c6d7e8f9',
    }
    await createOrder(req)
    expect(api.post).toHaveBeenCalledWith('/api/execution/orders', req)
  })

  it('cancelOrder → POST /api/execution/orders/{id}/cancel', async () => {
    vi.mocked(api.post).mockResolvedValue({ order_id: 'o1', status: 'cancelled' })
    await cancelOrder('o1')
    expect(api.post).toHaveBeenCalledWith('/api/execution/orders/o1/cancel')
  })

  it('getPositions → GET /api/execution/positions', async () => {
    vi.mocked(api.get).mockResolvedValue({ positions: [], count: 0 })
    await getPositions()
    expect(api.get).toHaveBeenCalledWith('/api/execution/positions')
  })

  it('getAccount → GET /api/execution/account', async () => {
    vi.mocked(api.get).mockResolvedValue({})
    await getAccount()
    expect(api.get).toHaveBeenCalledWith('/api/execution/account')
  })

  it('listSignals → GET /api/signals（空参数不带 ?）', async () => {
    vi.mocked(api.get).mockResolvedValue({ signals: [], count: 0, limit: 100 })
    await listSignals()
    expect(api.get).toHaveBeenCalledWith('/api/signals')
  })

  it('listSignals 参数按契约拼 query（model_id / symbol / limit / up_to）', async () => {
    vi.mocked(api.get).mockResolvedValue({ signals: [], count: 0, limit: 50 })
    await listSignals({ model_id: 'ml-model', symbol: '600000.SH', limit: 50, up_to: '2026-11-12' })
    expect(api.get).toHaveBeenCalledWith(
      '/api/signals?model_id=ml-model&symbol=600000.SH&limit=50&up_to=2026-11-12',
    )
  })
})
