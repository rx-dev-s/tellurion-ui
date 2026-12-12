import api from './client'

// P1-3 观察页的数据源。后端见 cmd/analysis/handlers_explore.go。
//
// 一次「探索」= 一轮研究：AI 连续试若干组参数，每试一次落一行实验日志。
// 这里的三个接口对应「启动 / 看进度 / 叫停」—— 叫停是一等公民，因为
// 一轮被叫停的探索和跑满的探索，其结论可信度完全不同。

// P2-9 验证器链的裁决。后端见 pkg/ai/validation/aggregate.go。
//
// 关键语义（别在前端改掉）：它不是通过/不通过，而是**概率估计 + 质疑清单**。
// 决策权在人手里 —— 所以这里要把「没评估的维度」也显示出来，
// 「没查」不等于「没问题」。
export interface Challenge {
  dimension: string
  severity: 'blocking' | 'warning' | 'note'
  message: string
}

/** 因果维（六维里唯一需要模型的一维）：机制 + 可证伪预测的验证结果 */
export interface CausalResult {
  mechanism?: string
  /** 可证伪的预测条数；只有这些才算数，讲得出但验不了的不算 */
  testable: number
  passed: number
  failed: number
  probability: number
}

export interface Verdict {
  /** 各维概率；缺的那一维不在 map 里（= 未评估，不是 0 分） */
  dimensions: Record<string, number>
  unassessed?: string[]
  /** 综合概率 = 已评估维度的最小值：结论受限于最弱的那一环 */
  probability: number
  weakest?: string
  geometric_mean: number
  blocking: number
  challenges: Challenge[]
  /** 只对最终候选做（一次模型调用不便宜），其余尝试为 undefined */
  causal?: CausalResult | null
  /**
   * 试验分账（UI-V2-P1A-ENV-FAILURE-COLUMN）。
   *
   * 语义来自 agent 的聚合输入（`validation.Proposal` 的 `num_trials` /
   * `failed_trials`）：`num_trials` 含失败，`failed_trials` 是其中**没跑出可评价
   * 结果**的次数（环境 / 执行失败），不是"策略表现差"。
   *
   * 2026-11-30 实测：AttemptView 的 verdict 载荷**尚未**带出这两个字段，所以这里
   * 是可选——缺席即未知，界面写「未登记」，绝不补 0（补 0 会把"不知道"说成"零失败"）。
   */
  num_trials?: number
  failed_trials?: number
}

export const DIMENSION_LABELS: Record<string, string> = {
  statistical: '统计',
  economic: '经济',
  robustness: '稳健',
  bias: '偏差',
  redundancy: '冗余',
  causal: '因果',
}

/**
 * 六维的**固定展示顺序**（A-05 断言 1）。
 *
 * 为什么不靠 DIMENSION_LABELS 的键序：那是对象属性顺序，虽然现代引擎稳定，但"六维恒为
 * 六行"是契约级要求，不该挂在一个语言特性的巧合上。
 */
export const DIMENSION_ORDER: string[] = [
  'statistical',
  'economic',
  'robustness',
  'bias',
  'redundancy',
  'causal',
]

export function dimensionLabel(d: string): string {
  return DIMENSION_LABELS[d] ?? d
}

/**
 * 综合概率 = **已评估**维度的最小值；一维都没评估时返回 null（不是 0）。
 *
 * 为什么放在 api 层而不是组件里：结果流上的 "P 0.42" 与裁决面板里的"综合概率"是
 * **同一个数**，两处各写一遍算法就会有一天不一致 —— 而用户看到的是同一个 attempt。
 *
 * `unassessed` 有否决权：被列为未评估的维度即使混进了数值也不参与。契约上二者不该
 * 冲突，真冲突时只能往"没查"那侧失败安全 —— 把未评估维度算进可信度等于替 AI 编造。
 */
export function assessedProbability(v: Verdict | null | undefined): number | null {
  if (!v) return null
  const skipped = new Set(v.unassessed ?? [])
  const assessed = Object.entries(v.dimensions)
    .filter(([k, p]) => !skipped.has(k) && typeof p === 'number')
    .map(([, p]) => p)
  return assessed.length ? Math.min(...assessed) : null
}

/** 最弱一环的维度键；与 assessedProbability 同一套口径，同样不采信后端 weakest 字段 */
export function weakestDimension(v: Verdict | null | undefined): string | null {
  if (!v) return null
  const skipped = new Set(v.unassessed ?? [])
  const entries = Object.entries(v.dimensions).filter(([k, p]) => !skipped.has(k) && typeof p === 'number')
  if (!entries.length) return null
  return entries.reduce((a, b) => (a[1] <= b[1] ? a : b))[0]
}

export interface AttemptView {
  seq: number
  hypothesis: string
  params: Record<string, unknown>
  experiment_id: number
  sharpe: number
  ok: boolean
  error?: string
  /** 失败的尝试没有裁决 —— 没有回测结果就没有可被证伪的东西 */
  verdict?: Verdict | null
}

