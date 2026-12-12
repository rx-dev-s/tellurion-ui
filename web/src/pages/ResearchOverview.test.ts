import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import ResearchOverview from './ResearchOverview.vue'
import * as exploreApi from '@/api/explore'
import * as pipelineApi from '@/api/pipeline'
import * as reviewApi from '@/api/review'
import * as researchApi from '@/api/research'
import { ApiError } from '@/api/client'
import { useParamLock } from '@/composables/useParamLock'
import type { ExploreRun } from '@/api/explore'
import type { Calibration, CalibrationEntry } from '@/api/pipeline'

vi.mock('@/api/explore', () => ({ listExploreRuns: vi.fn() }))
vi.mock('@/api/pipeline', () => ({ getCalibration: vi.fn() }))
vi.mock('@/api/review', () => ({ getReviewPending: vi.fn() }))
vi.mock('@/api/research', () => ({ runTerminalEval: vi.fn() }))

function run(over: Partial<ExploreRun> = {}): ExploreRun {
  return {
    run_id: 'run-1',
    description: '动量 + 低波',
    status: 'completed',
    max_tries: 10,
    attempts: 4,
    admitted: false,
    started_at: '2026-12-01T01:00:00Z',
    finished_at: '2026-12-01T01:30:00Z',
    updated_at: '2026-12-01T01:30:00Z',
    ...over,
  }
}

function entry(over: Partial<CalibrationEntry> = {}): CalibrationEntry {
  return {
    proposal_id: 'prop-1',
    actor: 'me',
    intervention: '',
    adopted: true,
    claimed_confidence: 0.7,
    is_holdout: false,
    outcome_hit: null,
    result_ref: '',
    created_at: '2026-12-01T01:00:00Z',
    resolved_at: null,
    ...over,
  }
}

function calibration(over: Partial<Calibration> = {}): Calibration {
  return {
    sample_size: 0,
    hit_rate: 0,
    claimed_rate: 0,
    calibration_error: 0,
    brier_score: 0,
    pending: 1,
    holdout: { sample_size: 0, hit_rate: 0 },
    entries: [entry()],
    ...over,
  }
}

async function mountPage() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/research', component: { template: '<div />' } },
      { path: '/review', component: { template: '<div />' } },
      { path: '/explore', component: { template: '<div />' } },
    ],
  })
  await router.push('/research')
  await router.isReady()
  const wrapper = mount(ResearchOverview, {
    // 弹窗内容会 teleport 到 body；按仓内 NModal 测试口径把 teleport 就地渲染
    global: { plugins: [router], stubs: { teleport: true } },
  })
  await flushPromises()
  // NDataTable 首帧后才把行挂出来，多等一拍再断言
  await flushPromises()
  return wrapper
}

beforeEach(() => {
  vi.mocked(exploreApi.listExploreRuns).mockReset()
  vi.mocked(pipelineApi.getCalibration).mockReset()
  vi.mocked(reviewApi.getReviewPending).mockReset()
  vi.mocked(researchApi.runTerminalEval).mockReset()
})

// 参数锁定档案持久化在 localStorage：不清掉会漏到后续用例（同文件或其他文件）
afterEach(() => {
  useParamLock().clear()
})

