import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import ResearchOverview from './ResearchOverview.vue'
import * as exploreApi from '@/api/explore'
import * as pipelineApi from '@/api/pipeline'
import * as reviewApi from '@/api/review'
import { ApiError } from '@/api/client'
import type { ExploreRun } from '@/api/explore'
import type { Calibration, CalibrationEntry } from '@/api/pipeline'

vi.mock('@/api/explore', () => ({ listExploreRuns: vi.fn() }))
vi.mock('@/api/pipeline', () => ({ getCalibration: vi.fn() }))
vi.mock('@/api/review', () => ({ getReviewPending: vi.fn() }))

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
  const wrapper = mount(ResearchOverview, { global: { plugins: [router] } })
  await flushPromises()
  // NDataTable 首帧后才把行挂出来，多等一拍再断言
  await flushPromises()
  return wrapper
}

beforeEach(() => {
  vi.mocked(exploreApi.listExploreRuns).mockReset()
  vi.mocked(pipelineApi.getCalibration).mockReset()
  vi.mocked(reviewApi.getReviewPending).mockReset()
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
