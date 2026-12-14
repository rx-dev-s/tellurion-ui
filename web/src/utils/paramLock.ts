/**
 * V-40.P2（E-V40-1）参数锁定的**口径档案**：本地唯一可信来源。
 *
 * core 的回测入口要求每次 `POST /api/backtest` 带 `locked_params`（三键必填），
 * 并在执行/提交之前与引擎实际生效值逐项比对。本模块回答两个问题：
 *
 *   1. 这次请求的锁定值**从哪来** —— 成交口径由用户在「参数锁定」面板里显式选；
 *      成本两键（滑点 / 佣金）由引擎口径单源带出（A 方案：页面 onMounted 读
 *      `GET /api/backtest/cost-caliber` 并自动对齐），不再由用户填写 —— 引擎不消费
 *      请求里的这两个字段，可编就是死旋钮。档案仍带着保存时间，用来回答「锁的是哪一版口径」。
 *   2. 拒绝怎么读 —— 三种 wire code 各自给出可读结论（缺口 / 不合规 / 改过），
 *      drift 还要点名键与两个值（core 只把这些写进 message，没有结构化字段）。
 */

import { ApiError } from '@/api/client'
import type { FillTiming, LockedParams } from '@/types/api'

export const LOCK_STORAGE_KEY = 'quantlab:backtest:locked_params'

/** 锁定块的三键（顺序即报错顺序，与 core 的比对顺序一致）。 */
export const LOCK_KEYS = ['fill_timing', 'slippage_rate', 'commission_rate'] as const

/**
 * 引擎**未另行配置**时的生效口径（`pkg/backtest` 的单一默认：
 * `DefaultSlippageRate = fees.FixedSlippageRate = 0.001`、
 * `DefaultCommissionRate = 0.0003`）。
 *
 * 只用于读面不可用时兜底（离线 / 本地开发），以及把界面提示摆在同一个口径上 ——
 * **不是第二份真相源**：部署改过 `backtest.slippage_rate` / 佣金配置时，
 * 以 core `GET /api/backtest/cost-caliber`（读面）或 `locked_params_drift`
 * 里给出的实际值为准。
 */
export const ENGINE_DEFAULT_SLIPPAGE_RATE = 0.001
export const ENGINE_DEFAULT_COMMISSION_RATE = 0.0003

const FILL_TIMINGS: readonly FillTiming[] = ['next_open', 'same_close']

/** 成交口径的人话；未登记的取值原样回显，不猜。 */
export const FILL_TIMING_LABELS: Record<FillTiming, string> = {
  next_open: '次日开盘（next_open）',
  same_close: '当日收盘（same_close）',
}

export interface SavedLockProfile {
  params: LockedParams
  /** ISO 时间戳：这一版口径是什么时候被用户显式保存的。 */
  savedAt: string
}

function isRate(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0
}

function isFillTiming(v: unknown): v is FillTiming {
  return typeof v === 'string' && (FILL_TIMINGS as readonly string[]).includes(v)
}

/** 三键齐且取值合法（滑点/佣金 0 是合法的零成本口径，缺键不是）。 */
export function isValidLock(p: unknown): p is LockedParams {
  if (!p || typeof p !== 'object') return false
  const block = p as Partial<LockedParams>
  return isFillTiming(block.fill_timing) && isRate(block.slippage_rate) && isRate(block.commission_rate)
}

