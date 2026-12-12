// walk-forward 与批量回测 —— 后端是 `cmd/analysis/handlers_walkforward.go`
// 与 `handlers_batch.go`。
//
// 端点共 **4 条**（台账原写 5 条是把两个已随 SVC-CORE-RUN-RETIRE 退役的
// walkforward 读端点算进去了）：
//
//   POST /api/walkforward                     纯计算，不落库
//   POST /api/batch                           同步跑完整批，返回报告
//   GET  /api/batch/:batch_id                 取已完成的报告
//   GET  /api/batch/:batch_id/export/:format  仅 json 已实现；csv 回 501
//
// 因此 UI **只画 json 导出**，不画 csv 按钮。

import api from './client'

export interface WalkForwardParams {
  /**
   * 线上键是 snake_case（后端 `domain.WalkForwardParams` 的 json tag）。
   *
   * 全部可省略：省略 = 由后端按默认窗口（250/60/60）跑；显式 0 / 负数非法，
   * 后端回 400。**不要**再发大驼峰 `TrainDays` —— 旧字段没有 tag 时会被
   * encoding/json 整段静默丢弃，出现「页面改了窗口、后端跑默认值」的断点。
   */
  train_days?: number
  test_days?: number
  step_days?: number
  /** 省略 = 引擎按 train_days/2 取；显式 0 / 负数非法。 */
  min_train_days?: number
}

/**
 * 训练段与测试段之间的泄漏隔离带（`pkg/backtest/walkforward/purge_embargo.go`）。
 *
 * purge 从训练段尾部切除，embargo 在训练结束到测试开始之间额外空出；单位都是
 * 交易日。**没有默认值可代填**：后端对缺字段、两项皆 0、任一为负一律 400 且不
 * 产出报告（gap=0 的报告不能作为样本外证据）。
 */
export interface PurgeEmbargoSpec {
  purge_days: number
  embargo_days: number
}

export interface WalkForwardRequest {
  strategy: string
  stock_pool: string[]
  start_date: string
  end_date: string
  initial_capital?: number
  risk_free_rate?: number
  strategy_params?: Record<string, number | string | boolean>
  walk_forward_params: WalkForwardParams
  /** 必填：后端不代填默认值，缺省即 400。 */
  purge_embargo: PurgeEmbargoSpec
}

export interface BacktestResultLite {
  start_date: string
  end_date: string
  total_return: number
  annual_return: number
  sharpe_ratio: number
  sortino_ratio: number
  max_drawdown: number
  win_rate: number
  total_trades: number
  invalid_reasons?: string[]
}

export interface WalkForwardWindow {
  window_index: number
  train_start: string
  train_end: string
  test_start: string
  test_end: string
  train_result?: BacktestResultLite
  test_result?: BacktestResultLite
  /**
   * 指标为 `null` 表示「未定义」（不是 0）。后端会把非有限值（NaN/Inf，例如
   * train_sharpe ≈ 0 时的 oos_vs_train）导出成 null，并在 undefined_metrics
   * 里写明原因；不得把 null 当 0 展示。
   */
  train_sharpe: number | null
  test_sharpe: number | null
  test_return: number | null
  test_max_drawdown: number | null
  oos_vs_train: number | null
  undefined_metrics?: UndefinedMetric[]
}

/** 后端对「指标未定义」的显式说明（`CORE-WALKFORWARD-REPORT-NONFINITE`）。 */
export interface UndefinedMetric {
  metric: string
  reason: string
}

/**
 * 泄漏控制自证块（V-27）。每份 200 报告都带，用来回答「这份结论能不能当
 * 样本外证据」：
 *
 *   - `oos_status: 'locked'` 且 `oos_valid: true` —— 服务端已签发并复判测试窗
 *     锁、隔离带 gap ≥1，结论才立得住；
 *   - `oos_status: 'unlocked'` / `oos_valid: false` —— 没有测试窗锁（批量侧恒为
 *     这一类），报告不得声称「OOS 有效」，`warnings` 会写原因。
 *
 * 拒绝态不在这两个值里：缺隔离带 / 改参 / 带客户端锁都是 400，不产出报告。
 */
