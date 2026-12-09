<template>
  <section class="risk-chain" data-testid="risk-chain-panel">
    <!--
      `risk_chain` 缺席 = 读不到（core 未注入闸门链时 omitempty 整个字段消失）。
      这不是「没有闸门」，也不是「全部通过」—— 不补默认值、不补空表。
    -->
    <div v-if="!report" class="rc-missing" data-testid="risk-chain-unavailable">
      <p class="rc-missing-title">闸门链结论读不到</p>
      <p class="rc-missing-body">
        本次响应未携带 <code>risk_chain</code>；这不等于「没有风控闸门」，也不等于「全部通过」。
      </p>
    </div>

    <template v-else>
      <!--
        总体结论：独立于明细表、排在它之前。core 的口径是「空集必须显式说成空」，
        只给六行明细会读成「过了」，所以这里不允许退化成明细里的一行。
      -->
      <div
        class="rc-verdict"
        :class="`rc-verdict--${verdict?.tone ?? 'unknown'}`"
        data-testid="risk-chain-verdict"
      >
        <span class="rc-verdict-label" data-testid="risk-chain-verdict-label">
          {{ verdictLabel }}
        </span>
        <p class="rc-verdict-summary" data-testid="risk-chain-summary">{{ summaryText }}</p>
      </div>

      <dl class="rc-meta">
        <div class="rc-meta-item">
          <dt>订单来源</dt>
          <dd data-testid="risk-chain-preset">{{ textOrMissing(report.preset) }}</dd>
        </div>
        <div class="rc-meta-item">
          <dt>顺序版本</dt>
          <dd data-testid="risk-chain-gate-order-version">
            {{ textOrMissing(report.gate_order_version) }}
          </dd>
        </div>
        <div class="rc-meta-item">
          <dt>顺序哈希</dt>
          <dd class="mono" data-testid="risk-chain-gate-order-hash">
            {{ textOrMissing(report.gate_order_hash) }}
          </dd>
        </div>
        <div class="rc-meta-item">
          <dt>已评估</dt>
          <dd data-testid="risk-chain-evaluated">{{ countOrMissing(report.evaluated) }}</dd>
        </div>
        <div class="rc-meta-item">
          <dt>未评估</dt>
          <dd data-testid="risk-chain-not-evaluated">
            {{ countOrMissing(report.not_evaluated) }}
          </dd>
        </div>
      </dl>

      <p v-if="!gates" class="rc-gates-missing" data-testid="risk-chain-gates-unavailable">
        闸门明细读不到（响应未给出 <code>gates</code> 数组）。
      </p>
      <p v-else-if="gates.length === 0" class="rc-gates-empty" data-testid="risk-chain-gates-empty">
        闸门明细为空（0 道门）—— 空明细不等于通过，以总体结论为准。
      </p>
      <table v-else class="rc-gates" data-testid="risk-chain-gates">
        <thead>
          <tr>
            <th class="col-pos">#</th>
            <th>闸门</th>
            <th>类别</th>
            <th>状态</th>
            <th>原因</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="(gate, i) in gates"
            :key="`${gateNameText(gate)}-${i}`"
            :data-testid="`risk-chain-gate-${i}`"
            :data-gate-status="gateStatusKey(gate)"
          >
            <td class="col-pos">{{ positionText(gate) }}</td>
            <td>{{ gateNameText(gate) }}</td>
            <td>{{ classText(gate) }}</td>
            <td>
              <!-- not_evaluated 走公共的「未评估」档：既不是绿也不是红，不是中性灰 -->
              <NotEvaluated
                v-if="gate?.status === 'not_evaluated'"
                :data-testid="`risk-chain-gate-status-${i}`"
              />
              <span
                v-else
                class="rc-status"
                :class="`rc-status--${gateStatusKey(gate)}`"
                :data-testid="`risk-chain-gate-status-${i}`"
              >
                {{ gateStatusText(gate) }}
              </span>
            </td>
            <td class="rc-reason" :data-testid="`risk-chain-gate-reason-${i}`">
              {{ gateReasonText(gate) }}
            </td>
          </tr>
        </tbody>
      </table>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { GateAssessment, RiskChainReport } from '@/api/execution'