describe('F8 研究总览 — 统一待办四个数字各自独立', () => {
  it('三源都答话：待审阅/待回填/待复核/待处理故障分别取自己的源', async () => {
    vi.mocked(reviewApi.getReviewPending).mockResolvedValue({
      pending: 2,
      sources: [{ name: 'ai_explore', status: 'available', pending: 2 }],
    })
    vi.mocked(pipelineApi.getCalibration).mockResolvedValue(calibration())
    vi.mocked(exploreApi.listExploreRuns).mockResolvedValue({
      runs: [
        run({ run_id: 'run-done', status: 'completed', admitted: false }),
        run({ run_id: 'run-admitted', status: 'completed', admitted: true }),
        run({ run_id: 'run-failed', status: 'failed', error_message: '数据源超时' }),
        run({ run_id: 'run-interrupted', status: 'interrupted', error_message: '进程重启' }),
      ],
    })

    const w = await mountPage()

    const count = (key: string) => w.find(`[data-testid="todo-${key}-count"]`).text()
    expect(count('review')).toBe('2')
    expect(count('adoption')).toBe('1')
    // 已完成未采纳 = 1（admitted=true 的不算待复核）
    expect(count('evidence')).toBe('1')
    // failed + interrupted = 2
    expect(count('failure')).toBe('2')

    const table = w.find('[data-testid="runs-table"]')
    expect(table.text()).toContain('run-done')
    expect(table.text()).toContain('run-failed')
    expect(table.text()).toContain('run-interrupted')
    expect(table.text()).toContain('已完成')
    expect(table.text()).toContain('中断')
  })

  it('审阅角标为 null（有源不可用）：显示「—」，不把未知画成 0', async () => {
    vi.mocked(reviewApi.getReviewPending).mockResolvedValue({
      pending: null,
      sources: [{ name: 'ai_explore', status: 'unavailable', pending: null, error: '404' }],
    })
    vi.mocked(pipelineApi.getCalibration).mockResolvedValue(calibration())
    vi.mocked(exploreApi.listExploreRuns).mockResolvedValue({ runs: [] })

    const w = await mountPage()

    const review = w.find('[data-testid="todo-review"]')
    expect(review.text()).toContain('—')
    expect(review.find('[data-testid="todo-review-count"]').text()).toBe('—')
    // 其他源照常显示，不被一个未知源拖成未知
    expect(w.find('[data-testid="todo-adoption-count"]').text()).toBe('1')
    expect(w.find('[data-testid="todo-evidence-count"]').text()).toBe('0')
  })

  it('每个源各自失败：只把失败的那一格标成「—」并显示原因', async () => {
    vi.mocked(reviewApi.getReviewPending).mockRejectedValue(new ApiError(503, '聚合源超时'))
    vi.mocked(pipelineApi.getCalibration).mockRejectedValue(new ApiError(503, '台账不可用'))
    vi.mocked(exploreApi.listExploreRuns).mockResolvedValue({ runs: [run({ run_id: 'run-ok' })] })

    const w = await mountPage()

    expect(w.find('[data-testid="todo-review-count"]').text()).toBe('—')
    expect(w.find('[data-testid="todo-review-error"]').text()).toContain('聚合源超时')
    expect(w.find('[data-testid="todo-adoption-count"]').text()).toBe('—')
    expect(w.find('[data-testid="todo-adoption-error"]').text()).toContain('台账不可用')
    // run 台账成功时，故障/待复核仍是数字
    expect(w.find('[data-testid="todo-failure-count"]').text()).toBe('0')
    expect(w.find('[data-testid="todo-evidence-count"]').text()).toBe('1')

    // 台账读取失败的反方向：表格不画、错误可见、两格变「—」
    vi.mocked(exploreApi.listExploreRuns).mockRejectedValue(new ApiError(500, 'agent 不可达'))
    const failed = await mountPage()
    expect(failed.find('[data-testid="runs-error"]').text()).toContain('agent 不可达')
    expect(failed.find('[data-testid="runs-table"]').exists()).toBe(false)
    expect(failed.find('[data-testid="todo-failure-count"]').text()).toBe('—')
    expect(failed.find('[data-testid="todo-evidence-count"]').text()).toBe('—')
  })

  it('待办条目带稳定 ID 并可深链到处理页，不要求用户记端口', async () => {
    vi.mocked(reviewApi.getReviewPending).mockResolvedValue({ pending: 0, sources: [] })
    vi.mocked(pipelineApi.getCalibration).mockResolvedValue(calibration())
    vi.mocked(exploreApi.listExploreRuns).mockResolvedValue({
      runs: [run({ run_id: 'run-done' }), run({ run_id: 'run-failed', status: 'failed', error_message: '数据源超时' })],
    })

    const w = await mountPage()

    const adoption = w.find('[data-testid="todo-adoption"]')
    expect(adoption.text()).toContain('prop-1')
    expect(adoption.find('a.todo-link').attributes('href')).toBe('/review')

    const failure = w.find('[data-testid="todo-failure"]')
    expect(failure.text()).toContain('run-failed')
    expect(failure.text()).toContain('数据源超时')
    expect(failure.find('a.todo-link').attributes('href')).toBe('/explore')

    const evidence = w.find('[data-testid="todo-evidence"]')
    expect(evidence.text()).toContain('run-done')
    expect(evidence.find('a.todo-link').attributes('href')).toBe('/explore')
  })
})

// ── 终局 holdout 评估入口：每 run 一次，只对 completed + admitted 开放 ──

/** 三个只读源都成功的最小上下文（本组只关心「终局评估」列）。 */
function mockSources(runs: ExploreRun[]) {
  vi.mocked(reviewApi.getReviewPending).mockResolvedValue({ pending: 0, sources: [] })
  vi.mocked(pipelineApi.getCalibration).mockResolvedValue(calibration())
  vi.mocked(exploreApi.listExploreRuns).mockResolvedValue({ runs })
}

/** 模拟「用户已在参数锁定面板显式保存过口径」。 */
function saveLock() {
  return useParamLock().save({
    fill_timing: 'next_open',
    slippage_rate: 0.001,
    commission_rate: 0.0003,
  })
}

/** 该 run 最后一列（终局评估）的文本。 */
function lastCellText(w: Awaited<ReturnType<typeof mountPage>>, runID: string): string {
  const cells = w.find(`[data-testid="run-row-${runID}"]`).findAll('td')
  return cells[cells.length - 1].text()
}

async function fillAndSubmit(w: Awaited<ReturnType<typeof mountPage>>) {
  await w.find('[data-testid="terminal-eval-strategy"] input').setValue('expression_template')
  await w.find('[data-testid="terminal-eval-pool"] input').setValue('600000.SH, 000001.SZ ,,')
  await w.find('[data-testid="terminal-eval-start"] input').setValue('2026-01-01')
  await w.find('[data-testid="terminal-eval-end"] input').setValue('2026-06-30')
  const capital = w.find('[data-testid="terminal-eval-capital"] input')
  await capital.setValue('100000')
  await capital.trigger('blur')
  await w.find('[data-testid="terminal-eval-submit"]').trigger('click')
  await flushPromises()
}