export interface LeakageControl {
  purge_embargo: PurgeEmbargoAttestation
  test_window_lock: TestWindowLockAttestation
  oos_valid: boolean
  oos_status: 'locked' | 'unlocked'
  warnings?: string[]
}

/** 本次真正生效的隔离带及其来源（`request` / `batch_config`）。 */
export interface PurgeEmbargoAttestation {
  purge_days: number
  embargo_days: number
  gap_days: number
  source: string
}

/** 测试窗锁状态：锁是什么、几折、谁签发、何时。批量侧恒 `locked: false`。 */
export interface TestWindowLockAttestation {
  locked: boolean
  digest?: string
  folds?: number
  issuer?: string
  issued_at?: string
}

export interface WalkForwardReport {
  strategy_id: string
  universe: string
  windows: WalkForwardWindow[]
  /** 同上：null = 未定义，看 undefined_metrics 的原因。 */
  avg_test_sharpe: number | null
  avg_test_return: number | null
  avg_test_max_drawdown: number | null
  avg_degradation: number | null
  pass_rate: number | null
  overall_pass: boolean
  std_test_sharpe: number | null
  std_degradation: number | null
  overfit_score: number | null
  prob_no_overfit: number | null
  stability_score: number | null
  undefined_metrics?: UndefinedMetric[]
  /** 泄漏控制自证块：缺省时前端不得把报告当样本外证据。 */
  leakage_control?: LeakageControl
}

/** POST /api/walkforward（同步计算；失败由调用方展示错误态）。 */
export async function runWalkForward(req: WalkForwardRequest): Promise<WalkForwardReport> {
  return api.post<WalkForwardReport>('/api/walkforward', req)
}

// ── 批量回测 ────────────────────────────────────────────────────────

export interface BatchTask {
  id: string
  strategy: string
  stock_pool: string[]
  start_date: string
  end_date: string
  capital: number
  risk_free_rate?: number
  params?: Record<string, unknown>
  tags?: string[]
  metadata?: Record<string, string>
}

export interface BatchConfigRequest {
  concurrency?: number
  run_walk_forward?: boolean
  wf_train_days?: number
  wf_test_days?: number
  wf_step_days?: number
  /**
   * walk-forward 隔离带（V-27.P2）。`run_walk_forward=true` 时两者合计必须
   * ≥1，缺配置整批 400 —— 不为用户代填默认值。
   */
  wf_purge_days?: number
  wf_embargo_days?: number
}

export interface BatchRunRequest {
  tasks: BatchTask[]
  config?: BatchConfigRequest
}

export interface BatchScore {
  grade: string
  overfit_score: number
  stability_score: number
  composite_score: number
  rank: number
}

export interface BatchResult {
  task_id: string
  strategy: string
  status: string
  error?: string
  duration_ms: number
  result?: BacktestResultLite
  walk_forward?: WalkForwardReport
  /** 批量侧不签发测试窗锁 ⇒ 恒为 oos_valid=false / oos_status=unlocked。 */
  leakage_control?: LeakageControl
  score?: BatchScore
}

export interface BatchSummary {
  total_tasks: number
  success_count: number
  fail_count: number
  avg_sharpe: number
  avg_annual_return: number
  avg_max_drawdown: number
  avg_win_rate: number
  avg_overfit_score: number
  avg_stability_score: number
  grade_distribution: Record<string, number>
  best_task_id: string
  worst_task_id: string
}

export interface BatchReport {
  batch_id: string
  created_at: string
  completed_at: string
  status: string
  total_tasks: number
  completed: number
  failed: number
  duration_ms: number
  results: BatchResult[]
  summary: BatchSummary | null
}

/** POST /api/batch（同步；并发封顶 16、任务封顶 100）。 */
export async function runBatch(req: BatchRunRequest): Promise<BatchReport> {
  return api.post<BatchReport>('/api/batch', req)
}

/** GET /api/batch/:batch_id */
export async function getBatchReport(batchId: string): Promise<BatchReport> {
  return api.get<BatchReport>(`/api/batch/${encodeURIComponent(batchId)}`)
}

/**
 * 导出地址。只提供 json —— csv 分支后端明确回 501
 * （handlers_batch.go:124-129），画出来就是假控件。
 */
export function batchExportUrl(batchId: string): string {
  return `/api/batch/${encodeURIComponent(batchId)}/export/json`
}