import NotEvaluated from '@/components/common/NotEvaluated.vue'

/**
 * 闸门链结论面板（只读展示，不做任何派生）。
 *
 * 三条底线：
 *   1. `not_evaluated` 有自己的一档（琥珀色虚线芯片）：既不是绿（通过）也不是红（拒绝），
 *      也不是中性灰 —— 灰会把「没判过」读成「没问题」；
 *   2. 总体结论来自 core 的 `verdict` / `summary`，独立成条、排在明细之前；
 *      缺失或取值未知一律写「读不到」，**不**从 `gates` 反推；
 *   3. 字段缺失写「读不到」，`0` 是读数就显示 `0`（不拿默认值填平）。
 */
const props = defineProps<{ report?: RiskChainReport | null }>()

const UNREADABLE = '读不到'

interface VerdictView {
  label: string
  tone: 'adjudicated' | 'rejected' | 'not-adjudicated' | 'unknown'
}

/** verdict 只有三种取值（ADR-046 §5）；未知值不是「通过」 */
const VERDICT_VIEW: Record<string, VerdictView> = {
  adjudicated: { label: '已裁决 · 通过', tone: 'adjudicated' },
  rejected: { label: '已裁决 · 被拒绝', tone: 'rejected' },
  not_adjudicated: { label: '未经任何风控闸门裁决', tone: 'not-adjudicated' },
}

const GATE_NAME_LABELS: Record<string, string> = {
  freshness: '新鲜度',
  breaker: '熔断',
  cooldown: '冷静期',
  turnover: '换手',
  bounds: '边界',
  liquidity: '流动性',
}

const GATE_CLASS_LABELS: Record<string, string> = {
  veto: '否决',
  clip: '裁剪',
}

interface GateStatusView {
  label: string
  key: 'pass' | 'reject' | 'not-evaluated' | 'unknown'
}

const GATE_STATUS_VIEW: Record<string, GateStatusView> = {
  pass: { label: '通过', key: 'pass' },
  reject: { label: '拒绝', key: 'reject' },
  not_evaluated: { label: '未评估', key: 'not-evaluated' },
}

const verdict = computed<VerdictView | null>(() => lookup(VERDICT_VIEW, props.report?.verdict))
const verdictLabel = computed(() => verdict.value?.label ?? UNREADABLE)
const summaryText = computed(() => textOrMissing(props.report?.summary))

/** 只在 `gates` 确实是数组时才算「有明细」；缺席与空数组是两件事 */
const gates = computed<GateAssessment[] | null>(() =>
  Array.isArray(props.report?.gates) ? (props.report?.gates as GateAssessment[]) : null,
)

function lookup<T>(table: Record<string, T>, raw: unknown): T | null {
  if (typeof raw !== 'string' || raw.trim() === '') return null
  return Object.prototype.hasOwnProperty.call(table, raw) ? table[raw] : null
}

function textOrMissing(value: unknown): string {
  return typeof value === 'string' && value.trim() !== '' ? value : UNREADABLE
}

function countOrMissing(value: unknown): string {
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : UNREADABLE
}

function gateNameText(gate: GateAssessment): string {
  // 契约里的取值是枚举，但读面可能给出别的值 —— 按 unknown 收，不硬信类型
  const raw: unknown = gate?.gate
  if (typeof raw !== 'string' || raw === '') return UNREADABLE
  const label = GATE_NAME_LABELS[raw]
  return label ? `${label}（${raw}）` : raw
}

function classText(gate: GateAssessment): string {
  const raw: unknown = gate?.class
  if (typeof raw !== 'string' || raw === '') return UNREADABLE
  return GATE_CLASS_LABELS[raw] ?? raw
}

function gateStatusKey(gate: GateAssessment): string {
  return lookup(GATE_STATUS_VIEW, gate?.status)?.key ?? 'unknown'
}

function gateStatusText(gate: GateAssessment): string {
  return lookup(GATE_STATUS_VIEW, gate?.status)?.label ?? UNREADABLE
}

function positionText(gate: GateAssessment): string {
  return countOrMissing(gate?.position)
}

