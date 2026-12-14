// BacktestEngine.test.ts —— K9：UI 的成功判据必须是 result.status 三值本身。
//
// 这是「废除 result.id 存在判成功」的用户可见那一半：
//   - invalid  ⇒ 显式警示 + invalid_reasons 列表（不是绿色成功标签）；
//   - failed   ⇒ 显式错误呈现（error 文本可见）；
//   - completed ⇒ 正常结果区。
//
// 破坏腿：把判据改回 `result.id` 存在 —— 无论是模板里的
// `result.id ? 'success' : ...` 还是 runSyncBacktest 的 `!res.id` throw ——
// 这里立刻红。原因：invalid / failed 的运行同样带 id（甚至可以无 id），
// 按 id 猜会把无效观测渲染成「成功」、把合法结果误判为失败。

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { mount, flushPromises } from '@vue/test-utils'
import { defineComponent } from 'vue'
import { NMessageProvider } from 'naive-ui'
import type { BacktestResult } from '@/types/api'

// vi.mock 会被提升到 import 之前，共享状态用 vi.hoisted 起。
const holder = vi.hoisted(() => ({
  routeQuery: {} as Record<string, string>,
  apiRun: vi.fn(),
  getReport: vi.fn(),
  getOHLCV: vi.fn(),
  exportHtml: vi.fn(),
  getStrategies: vi.fn(),
  getCaliber: vi.fn(),
  addToHistory: vi.fn(),
  asyncSubmit: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRoute: () => ({ query: holder.routeQuery }),
  useRouter: () => ({ push: vi.fn().mockResolvedValue(undefined) }),
}))

vi.mock('@/api/backtest', () => ({
  runBacktest: (...args: unknown[]) => holder.apiRun(...args),
  getBacktestReport: (...args: unknown[]) => holder.getReport(...args),
  getOHLCV: (...args: unknown[]) => holder.getOHLCV(...args),
  exportHtml: (...args: unknown[]) => holder.exportHtml(...args),
  getCostCaliber: (...args: unknown[]) => holder.getCaliber(...args),
}))

vi.mock('@/api/strategy', () => ({
  getStrategies: (...args: unknown[]) => holder.getStrategies(...args),
}))

vi.mock('@/stores/backtest', () => ({
  useBacktestStore: () => ({
    history: [],
    loadHistory: vi.fn(),
    loadHistoryFromDB: vi.fn(),
    addToHistory: holder.addToHistory,
    clearHistory: vi.fn(),
  }),
}))

vi.mock('@/composables/useAsyncBacktest', async () => {
  const { ref } = await import('vue')
  return {
    useAsyncBacktest: () => ({
      state: ref({ status: 'idle', progress: 0, error: null, errorCode: null, result: null }),
      submit: holder.asyncSubmit,
      cancel: vi.fn(),
    }),
  }
})

import BacktestEngine from './BacktestEngine.vue'
import { ApiError } from '@/api/client'
import { useParamLock } from '@/composables/useParamLock'

const LOCK = { fill_timing: 'next_open' as const, slippage_rate: 0.001, commission_rate: 0.0003 }

function makeResult(overrides: Partial<BacktestResult> = {}): BacktestResult {
  return {
    id: 'bt-1',
    status: 'completed',
    total_return: 0.1,
    annual_return: 0.2,
    sharpe_ratio: 1.2,
    sortino_ratio: 1.4,
    max_drawdown: -0.1,
    max_drawdown_date: '2024-04-15',
    calmar_ratio: 1.5,
    started_at: '2024-01-01T00:00:00Z',
    completed_at: '2024-01-01T00:01:00Z',
    portfolio_values: [],
    trades: [],
    ...overrides,
  }
}

// BacktestForm 用可触发 submit 的桩 —— 同步回测判据腿要真的走 runBacktest。
const BacktestFormStub = defineComponent({
  name: 'BacktestForm',
  emits: ['submit'],
  template: '<div><button data-testid="form-submit" @click="$emit(\'submit\')">go</button></div>',
})