/** 读口径档案；没存过 / 存坏了 / localStorage 不可用都返回 null（UI 显示「未锁定」）。 */
export function loadLockProfile(): SavedLockProfile | null {
  try {
    const raw = localStorage.getItem(LOCK_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { params?: unknown; savedAt?: unknown }
    if (!isValidLock(parsed?.params) || typeof parsed.savedAt !== 'string') return null
    return { params: parsed.params, savedAt: parsed.savedAt }
  } catch {
    return null
  }
}

/**
 * 保存口径档案并返回带保存时间的新档案。
 *
 * 写不进 localStorage 不算失败：本次运行照样用返回值里的参数（调用方直接拿
 * 返回值），只是刷新后回到「未锁定」—— 界面会如实这样说。
 */
export function saveLockProfile(params: LockedParams): SavedLockProfile {
  const profile: SavedLockProfile = { params, savedAt: new Date().toISOString() }
  try {
    localStorage.setItem(LOCK_STORAGE_KEY, JSON.stringify(profile))
  } catch {
    /* 私有模式 / 配额满：降级为「仅本次会话有效」 */
  }
  return profile
}

export function clearLockProfile(): void {
  try {
    localStorage.removeItem(LOCK_STORAGE_KEY)
  } catch {
    /* ignore */
  }
}

/** 缺哪些键（顺序固定）。空数组 = 三键齐且合法。 */
export function missingLockKeys(p: Partial<LockedParams> | null | undefined): string[] {
  if (!p) return [...LOCK_KEYS]
  const missing: string[] = []
  if (!isFillTiming(p.fill_timing)) missing.push('fill_timing')
  if (!isRate(p.slippage_rate)) missing.push('slippage_rate')
  if (!isRate(p.commission_rate)) missing.push('commission_rate')
  return missing
}

export type LockErrorCode = 'params_unlocked' | 'locked_params_invalid' | 'locked_params_drift'

export interface LockErrorView {
  /** wire code（本地拦截也复用 `params_unlocked`，语义同为「这次没有锁定」）。 */
  code: LockErrorCode
  title: string
  detail: string
  /** drift 时才有的三件事：哪个键、锁定值、本次实际值。 */
  key?: string
  locked?: string
  actual?: string
  /** 可执行的修法（drift 时给出）：改「参数锁定」而不是改主表单。 */
  hint?: string
}

const LOCK_TITLES: Record<LockErrorCode, string> = {
  params_unlocked: '这次运行没有参数锁定（params_unlocked）',
  locked_params_invalid: '锁定内容本身不合规（locked_params_invalid）',
  locked_params_drift: '锁定值被改过，与本次实际参数不一致（locked_params_drift）',
}

/**
 * core 的 drift 文案形如
 * `backtest refused: locked_params.slippage_rate = 0.0001 does not match this run's actual parameter 0.001 — ...`
 * 键与两个值只在 message 里，所以这里按固定句式取出来单独显示；取不到就只显示原话。
 */
const DRIFT_PATTERN =
  /locked_params\.([a-z_]+) = (.*?) does not match this run's actual parameter (.*?)(?: —|$)/

function isLockErrorCode(code: string): code is LockErrorCode {
  return Object.prototype.hasOwnProperty.call(LOCK_TITLES, code)
}

/** 把 wire code + 原话转成可读结论；不是锁定类错误返回 null。 */
export function parseLockErrorMessage(code: string, message: string): LockErrorView | null {
  if (!isLockErrorCode(code)) return null
  const view: LockErrorView = { code, title: LOCK_TITLES[code], detail: message }
  if (code === 'locked_params_drift') {
    const m = DRIFT_PATTERN.exec(message)
    if (m) {
      view.key = m[1]
      view.locked = m[2]
      view.actual = m[3]
      view.hint =
        `修法：点上方「参数锁定」的「修改」，把 ${m[1]} 改成实际值 ${m[3]} 再「锁定并保存」；` +
        '或用「清除锁定」按引擎实际值重填。主表单的「滑点率/手续费率」不会改变锁定值，改它无效。'
    } else {
      view.hint = '修法：点「参数锁定」的「修改」把锁定口径改成引擎实际值后保存；或「清除锁定」重填。'
    }
  }
  return view
}

/**
 * 从抛出的错误里读锁定结论。读 `ApiError.body.code`（core 用
 * `httpserver.FailCode` ⇒ `{"error": 文案, "code": code}`），不从文案猜 code。
 */
export function readLockError(err: unknown): LockErrorView | null {
  if (!(err instanceof ApiError)) return null
  const code = typeof err.body?.code === 'string' ? err.body.code : ''
  return parseLockErrorMessage(code, err.message)
}

/**
 * 本地拦截的结论：缺锁定块时**在这边就拦下**，并点名缺什么 ——
 * 不把「本地能查出来的事」丢给后端 400 兜底。
 */
export function missingLockView(p: Partial<LockedParams> | null): LockErrorView {
  const missing = missingLockKeys(p)
  return {
    code: 'params_unlocked',
    title: '未设置参数锁定（locked_params）',
    detail:
      `缺少 ${missing.join(' / ')}。没有锁定参数的运行不得当作可复现结果，` +
      '已在本地拦下（未发请求）：请在「参数锁定」里选好成交口径并保存（成本两键由引擎口径自动带出）。',
  }
}

/** 三位小数的费率展示：0.001 → "0.001"，1e-7 保留有效位不吞成 0。 */
export function formatRate(v: number): string {
  if (!Number.isFinite(v)) return String(v)
  return Number(v.toPrecision(12)).toString()
}

/** 锁定块的一行摘要（页面徽标 / 快速回测提示共用同一口径）。 */
export function lockSummary(params: LockedParams): string {
  return `${FILL_TIMING_LABELS[params.fill_timing] ?? params.fill_timing} · 滑点 ${formatRate(params.slippage_rate)} · 佣金 ${formatRate(params.commission_rate)}`
}
