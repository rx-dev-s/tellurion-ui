// AdoptionLedger.test.ts — B-03 实验日志与采纳台账（第三 tab）。
//
// 断言的落点：屏幕上读得到的字 + 导出文件的内容，不是内部状态。
// 读面缺的字段（run / seq / 实验）必须写「未登记」，聚合数必须写明"按台账现算"。

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { ApiError } from '@/api/client'
import type { Calibration, CalibrationEntry } from '@/api/pipeline'

const holder = vi.hoisted(() => ({ get: vi.fn(), resolve: vi.fn() }))

vi.mock('@/api/pipeline', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/pipeline')>()
  return {
    ...actual,
    getCalibration: () => holder.get(),
    resolveAdoption: (id: string, req: unknown) => holder.resolve(id, req),
  }
})

import AdoptionLedger from './AdoptionLedger.vue'

function entry(over: Partial<CalibrationEntry> = {}): CalibrationEntry {
  return {
    proposal_id: 'run-1:2',
    actor: 'local',
    intervention: '理由 A',
    adopted: true,
    claimed_confidence: 0.8,
    is_holdout: false,
    outcome_hit: true,
    result_ref: 'exp:102',
    created_at: '2026-11-03T10:00:00Z',
    resolved_at: '2026-11-05T10:00:00Z',
    ...over,
  }
}

function calibration(entries: CalibrationEntry[]): Calibration {
  return {
    sample_size: 1,
    hit_rate: 1,
    claimed_rate: 0.8,
    calibration_error: 0,
    brier_score: 0.04,
    pending: 1,
    holdout: { sample_size: 1, hit_rate: 0 },
    entries,
  }
}

async function render() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/review', component: { template: '<div />' } }],
  })
  await router.push('/review?tab=ledger')
  await router.isReady()
  const w = mount(AdoptionLedger, { global: { plugins: [router] } })
  await flushPromises()
  return w
}

beforeEach(() => {
  vi.clearAllMocks()
  holder.get.mockResolvedValue(calibration([entry()]))
})

describe('AdoptionLedger — B-03 台账', () => {
  it('渲染台账：决策 / 理由 / 声称把握 / 结果三态 / holdout 分列，聚合数标注现算', async () => {
    holder.get.mockResolvedValue(
      calibration([
        entry(),
        entry({
          proposal_id: 'run-1:3',
          adopted: false,
          claimed_confidence: 0.6,
          intervention: '',
          outcome_hit: null,
          resolved_at: null,
          created_at: '2026-11-04T10:00:00Z',
          result_ref: 'exp:103',
        }),
        entry({
          proposal_id: 'legacy-entry',
          is_holdout: true,
          outcome_hit: false,
          adopted: false,
          created_at: '2026-10-01T10:00:00Z',
          result_ref: '',
        }),
      ]),
    )
    const w = await render()

    expect(w.findAll('[data-testid^="ledger-row-"]')).toHaveLength(3)
    // 缺字段如实写「未登记」：理由为空、实验为空、proposal_id 不是 run:seq
    expect(w.find('[data-testid="ledger-row-run-1:3"]').text()).toContain('未登记')
    expect(w.find('[data-testid="ledger-raw-legacy-entry"]').exists()).toBe(true)
    expect(w.find('[data-testid="ledger-run-link-legacy-entry"]').exists()).toBe(false)
    expect(w.find('[data-testid="ledger-trace-legacy-entry"]').text()).toContain('未登记')

    // 结果三态：命中 / 待复盘（待回填） / 未命中
    expect(w.find('[data-testid="ledger-outcome-run-1:2"]').text()).toBe('命中')
    expect(w.find('[data-testid="ledger-outcome-run-1:3"]').text()).toContain('待复盘 / 待回填')
    expect(w.find('[data-testid="ledger-outcome-legacy-entry"]').text()).toBe('未命中')
    expect(w.find('[data-testid="ledger-holdout"]').exists()).toBe(true)

    // holdout 不混进主样本命中率；待回填不计分母
    expect(w.find('[data-testid="ledger-resolved"]').text()).toBe('1')
    expect(w.find('[data-testid="ledger-pending"]').text()).toBe('1')
    expect(w.find('[data-testid="ledger-hit-rate"]').text()).toBe('100.0%')
    // 最近月份 2026-11：2 条里 1 条采纳
    expect(w.find('[data-testid="ledger-monthly-rate"]').text()).toBe('50.0%')
    expect(w.find('[data-testid="ledger-method"]').text()).toContain('按台账条目现算')
  })

  it('run → experiment 回溯：run:seq 链回这轮审阅，实验引用照读', async () => {
    const w = await render()

    const link = w.find('[data-testid="ledger-run-link-run-1:2"]')
    expect(link.attributes('href')).toBe('/review?run=run-1&tab=review')
    expect(w.find('[data-testid="ledger-trace-run-1:2"]').text()).toContain('seq 2')
    expect(w.find('[data-testid="ledger-trace-run-1:2"]').text()).toContain('exp:102')
  })

  it('空台账：显式空态，不画 0% 假图，导出禁用', async () => {
    holder.get.mockResolvedValue(calibration([]))
    const w = await render()

    expect(w.find('[data-testid="ledger-empty"]').text()).toContain('还没有采纳记录')
    expect(w.find('[data-testid="ledger-table"]').exists()).toBe(false)
    expect(w.find('[data-testid="ledger-hit-rate"]').text()).toBe('—')
    expect(w.find('[data-testid="ledger-monthly-rate"]').text()).toBe('—')
    expect(w.find('[data-testid="ledger-export"]').attributes('disabled')).toBeDefined()
  })

  it('读面失败：显式报错并可重试，不显示空台账冒充"没有记录"', async () => {
    holder.get.mockRejectedValueOnce(new ApiError(503, '服务暂时不可用'))
    const w = await render()

    expect(w.find('[data-testid="ledger-error"]').text()).toContain('服务暂时不可用')
    expect(w.find('[data-testid="ledger-empty"]').exists()).toBe(false)

    holder.get.mockResolvedValue(calibration([entry()]))
    await w.find('[data-testid="ledger-retry"]').trigger('click')
    await flushPromises()

    expect(w.find('[data-testid="ledger-table"]').exists()).toBe(true)
  })

  it('导出只有 HTML，且内容来自台账条目', async () => {
    const blobs: Blob[] = []
    const createObjectURL = vi.fn((b: Blob) => {
      blobs.push(b)
      return 'blob:mock'
    })
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createObjectURL })
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    const w = await render()
    await w.find('[data-testid="ledger-export"]').trigger('click')
    await flushPromises()

    expect(click).toHaveBeenCalled()
    expect(createObjectURL).toHaveBeenCalled()
    const text = await blobs[0].text()
    expect(text).toContain('采纳台账')
    expect(text).toContain('run-1:2')
    expect(text).toContain('理由 A')
    // 断言 4/5：不出现幻觉导出项与其他格式
    expect(text).not.toMatch(/xlsx|pdf|Merkle|签名/i)
    click.mockRestore()
  })

  it('措辞守卫：组件源码不出现二值认证词与幻觉项（断言 4/5）', async () => {
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const src = readFileSync(join(process.cwd(), 'src/components/review/AdoptionLedger.vue'), 'utf-8')
    expect(src).not.toMatch(/VALIDATED|VERIFIED|已验证|已认证/)
    expect(src).not.toMatch(/Merkle|冷密钥|Git Snapshot|投委会|xlsx|pdf/i)
  })
})