async function render() {
  const wrapper = mount(
    defineComponent({
      components: { BacktestEngine, NMessageProvider },
      template: '<n-message-provider><BacktestEngine /></n-message-provider>',
    }),
    {
      global: {
        stubs: {
          BacktestForm: BacktestFormStub,
          MetricsCards: true,
          EquityChart: true,
          TradeTable: true,
          DetailMetrics: true,
          ProvenancePanel: true,
          BacktestHistory: true,
          BacktestProgress: true,
        },
      },
    },
  )
  await flushPromises()
  return wrapper
}

async function runSync(wrapper: ReturnType<typeof mount>) {
  const syncBtn = wrapper.findAll('button').find((b) => b.text() === '同步')
  if (!syncBtn) throw new Error('同步模式按钮没找到')
  await syncBtn.trigger('click')
  await wrapper.find('[data-testid="form-submit"]').trigger('click')
  await flushPromises()
}

describe('BacktestEngine.vue — V-40.P2 参数锁定', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    holder.routeQuery = {}
    holder.getStrategies.mockResolvedValue({ strategies: [] })
    holder.getOHLCV.mockResolvedValue({})
    holder.getCaliber.mockResolvedValue({
      slippage_rate: LOCK.slippage_rate,
      commission_rate: LOCK.commission_rate,
      fill_timing: LOCK.fill_timing,
    })
    localStorage.clear()
    useParamLock().clear()
  })

  it('没有保存档案时，页面自动对齐引擎口径并可直接运行（A：成本口径单源）', async () => {
    holder.apiRun.mockResolvedValue(makeResult())
    const wrapper = await render()

    // onMounted 把锁定自动对齐到引擎常量（滑点/佣金不可手改）
    expect(useParamLock().profile.value?.params).toEqual(LOCK)

    await runSync(wrapper)
    expect(holder.apiRun).toHaveBeenCalledTimes(1)
    const req = holder.apiRun.mock.calls[0][0] as { locked_params: typeof LOCK }
    expect(req.locked_params).toEqual(LOCK)
  })

  it('部署改过引擎口径 ⇒ 锁定对齐读到的那一份，不沿用 UI 常量', async () => {
    // 引擎口径唯一真相源是 core 的 GET /api/backtest/cost-caliber：
    // 部署把 backtest.slippage_rate 改成 0.002 后，锁定必须跟着走，
    // 否则真跑起来就是一次必然的 locked_params_drift。
    const deployed = { slippage_rate: 0.002, commission_rate: 0.0005 }
    holder.getCaliber.mockResolvedValue({ ...deployed, fill_timing: 'next_open' })
    holder.apiRun.mockResolvedValue(makeResult())

    const wrapper = await render()
    expect(useParamLock().profile.value?.params).toEqual({
      fill_timing: 'next_open',
      slippage_rate: deployed.slippage_rate,
      commission_rate: deployed.commission_rate,
    })

    await runSync(wrapper)
    const req = holder.apiRun.mock.calls[0][0] as { locked_params: typeof LOCK }
    expect(req.locked_params).toEqual({
      fill_timing: 'next_open',
      slippage_rate: deployed.slippage_rate,
      commission_rate: deployed.commission_rate,
    })
  })

  it('已保存档案的 fill_timing 保留，只对齐成本两键', async () => {
    useParamLock().save({
      fill_timing: 'same_close',
      slippage_rate: 0.0001,
      commission_rate: 0.0003,
    })
    holder.apiRun.mockResolvedValue(makeResult())
    const wrapper = await render()

    expect(useParamLock().profile.value?.params).toEqual({
      fill_timing: 'same_close',
      slippage_rate: LOCK.slippage_rate,
      commission_rate: LOCK.commission_rate,
    })
    await runSync(wrapper)
    const req = holder.apiRun.mock.calls[0][0] as { locked_params: typeof LOCK }
    expect(req.locked_params).toEqual(useParamLock().profile.value?.params)
  })

  it('有档案时请求带 locked_params，结果区标明已锁定与口径版本', async () => {
    useParamLock().save(LOCK)
    holder.apiRun.mockResolvedValue(makeResult())
    const wrapper = await render()
    await runSync(wrapper)

    expect(holder.apiRun).toHaveBeenCalledTimes(1)
    const req = holder.apiRun.mock.calls[0][0] as { locked_params: typeof LOCK }
    expect(req.locked_params).toEqual(LOCK)
    expect(wrapper.find('[data-testid="run-lock-badge"]').text()).toContain('参数已锁定')
    expect(wrapper.find('[data-testid="run-lock-detail"]').text()).toContain('口径档案')
    expect(wrapper.find('[data-testid="lock-error"]').exists()).toBe(false)
  })

  it('异步腿同样带 locked_params（缺了 core 在提交之前就 400）', async () => {
    useParamLock().save(LOCK)
    const wrapper = await render()
    // 默认就是异步模式：直接提交表单
    await wrapper.find('[data-testid="form-submit"]').trigger('click')
    await flushPromises()

    expect(holder.asyncSubmit).toHaveBeenCalledTimes(1)
    const req = holder.asyncSubmit.mock.calls[0][0] as { locked_params: typeof LOCK }
    expect(req.locked_params).toEqual(LOCK)
  })

  it('locked_params_drift：点名键与两个值，且不渲染成「回测失败」结果', async () => {
    useParamLock().save({ ...LOCK, slippage_rate: 0.0001 })
    holder.apiRun.mockRejectedValue(
      new ApiError(
        400,
        "backtest refused: locked_params.slippage_rate = 0.0001 does not match this run's actual parameter 0.001 — a locked parameter cannot be overridden",
        {
          code: 'locked_params_drift',
          error:
            "backtest refused: locked_params.slippage_rate = 0.0001 does not match this run's actual parameter 0.001 — a locked parameter cannot be overridden",
        },
      ),
    )
    const wrapper = await render()
    await runSync(wrapper)

    const alert = wrapper.find('[data-testid="lock-error"]')
    expect(alert.text()).toContain('locked_params_drift')
    const drift = wrapper.find('[data-testid="lock-error-drift"]').text()
    expect(drift).toContain('slippage_rate')
    expect(drift).toContain('0.0001')
    expect(drift).toContain('0.001')
    expect(wrapper.find('[data-testid="result-failed"]').exists()).toBe(false)
  })

  it('params_unlocked / locked_params_invalid 各有独立标题', async () => {
    useParamLock().save(LOCK)

    holder.apiRun.mockRejectedValueOnce(
      new ApiError(400, 'locked_params is required', { code: 'params_unlocked', error: 'locked_params is required' }),
    )
    let wrapper = await render()
    await runSync(wrapper)
    expect(wrapper.find('[data-testid="lock-error"]').text()).toContain('params_unlocked')

    holder.apiRun.mockRejectedValueOnce(
      new ApiError(400, 'locked_params is incomplete: missing [commission_rate]', {
        code: 'locked_params_invalid',
        error: 'locked_params is incomplete: missing [commission_rate]',
      }),
    )
    wrapper = await render()
    await runSync(wrapper)
    const alert = wrapper.find('[data-testid="lock-error"]')
    expect(alert.text()).toContain('locked_params_invalid')
    expect(alert.text()).toContain('commission_rate')
  })
})