export interface ExploreStatus {
  run_id: string
  running: boolean
  stopped?: string
  attempts: AttemptView[]
  best_seq?: number | null
}

/**
 * 回放顺序 = **按 seq 升序**，不是后端数组的插入顺序（B-01 断言 3）。
 *
 * 为什么不能直接信后端数组：契约只保证 attempts 是"尝试的集合"，没有保证顺序；
 * 一旦服务端改成按完成时间追加（并发尝试下完成顺序 ≠ 发起顺序），回放会把
 * "第 3 次" 排在 "第 1 次" 前面，读起来像实验步骤错乱。排序放在这里而不是
 * `Explore.vue` 里，是为了让结果流、当前最优、裁决面板**读同一份列表**。
 */
export function orderAttemptsBySeq<T extends { seq: number }>(attempts: T[]): T[] {
  return [...attempts].sort((a, b) => a.seq - b.seq)
}

export interface StartExploreRequest {
  description: string
  max_tries?: number
  lookback_min?: number
  lookback_max?: number
}

export interface StartExploreResponse {
  run_id: string
  max_tries: number
}

export function startExplore(req: StartExploreRequest): Promise<StartExploreResponse> {
  return api.post<StartExploreResponse>('/api/explore/runs', req)
}

export function getExploreStatus(runID: string): Promise<ExploreStatus> {
  return api.get<ExploreStatus>(`/api/explore/runs/${encodeURIComponent(runID)}`)
}

export function stopExplore(runID: string): Promise<{ run_id: string; stopping: boolean }> {
  return api.post<{ run_id: string; stopping: boolean }>(
    `/api/explore/runs/${encodeURIComponent(runID)}/stop`,
    {},
  )
}

/**
 * F8：run 台账（F6 落库的 `ai.explore_runs`）。
 *
 * 与 `getExploreStatus` 的区别：status 读的是**进程内**实时状态，进程重启后就没有了；
 * 台账是持久化的"跑过哪几轮、最后停在哪"，`status` 可能是 `interrupted`（启动期收尸）。
 * 列表不含 `result`（终局结论体积大），需要结论请按 run_id 取 status。
 */
export interface ExploreRun {
  run_id: string
  description: string
  status: 'running' | 'completed' | 'cancelled' | 'failed' | 'interrupted' | string
  max_tries: number
  attempts: number
  admitted: boolean
  error_message?: string
  started_at: string
  finished_at?: string | null
  updated_at: string
}

export function listExploreRuns(limit = 50): Promise<{ runs: ExploreRun[] }> {
  return api.get<{ runs: ExploreRun[] }>(`/api/explore/runs?limit=${limit}`)
}

// ── G2/G3/G4：人的三只手（agent 已实现，经 core `/api/explore/*` 反代到达 UI） ──

/** G2 指方向：只作用于**后续**尝试；run 已结束 → 409（不接受永远不会生效的承诺） */
export interface SteerRequest {
  direction: string
  attempt_seq?: number
}

export interface SteerDirection {
  text: string
  attempt_seq?: number | null
  at: string
}

export interface SteerResponse {
  run_id: string
  accepted: boolean
  count: number
  directions: SteerDirection[]
  applied_to: string
}

export function steerRun(runID: string, req: SteerRequest): Promise<SteerResponse> {
  return api.post<SteerResponse>(`/api/explore/runs/${encodeURIComponent(runID)}/steer`, req)
}

/** G3 追问：答案只从该次尝试自身的证据拼装，不额外调模型 */
export interface AttemptEvidence {
  hypothesis?: string
  params?: Record<string, unknown>
  experiment_id?: number
  num_trials?: number
  ok?: boolean
  error?: string
  sharpe?: number
  verdict_probability?: number
  blocking?: number
  challenges?: string[]
}

export interface AttemptAnswer {
  run_id: string
  seq: number
  question: string
  answer: string
  /** 当前恒为 `evidence`：这是"照实回答"，不是"再生成一段解释" */
  source: string
  evidence?: AttemptEvidence
}

export function askAttempt(runID: string, seq: number, question: string): Promise<AttemptAnswer> {
  return api.post<AttemptAnswer>(
    `/api/explore/runs/${encodeURIComponent(runID)}/attempts/${seq}/ask`,
    { question },
  )
}

/** G4 标记：流水标注（不是裁决，不参与校准，同一坐标可重复标记） */
export type MarkKind = 'derive' | 'promote'

export interface MarkRequest {
  kind: MarkKind
  note?: string
  actor?: string
}

export interface ExploreMark {
  id: number
  run_id: string
  attempt_seq: number
  kind: MarkKind
  note: string
  actor: string
  experiment_id: number
  created_at: string
}

export function markAttempt(runID: string, seq: number, req: MarkRequest): Promise<ExploreMark> {
  return api.post<ExploreMark>(
    `/api/explore/runs/${encodeURIComponent(runID)}/attempts/${seq}/mark`,
    req,
  )
}
