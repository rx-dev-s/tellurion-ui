// 手工单两个风险参数的可编辑配置面 —— 后端是 core `cmd/analysis/handlers_manual_order_risk_params.go`
// （ADR-055，`tellurion:docs/design/adr-055-manual-order-risk-params.md`）。
//
// 契约唯一真相是 core 的 `openapi.yaml`（`ManualOrderRiskParamsSnapshot`），本仓
// 不复制 spec（ADR-0001）。这里只声明消费所需的最小类型。
//
// 语义边界（渲染层不得美化）：
//   - 值缺失一律 `null` = **未登记**，不是 0、不是默认值；
//   - `effective_source=governance` 时 `stored_value` 只是「已保存但当前不生效」；
//   - `applicable=false` 时写面会 409（门未接线），页面必须禁用编辑。

import api from './client'

export type RiskParamKey =
  | 'risk.turnover.daily_fraction'
  | 'risk.liquidity.participation_cap'

export type RiskParamSource =
  | 'governance'
  | 'runtime_override'
  | 'config_seed'
  | 'not_registered'

export interface RiskParamRange {
  min_exclusive: number
  max_inclusive: number
}

export interface RiskParamView {
  key: RiskParamKey
  effective_value: number | null
  effective_source: RiskParamSource
  stored_value: number | null
  governance_value: number | null
  seed_value: number | null
  applicable: boolean
  applicable_reason?: string
  range: RiskParamRange
  effective_hint: string
}

export interface RiskParamAuditEntry {
  id: number
  key: RiskParamKey
  old_value: number | null
  new_value: number
  source: 'api' | 'rollback'
  actor: string
  reason: string
  request_id: string
  created_at: string
}

export interface RiskParamSnapshot {
  params: RiskParamView[]
  history: RiskParamAuditEntry[]
}

export interface RiskParamChange {
  key: RiskParamKey
  value: number
  /** 乐观并发：与库内最新值不一致 ⇒ 409 stale_value（不覆盖别人的写入）。 */
  expected_value?: number | null
}

/** 读面：生效值 / 来源 / 覆盖 / 治理值 / 种子 + 最近审计。 */
export async function getManualOrderRiskParams(): Promise<RiskParamSnapshot> {
  return api.get<RiskParamSnapshot>('/api/risk/manual-order-params')
}

/**
 * 写面（admin）：写入并热换出。
 *
 * `source=rollback` 用于「回滚到上一值」——后端不删历史，回滚是再写一行旧值。
 */
export async function updateManualOrderRiskParams(
  changes: RiskParamChange[],
  options: { reason?: string; source?: 'api' | 'rollback' } = {},
): Promise<RiskParamSnapshot> {
  return api.put<RiskParamSnapshot>('/api/risk/manual-order-params', {
    changes,
    reason: options.reason ?? '',
    source: options.source ?? 'api',
  })
}

/** 中文来源标签（页面与测试共用，避免两套措辞）。 */
export function riskParamSourceLabel(source: RiskParamSource): string {
  switch (source) {
    case 'governance':
      return '治理面登记'
    case 'runtime_override':
      return '运行时覆盖'
    case 'config_seed':
      return '配置种子'
    default:
      return '未登记'
  }
}

/** 参数键的展示名。 */
export function riskParamLabel(key: RiskParamKey): string {
  return key === 'risk.turnover.daily_fraction' ? '日换手比例' : '单笔参与率上限'
}

/**
 * 本地范围校验（与 core 同口径 `0 < x ≤ 1`）。
 *
 * 空串 / 非数 / 0 / 1.0001 一律返回原因字符串；通过返回空串。
 * 不在这里补默认值 —— 空就是空。
 *
 * 入参允许 number：`<input type="number">` 上的 `v-model` 会被 Vue 自动转成
 * number，若只接受 string 会在渲染期抛 `raw.trim is not a function`。
 */
export function validateRiskParamInput(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined) return '不能为空'
  const text = String(raw).trim()
  if (text === '') return '不能为空'
  const value = Number(text)
  if (!Number.isFinite(value)) return '必须是数字'
  if (value <= 0) return '必须大于 0'
  if (value > 1) return '必须小于或等于 1'
  return ''
}