describe('终局 holdout 评估入口', () => {
  it('只有 completed + admitted 的行给出可用的「终局评估」按钮', async () => {
    mockSources([
      run({ run_id: 'run-admitted', status: 'completed', admitted: true }),
      run({ run_id: 'run-done', status: 'completed', admitted: false }),
      run({ run_id: 'run-failed', status: 'failed', admitted: false, error_message: '数据源超时' }),
    ])
    const w = await mountPage()

    const btn = w.find('[data-testid="terminal-eval-run-admitted"]')
    expect(btn.exists()).toBe(true)
    expect(btn.text()).toBe('终局评估')
    expect(btn.attributes('disabled')).toBeUndefined()

    // 未采纳 / 失败的行没有入口，只有「—」
    expect(w.find('[data-testid="terminal-eval-run-done"]').exists()).toBe(false)
    expect(w.find('[data-testid="terminal-eval-run-failed"]').exists()).toBe(false)
    expect(lastCellText(w, 'run-done')).toBe('—')
    expect(lastCellText(w, 'run-failed')).toBe('—')

    // 「—」必须说清为什么（不是空白，也不是可点的灰按钮）
    const na = w.find('[data-testid="run-row-run-done"] td .eval-na')
    expect(na.attributes('title')).toContain('终局评估只对委员会已采纳的候选开放')
  })

  it('未保存参数锁定时弹窗给出 warning 且提交按钮禁用', async () => {
    useParamLock().clear()
    mockSources([run({ run_id: 'run-admitted', admitted: true })])
    const w = await mountPage()

    await w.find('[data-testid="terminal-eval-run-admitted"]').trigger('click')
    await flushPromises()

    expect(w.find('[data-testid="terminal-eval-modal"]').exists()).toBe(true)
    expect(w.find('[data-testid="terminal-eval-run-id"]').text()).toBe('run-admitted')
    expect(w.find('[data-testid="terminal-eval-lock-warning"]').text()).toContain(
      '未设置参数锁定（locked_params）',
    )
    expect(w.find('[data-testid="terminal-eval-submit"]').attributes('disabled')).toBeDefined()
  })

  it('保存参数锁定后提交：payload 精确，并渲染结果摘要与「已评估」', async () => {
    saveLock()
    vi.mocked(researchApi.runTerminalEval).mockResolvedValue({
      run_id: 'run-admitted',
      experiment_id: 42,
      status: 'completed',
      dataset_split: 'holdout',
      metrics: { sharpe_ratio: 1.23, total_return: 0.45, total_trades: 36 },
      search_trials: { before: 12, after: 13 },
      note: '只记录不自动准入',
    })
    mockSources([run({ run_id: 'run-admitted', admitted: true })])

    const w = await mountPage()
    await w.find('[data-testid="terminal-eval-run-admitted"]').trigger('click')
    await flushPromises()
    // 锁定块只读展示，随请求提交（不在这里改值）
    expect(w.find('[data-testid="terminal-eval-lock"]').text()).toContain('next_open')

    await fillAndSubmit(w)

    expect(researchApi.runTerminalEval).toHaveBeenCalledWith({
      run_id: 'run-admitted',
      strategy: 'expression_template',
      stock_pool: ['600000.SH', '000001.SZ'],
      start_date: '2026-01-01',
      end_date: '2026-06-30',
      initial_capital: 100000,
      locked_params: { fill_timing: 'next_open', slippage_rate: 0.001, commission_rate: 0.0003 },
    })

    const result = w.find('[data-testid="terminal-eval-result-run-admitted"]')
    expect(result.text()).toContain('12→13')
    expect(result.text()).toContain('Sharpe 1.23')

    // 每 run 一次：提交过就不再让点（上游 409 语义）
    const btn = w.find('[data-testid="terminal-eval-run-admitted"]')
    expect(btn.text()).toBe('已评估')
    expect(btn.attributes('disabled')).toBeDefined()
  })

  it('502 的 body.error 在弹窗内原样显示，且该行标成已提交（失败）', async () => {
    saveLock()
    vi.mocked(researchApi.runTerminalEval).mockRejectedValue(
      new ApiError(502, '网关服务不可用', { error: 'holdout backtest failed: boom' }),
    )
    mockSources([run({ run_id: 'run-admitted', admitted: true })])

    const w = await mountPage()
    await w.find('[data-testid="terminal-eval-run-admitted"]').trigger('click')
    await flushPromises()
    await fillAndSubmit(w)

    const modal = w.find('[data-testid="terminal-eval-modal"]')
    expect(modal.exists()).toBe(true)
    expect(modal.text()).toContain('holdout backtest failed: boom')

    const btn = w.find('[data-testid="terminal-eval-run-admitted"]')
    expect(btn.text()).toBe('已提交（失败）')
    expect(btn.attributes('disabled')).toBeDefined()
    expect(w.find('[data-testid="terminal-eval-result-run-admitted"]').text()).toContain('失败')
  })
})