describe('AdoptionLedger — F7 结果回填闭环', () => {
  it('pending 行可一键回填命中，并重新拉台账', async () => {
    const pendingEntry = entry({
      proposal_id: 'run-2:1',
      outcome_hit: null,
      resolved_at: null,
    })
    const resolvedEntry = entry({
      proposal_id: 'run-2:1',
      outcome_hit: true,
      resolved_at: '2026-12-13T09:00:00Z',
    })
    holder.get
      .mockResolvedValueOnce(calibration([pendingEntry]))
      .mockResolvedValueOnce(calibration([resolvedEntry]))
    holder.resolve.mockResolvedValue({})

    const w = await render()
    await w.find('[data-testid="ledger-resolve-hit-run-2:1"]').trigger('click')
    await flushPromises()

    expect(holder.resolve).toHaveBeenCalledWith('run-2:1', { outcome_hit: true })
    expect(holder.get).toHaveBeenCalledTimes(2)
    expect(w.find('[data-testid="ledger-outcome-run-2:1"]').text()).toBe('命中')
  })

  it('回填失败原样展示后端错误，且不改本地台账', async () => {
    const pendingEntry = entry({ proposal_id: 'run-2:2', outcome_hit: null, resolved_at: null })
    holder.get.mockResolvedValue(calibration([pendingEntry]))
    holder.resolve.mockRejectedValue(new ApiError(409, 'adoption decision already resolved'))

    const w = await render()
    await w.find('[data-testid="ledger-resolve-miss-run-2:2"]').trigger('click')
    await flushPromises()

    expect(holder.get).toHaveBeenCalledTimes(1)
    expect(w.find('[data-testid="ledger-resolve-error"]').text()).toContain('already resolved')
    expect(w.find('[data-testid="ledger-outcome-run-2:2"]').text()).toContain('待复盘 / 待回填')
  })

  it('点击「待复盘 / 待回填」数字只列 outcome_hit=null 的条目', async () => {
    holder.get.mockResolvedValue(
      calibration([
        entry(),
        entry({ proposal_id: 'run-3:2', outcome_hit: null, resolved_at: null }),
      ]),
    )
    const w = await render()
    expect(w.findAll('[data-testid^="ledger-row-"]')).toHaveLength(2)
    await w.find('[data-testid="ledger-pending"]').trigger('click')
    const rows = w.findAll('[data-testid^="ledger-row-"]')
    expect(rows).toHaveLength(1)
    expect(rows[0].attributes('data-testid')).toBe('ledger-row-run-3:2')
  })
})