describe('BacktestEngine.vue — status 三值判据', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    holder.routeQuery = {}
    holder.getStrategies.mockResolvedValue({ strategies: [] })
    holder.getOHLCV.mockResolvedValue({})
  })

  it('invalid：显式警示 + invalid_reasons 列表，不是成功标签', async () => {
    holder.routeQuery = { id: 'bt-inv' }
    holder.getReport.mockResolvedValue(
      makeResult({ id: 'bt-inv', status: 'invalid', invalid_reasons: ['empty_universe', 'zero_trades'] }),
    )
    const wrapper = await render()

    expect(wrapper.find('[data-testid="result-invalid"]').exists()).toBe(true)
    const items = wrapper.findAll('[data-testid="invalid-reason-item"]')
    expect(items.length).toBe(2)
    // A-07 起原因走 utils/runStatus 的全站唯一口径：这一页显示"股票池为空"，
    // 与快速回测卡片逐字相同。原先这里断的是原始 Code —— 两份措辞并存正是
    // 这次要收的东西，所以断言随行为一起改，不是为了让测试变绿。
    expect(items[0].text()).toBe('股票池为空')
    expect(items[1].text()).toBe('一次成交都没有')
    expect(wrapper.find('[data-testid="result-failed"]').exists()).toBe(false)
    // 状态标签由 status 决定：「无效运行」，不是 result.id 推出来的绿色成功。
    expect(wrapper.find('[data-testid="result-status-tag"]').text()).toContain('无效运行')
  })

  it('failed：显式呈现错误与 error 文本', async () => {
    holder.routeQuery = { id: 'bt-fail' }
    holder.getReport.mockResolvedValue(makeResult({ id: 'bt-fail', status: 'failed', error: 'provider down' }))
    const wrapper = await render()

    const alert = wrapper.find('[data-testid="result-failed"]')
    expect(alert.exists()).toBe(true)
    expect(alert.text()).toContain('provider down')
    expect(wrapper.find('[data-testid="result-invalid"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="result-status-tag"]').text()).toContain('失败')
  })

  it('completed：两个警示都不出现', async () => {
    holder.routeQuery = { id: 'bt-ok' }
    holder.getReport.mockResolvedValue(makeResult({ id: 'bt-ok', status: 'completed' }))
    const wrapper = await render()

    expect(wrapper.find('[data-testid="result-invalid"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="result-failed"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="result-status-tag"]').text()).toContain('已完成')
  })

  it('同步回测：无 id 的 invalid 结果按 status 呈现（破坏腿：判据改回 result.id ⇒ 红）', async () => {
    holder.apiRun.mockResolvedValue(
      makeResult({ id: '', status: 'invalid', invalid_reasons: ['zero_trades'] }),
    )
    const wrapper = await render()
    await runSync(wrapper)

    expect(wrapper.find('[data-testid="result-invalid"]').exists()).toBe(true)
    expect(wrapper.findAll('[data-testid="invalid-reason-item"]').length).toBe(1)
  })

  it('同步回测：failed 显式呈现，不因缺 id 被吞成 toast', async () => {
    holder.apiRun.mockResolvedValue(makeResult({ id: '', status: 'failed', error: 'provider down' }))
    const wrapper = await render()
    await runSync(wrapper)

    const alert = wrapper.find('[data-testid="result-failed"]')
    expect(alert.exists()).toBe(true)
    expect(alert.text()).toContain('provider down')
  })
})

describe('BacktestEngine.vue — 导出与能力边界', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    holder.routeQuery = {}
    holder.getStrategies.mockResolvedValue({ strategies: [] })
    holder.getOHLCV.mockResolvedValue({})
  })

  it('导出入口只有 html（后端对其他格式回 400，页面不画）', async () => {
    holder.routeQuery = { id: 'bt-export' }
    holder.getReport.mockResolvedValue(makeResult({ id: 'bt-export' }))
    const wrapper = await render()

    const exportButtons = wrapper.findAll('button').filter((b) => b.text().includes('导出'))
    expect(exportButtons).toHaveLength(1)
    expect(exportButtons[0].text()).toContain('HTML')
    expect(wrapper.text()).not.toMatch(/导出\s*(CSV|JSON)/i)
  })

  it('能力词守卫：页面不出现实盘 / 分钟线 / L2 / 逐笔（产品边界）', () => {
    const src = readFileSync(resolve(__dirname, 'BacktestEngine.vue'), 'utf8')
    expect(src).not.toMatch(/实盘|分钟线|\bL2\b|逐笔/)
  })
})
