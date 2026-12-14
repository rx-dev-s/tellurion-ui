// utils/paramLock.test.ts —— V-40.P2 的两条判据：
//
// 1. 锁定值**只来自用户显式保存的口径档案**：没存过 / 存坏了都读成 null
//    （界面显示「未锁定」），绝不代填默认值。
// 2. 三种 wire code 各自可读；drift 必须点名键与两个值（core 只把它们写进
//    message，没有结构化字段）。
//
// 破坏腿：把 loadLockProfile 的坏数据校验去掉（坏 JSON 也返回档案）⇒ 红；
// 把 DRIFT_PATTERN 删掉（drift 只剩原话）⇒ 红。

import { describe, it, expect, beforeEach } from 'vitest'
import { ApiError } from '@/api/client'
import {
  FILL_TIMING_LABELS,
  LOCK_STORAGE_KEY,
  clearLockProfile,
  formatRate,
  isValidLock,
  loadLockProfile,
  lockSummary,
  missingLockKeys,
  missingLockView,
  parseLockErrorMessage,
  readLockError,
  saveLockProfile,
} from './paramLock'

const params = { fill_timing: 'next_open' as const, slippage_rate: 0.001, commission_rate: 0.0003 }

beforeEach(() => {
  localStorage.clear()
})

describe('口径档案', () => {
  it('没保存过 ⇒ null（不代填默认值）', () => {
    expect(loadLockProfile()).toBeNull()
  })

  it('保存后能读回，并带保存时间（= 锁的是哪一版口径）', () => {
    const saved = saveLockProfile(params)
    expect(saved.savedAt).toBeTruthy()
    const loaded = loadLockProfile()
    expect(loaded?.params).toEqual(params)
    expect(loaded?.savedAt).toBe(saved.savedAt)
  })

  it('存坏了（坏 JSON / 野成交口径 / 缺键）⇒ null，不把垃圾当锁定', () => {
    localStorage.setItem(LOCK_STORAGE_KEY, '{not json')
    expect(loadLockProfile()).toBeNull()

    localStorage.setItem(
      LOCK_STORAGE_KEY,
      JSON.stringify({ params: { ...params, fill_timing: 'close' }, savedAt: '2026-12-01T00:00:00Z' }),
    )
    expect(loadLockProfile()).toBeNull()

    localStorage.setItem(
      LOCK_STORAGE_KEY,
      JSON.stringify({ params: { fill_timing: 'next_open' }, savedAt: '2026-12-01T00:00:00Z' }),
    )
    expect(loadLockProfile()).toBeNull()
  })

  it('清除后回到未锁定', () => {
    saveLockProfile(params)
    clearLockProfile()
    expect(loadLockProfile()).toBeNull()
  })

  it('isValidLock：0 费率合法，负数/非数不合法', () => {
    expect(isValidLock({ fill_timing: 'same_close', slippage_rate: 0, commission_rate: 0 })).toBe(true)
    expect(isValidLock({ fill_timing: 'same_close', slippage_rate: -0.1, commission_rate: 0 })).toBe(false)
    expect(isValidLock(null)).toBe(false)
  })
})

describe('缺键点名', () => {
  it('三键全缺时按固定顺序列出', () => {
    expect(missingLockKeys(null)).toEqual(['fill_timing', 'slippage_rate', 'commission_rate'])
  })

  it('半套锁定时只列缺的那几个（0 不算缺）', () => {
    expect(missingLockKeys({ fill_timing: 'next_open', slippage_rate: 0, commission_rate: 0 })).toEqual([])
    expect(missingLockKeys({ slippage_rate: 0.001 })).toEqual(['fill_timing', 'commission_rate'])
  })

  it('本地拦截文案点名缺的键，并说明未发请求', () => {
    const view = missingLockView({ fill_timing: 'next_open' })
    expect(view.title).toContain('未设置参数锁定')
    expect(view.detail).toContain('slippage_rate / commission_rate')
    expect(view.detail).toContain('未发请求')
  })
})

describe('三种拒绝码', () => {
  it('params_unlocked 有独立标题', () => {
    const view = parseLockErrorMessage('params_unlocked', 'locked_params is required')
    expect(view?.code).toBe('params_unlocked')
    expect(view?.title).toContain('params_unlocked')
  })

  it('locked_params_invalid 有独立标题', () => {
    const view = parseLockErrorMessage('locked_params_invalid', 'locked_params is incomplete: missing [commission_rate]')
    expect(view?.code).toBe('locked_params_invalid')
    expect(view?.title).toContain('locked_params_invalid')
  })

  it('locked_params_drift 点名键与两个值', () => {
    const message =
      "backtest refused: locked_params.slippage_rate = 0.0001 does not match this run's actual parameter 0.001 — a locked parameter cannot be overridden"
    const view = parseLockErrorMessage('locked_params_drift', message)
    expect(view?.code).toBe('locked_params_drift')
    expect(view?.key).toBe('slippage_rate')
    expect(view?.locked).toBe('0.0001')
    expect(view?.actual).toBe('0.001')
    // 原话不丢：结构化摘要是附加，不是替代
    expect(view?.detail).toContain('does not match')
    // 修法指向「参数锁定」而非主表单（F5：改主表单滑点率不会改变锁定值）
    expect(view?.hint).toContain('参数锁定')
    expect(view?.hint).toContain('0.001')
  })

  it('非锁定类错误不冒充锁定结论', () => {
    expect(parseLockErrorMessage('bad_request', 'x')).toBeNull()
    expect(readLockError(new Error('boom'))).toBeNull()
  })

  it('readLockError 从 ApiError.body.code 读，而不是从文案猜', () => {
    const err = new ApiError(400, 'locked_params is required', {
      code: 'params_unlocked',
      error: 'locked_params is required',
    })
    expect(readLockError(err)?.code).toBe('params_unlocked')

    const plain = new ApiError(400, 'locked_params is required', { error: 'locked_params is required' })
    expect(readLockError(plain)).toBeNull()
  })
})

describe('展示口径', () => {
  it('formatRate 不把小费率吞成 0', () => {
    expect(formatRate(0.001)).toBe('0.001')
    expect(formatRate(0)).toBe('0')
    expect(formatRate(1e-8)).toBe('1e-8')
  })

  it('lockSummary 用同一份成交口径人话', () => {
    expect(lockSummary(params)).toBe(`${FILL_TIMING_LABELS.next_open} · 滑点 0.001 · 佣金 0.0003`)
  })
})
