import { describe, it, expect, beforeEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { useBacktestStore } from '@/stores/backtest'
import type { BacktestResult, BacktestJob } from '@/types/api'

// 只替换「列 DB 作业」这一条：其他 api 函数保持原样（store 的其它测试不依赖网络）
vi.mock('@/api/backtest', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/backtest')>()
  return { ...actual, listBacktestJobs: vi.fn() }
})

import { listBacktestJobs } from '@/api/backtest'

function makeResult(overrides: Partial<BacktestResult> = {}): BacktestResult {
  return {
    id: 'test-id-1',
    status: 'completed',
    strategy: 'momentum',
    stock_pool: ['600000.SH'],
    start_date: '2024-01-01',
    end_date: '2024-06-30',
    total_return: 0.15,
    annual_return: 0.30,
    sharpe_ratio: 1.5,
    max_drawdown: -0.08,
    win_rate: 0.6,
    total_trades: 10,
    portfolio_values: [],
    trades: [
      {
        id: 'trade-1',
        symbol: '600000.SH',
        direction: 'long',
        price: 10.5,
        quantity: 1000,
        commission: 3.15,
        timestamp: '2024-01-15T00:00:00Z',
        pending_qty: 0,
        filled_qty: 1000,
      },
      {
        id: 'trade-2',
        symbol: '600000.SH',
        direction: 'close',
        price: 12.0,
        quantity: 1000,
        commission: 3.60,
        timestamp: '2024-06-28T00:00:00Z',
        pending_qty: 0,
        filled_qty: 1000,
      },
    ],
    ...overrides,
  } as BacktestResult
}

describe('useBacktestStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('initializes with empty history', () => {
    const store = useBacktestStore()
    expect(store.history).toHaveLength(0)
  })

  it('adds result to history', () => {
    const store = useBacktestStore()
    const result = makeResult()
    store.addToHistory(result)
    expect(store.history).toHaveLength(1)
    expect(store.history[0].id).toBe('test-id-1')
  })

  it('stores trades via historyWithTrades computed', () => {
    const store = useBacktestStore()
    const result = makeResult()
    store.addToHistory(result)
    const item = store.history.find(h => h.id === 'test-id-1')
    expect(item).toBeDefined()
    expect(item!.trades).toHaveLength(2)
  })

  it('extracts buy and close trades correctly', () => {
    const store = useBacktestStore()
    const result = makeResult()
    store.addToHistory(result)
    const item = store.history.find(h => h.id === 'test-id-1')
    expect(item!.trades[0].direction).toBe('long')
    expect(item!.trades[1].direction).toBe('close')
  })

  it('maps trade fields correctly', () => {
    const store = useBacktestStore()
    const result = makeResult()
    store.addToHistory(result)
    const item = store.history.find(h => h.id === 'test-id-1')
    expect(item!.trades[0].symbol).toBe('600000.SH')
    expect(item!.trades[0].price).toBe(10.5)
    expect(item!.trades[0].quantity).toBe(1000)
  })

  it('returns empty trades for non-existent id', () => {
    const store = useBacktestStore()
    store.addToHistory(makeResult())
    const item = store.history.find(h => h.id === 'nonexistent')
    expect(item).toBeUndefined()
  })

  it('clears history', () => {
    const store = useBacktestStore()
    store.addToHistory(makeResult())
    store.clearHistory()
    expect(store.history).toHaveLength(0)
  })

  it('handles result without trades', () => {
    const store = useBacktestStore()
    const result = makeResult({ trades: undefined })
    store.addToHistory(result)
    expect(store.history).toHaveLength(1)
    const item = store.history.find(h => h.id === 'test-id-1')
    expect(item!.trades).toHaveLength(0)
  })

  it('handles multiple results', () => {
    const store = useBacktestStore()
    store.addToHistory(makeResult({ id: 'r1' }))
    store.addToHistory(makeResult({ id: 'r2', strategy: 'mean_reversion' }))
    expect(store.history).toHaveLength(2)
    const r1 = store.history.find(h => h.id === 'r1')
    const r2 = store.history.find(h => h.id === 'r2')
    expect(r1!.trades).toHaveLength(2)
    expect(r2!.trades).toHaveLength(2)
  })

  it('preserves history item fields', () => {
    const store = useBacktestStore()
    store.addToHistory(makeResult())
    const item = store.history[0]
    expect(item.total_return).toBe(0.15)
    expect(item.sharpe_ratio).toBe(1.5)
    expect(item.max_drawdown).toBe(-0.08)
    expect(item.strategy).toBe('momentum')
    expect(item.stock_pool).toEqual(['600000.SH'])
  })

  it('deduplicates history items by id', () => {
    const store = useBacktestStore()
    const result = makeResult()
    store.addToHistory(result)
    store.addToHistory(result)
    expect(store.history).toHaveLength(1)
  })

  // K9（审查修复 3）：运行 status 必须随之进入历史条目 —— 否则历史列表
  // 无法区分无效运行，会把无效观测与成功观测同等陈列。
  it('propagates run status into the history item (K9)', () => {
    const store = useBacktestStore()
    store.addToHistory(makeResult({ id: 'ok', status: 'completed' }))
    store.addToHistory(makeResult({ id: 'bad', status: 'invalid' }))
    store.addToHistory(makeResult({ id: 'dead', status: 'failed' }))

    expect(store.history.find(h => h.id === 'ok')!.status).toBe('completed')
    expect(store.history.find(h => h.id === 'bad')!.status).toBe('invalid')
    expect(store.history.find(h => h.id === 'dead')!.status).toBe('failed')
  })

  // UI-REDESIGN-BACKTEST：DB 作业的 result 里没有指标键（invalid / 旧数据）时，
  // 补 0 会在历史列表里长出一枚绿色的「+0.00%」——与"查过且收益为零"无法区分。
  it('DB 作业缺收益键 ⇒ 历史里保持 null，不补 0', async () => {
    vi.mocked(listBacktestJobs).mockResolvedValue({
      total: 1,
      jobs: [
        {
          id: 'job-missing-metrics',
          status: 'completed',
          strategy_id: 'momentum',
          universe: '600000.SH',
          start_date: '2024-01-01',
          end_date: '2024-06-30',
          created_at: '2024-07-01T00:00:00Z',
          // 跑完了但无效：后端回来的 result 没有 total_return / sharpe_ratio
          result: { status: 'invalid' },
        } as unknown as BacktestJob,
      ],
    })

    const store = useBacktestStore()
    await store.loadHistoryFromDB()

    const item = store.history.find(h => h.id === 'job-missing-metrics')!
    expect(item.total_return).toBeNull()
    expect(item.sharpe_ratio).toBeNull()
    expect(item.max_drawdown).toBeNull()
  })
})
