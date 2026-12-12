import api from './client'
import type { LockedParams } from '@/types/api'

// 终局 holdout 评估的数据源。后端见 core 的纯反代 `POST /api/research/terminal-eval`
// → ai-service（实现已冻结）。三条语义前端口径，别在这里放宽：
//
//   1. **每 run 一次**：同一个 run 重复提交 → 409。所以界面在拿到结果（成功或失败）
//      之后不再允许重试 —— 「失败」也是这次提交的结论，不是可以重试的中间态。
//   2. **只对 completed + admitted 的 run 开放**：没跑完的没有可评估的候选，
//      委员会没采纳的候选也不该消耗 holdout 样本。
//   3. **502 的 body 仍是 JSON**：holdout 回测本身失败时 HTTP 是 502，但
//      `{ run_id, experiment_id, status:"failed", dataset_split, error, search_trials, note }`
//      照样可解析 —— 真正的失败原因在 `error` 里，界面要优先显示它，
//      而不是网关模板「网关服务不可用」。
//
// 请求体与上游 snake_case 一致，不改名（改名要改 agent 契约）。

export interface TerminalEvalRequest {
  run_id: string
  strategy: string
  stock_pool: string[]
  /** YYYY-MM-DD */
  start_date: string
  /** YYYY-MM-DD */
  end_date: string
  /** 必须 > 0 */
  initial_capital: number
  /** 三键必填：口径必须来自用户显式保存的「参数锁定档案」，不提供默认值 */
  locked_params: LockedParams
  strategy_params?: Record<string, unknown>
  hypothesis?: string
  protocol_ref?: string
}

/** holdout 回测出的三个数；指标缺失时整个 metrics 缺席（缺席 ≠ 0） */
export interface TerminalEvalMetrics {
  sharpe_ratio: number
  total_return: number
  total_trades: number
}

export interface TerminalEvalResponse {
  run_id: string
  experiment_id: number
  /** completed / failed；failed 时 error 必有值 */
  status: string
  dataset_split: string
  metrics?: TerminalEvalMetrics
  error?: string
  /** 试验分账：holdout 这次算不算进「试过几次」的口径前后值 */
  search_trials: { before: number; after: number }
  note: string
}

/**
 * 提交一次终局 holdout 评估。
 *
 * 超时给到 20 分钟：上游单次 holdout 回测上限 15 分钟，客户端留余量。
 * 注意 502 也会走到 reject 分支，但 `ApiError.body` 里仍是完整 JSON（见文件头第 3 条）。
 */
export function runTerminalEval(req: TerminalEvalRequest): Promise<TerminalEvalResponse> {
  return api.post<TerminalEvalResponse>('/api/research/terminal-eval', req, {
    timeout: 20 * 60 * 1000,
  })
}