/**
 * 原因：有就原样显示；`pass` 本来就可以没有原因（显示「—」）；
 * `reject` / `not_evaluated` 按契约必填，缺了就是读不到，不编一句「不适用」。
 */
function gateReasonText(gate: GateAssessment): string {
  if (typeof gate?.reason === 'string' && gate.reason.trim() !== '') return gate.reason
  return gate?.status === 'pass' ? '—' : UNREADABLE
}
</script>

<style scoped>
.risk-chain {
  margin-top: 12px;
}
.rc-missing {
  border: 1px dashed var(--q-border);
  border-radius: var(--q-radius-sm);
  padding: 10px 12px;
}
.rc-missing-title {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
  color: var(--q-text2);
}
.rc-missing-body {
  margin: 4px 0 0;
  font-size: 11px;
  color: var(--q-text3);
  line-height: 1.5;
}
.rc-verdict {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px 14px;
  border-radius: var(--q-radius-sm);
  border: 1px solid var(--q-border);
  border-left-width: 4px;
  margin-bottom: 10px;
}
.rc-verdict-label {
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0.02em;
}
.rc-verdict-summary {
  margin: 0;
  font-size: 12px;
  line-height: 1.55;
  color: var(--q-text2);
}
/* 空集：琥珀，显眼但清楚写着「没有裁决」 */
.rc-verdict--not-adjudicated {
  border-color: var(--q-warning);
  background: var(--q-warning-soft);
}
.rc-verdict--not-adjudicated .rc-verdict-label {
  color: var(--q-warning);
}
.rc-verdict--adjudicated {
  border-color: var(--q-success);
  background: var(--q-success-soft);
}
.rc-verdict--adjudicated .rc-verdict-label {
  color: var(--q-success);
}
.rc-verdict--rejected {
  border-color: var(--q-danger);
  background: var(--q-danger-soft);
}
.rc-verdict--rejected .rc-verdict-label {
  color: var(--q-danger-text);
}
/* 读不到：虚线、无判定色 */
.rc-verdict--unknown {
  border-style: dashed;
  border-color: var(--q-border);
}
.rc-verdict--unknown .rc-verdict-label {
  color: var(--q-text2);
}
.rc-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 20px;
  margin: 0 0 10px;
  font-size: 11px;
}
.rc-meta-item {
  display: flex;
  gap: 6px;
  align-items: baseline;
}
.rc-meta dt {
  color: var(--q-text3);
}
.rc-meta dd {
  margin: 0;
  color: var(--q-text);
}
.mono {
  font-family: var(--q-mono);
  word-break: break-all;
}
.rc-gates {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
}
.rc-gates th {
  text-align: left;
  font-weight: 600;
  color: var(--q-text3);
  padding: 4px 6px;
  border-bottom: 1px solid var(--q-border-light);
}
.rc-gates td {
  padding: 5px 6px;
  border-bottom: 1px solid var(--q-border-light);
  color: var(--q-text2);
  vertical-align: top;
}
.col-pos {
  width: 28px;
  color: var(--q-text3);
}
.rc-reason {
  color: var(--q-text3);
  line-height: 1.5;
}
.rc-status {
  display: inline-block;
  padding: 1px 8px;
  border-radius: var(--q-radius-xs);
  border: 1px solid transparent;
  font-size: 11px;
  font-weight: 600;
  white-space: nowrap;
}
.rc-status--pass {
  color: var(--q-success);
  border-color: var(--q-success);
  background: var(--q-success-soft);
}
.rc-status--reject {
  color: var(--q-danger-text);
  border-color: var(--q-danger);
  background: var(--q-danger-soft);
}
/* 第三态：琥珀虚线芯片 —— 不借绿、不借红、也不是中性灰 */
.rc-status--not-evaluated {
  color: var(--q-warning);
  border: 1px dashed var(--q-warning);
  background: transparent;
}
/* 取值未知：同样不借判定色 */
.rc-status--unknown {
  color: var(--q-text3);
  border: 1px dotted var(--q-border);
  background: transparent;
}
.rc-gates-missing,
.rc-gates-empty {
  margin: 0;
  font-size: 11px;
  color: var(--q-text3);
  line-height: 1.5;
}
</style>
