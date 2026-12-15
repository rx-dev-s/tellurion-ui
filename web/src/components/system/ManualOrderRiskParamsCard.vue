<template>
  <section class="risk-params" data-testid="manual-order-risk-params-card">
    <header class="rp-head">
      <div>
        <h3 class="rp-title">手工单风险参数</h3>
        <p class="rp-sub">
          <code>risk.turnover.daily_fraction</code> / <code>risk.liquidity.participation_cap</code>
          —— 唯一真相在 core 的 <code>quant.risk_param_changes</code>（ADR-055）；yaml/env 只是种子默认值。
        </p>
      </div>
      <button class="rp-btn" type="button" :disabled="loading" data-testid="risk-params-refresh" @click="load">
        刷新
      </button>
    </header>

    <p v-if="error" class="rp-error" data-testid="risk-params-error">{{ error }}</p>
    <p v-if="loading && !snapshot" class="rp-muted" data-testid="risk-params-loading">读取中…</p>

    <template v-if="snapshot">
      <div
        v-for="param in snapshot.params"
        :key="param.key"
        class="rp-row"
        :data-testid="`risk-param-row-${param.key}`"
      >
        <div class="rp-row-head">
          <span class="rp-name">{{ riskParamLabel(param.key) }}</span>
          <code class="rp-key">{{ param.key }}</code>
        </div>

        <dl class="rp-values">
          <div>
            <dt>当前生效</dt>
            <dd :data-testid="`risk-param-effective-${param.key}`">
              {{ displayValue(param.effective_value) }}
            </dd>
          </div>
          <div>
            <dt>来源</dt>
            <dd :data-testid="`risk-param-source-${param.key}`">
              {{ riskParamSourceLabel(param.effective_source) }}
            </dd>
          </div>
          <div>
            <dt>运行时覆盖</dt>
            <dd :data-testid="`risk-param-stored-${param.key}`">{{ displayValue(param.stored_value) }}</dd>
          </div>
          <div>
            <dt>配置种子</dt>
            <dd :data-testid="`risk-param-seed-${param.key}`">{{ displayValue(param.seed_value) }}</dd>
          </div>
          <div v-if="param.governance_value !== null">
            <dt>治理面登记</dt>
            <dd :data-testid="`risk-param-governance-${param.key}`">
              {{ displayValue(param.governance_value) }}
            </dd>
          </div>
        </dl>

        <p class="rp-hint" :data-testid="`risk-param-hint-${param.key}`">{{ param.effective_hint }}</p>
        <p
          v-if="param.key === 'risk.turnover.daily_fraction'"
          class="rp-hint"
          data-testid="risk-param-turnover-backtest-hint"
        >
          研究/回测侧成交记账仍取启动期口径，改它不会热更新回测记账（需重启）。
        </p>

        <p
          v-if="param.effective_source === 'governance'"
          class="rp-warn"
          :data-testid="`risk-param-governance-warning-${param.key}`"
        >
          治理面 <code>parameter_bounds.participation_cap</code> 已登记（{{ displayValue(param.governance_value) }}）：
          运行时值会保存，但当前不生效（治理面优先）。
        </p>
        <p
          v-if="!param.applicable"
          class="rp-warn"
          :data-testid="`risk-param-inapplicable-${param.key}`"
        >
          {{ param.applicable_reason || '该门未接线，写入会被拒绝' }}（不可编辑）
        </p>

        <div class="rp-edit">
          <label>
            <span>新值（{{ param.range.min_exclusive }} &lt; x ≤ {{ param.range.max_inclusive }}）</span>
            <input
              v-model="drafts[param.key]"
              type="number"
              step="0.01"
              :disabled="!param.applicable || saving"
              :data-testid="`risk-param-input-${param.key}`"
            />
          </label>
          <button
            class="rp-btn rp-btn--primary"
            type="button"
            :disabled="!param.applicable || saving || !draftReady(param.key) || !!validationError(param.key)"
            :data-testid="`risk-param-save-${param.key}`"
            @click="save(param)"
          >
            保存
          </button>
          <span
            v-if="validationError(param.key)"
            class="rp-error"
            :data-testid="`risk-param-validation-${param.key}`"
          >
            {{ validationError(param.key) }}
          </span>
        </div>
      </div>

      <p v-if="message" class="rp-ok" data-testid="risk-params-message">{{ message }}</p>
      <p v-if="staleMessage" class="rp-error" data-testid="risk-params-stale">{{ staleMessage }}</p>

      <div class="rp-history">
        <h4>最近变更（审计）</h4>
        <p v-if="snapshot.history.length === 0" class="rp-muted" data-testid="risk-params-history-empty">
          暂无变更记录（仍为种子默认值）。
        </p>
        <table v-else class="rp-table">
          <thead>
            <tr>
              <th>时间</th>
              <th>参数</th>
              <th>变更</th>
              <th>来源</th>
              <th>操作者</th>
              <th>理由</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="entry in snapshot.history" :key="entry.id" :data-testid="`risk-param-audit-${entry.id}`">
              <td>{{ formatTime(entry.created_at) }}</td>
              <td>
                <code>{{ entry.key }}</code>
              </td>
              <td>{{ displayValue(entry.old_value) }} → {{ displayValue(entry.new_value) }}</td>
              <td>{{ entry.source }}</td>
              <td>{{ entry.actor }}</td>
              <td>{{ entry.reason || '—' }}</td>
              <td>
                <button
                  class="rp-btn"
                  type="button"
                  :disabled="entry.old_value === null || saving"
                  :data-testid="`risk-param-rollback-${entry.id}`"
                  @click="rollback(entry)"
                >
                  回滚到此值
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </section>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import {
  getManualOrderRiskParams,
  riskParamLabel,
  riskParamSourceLabel,
  updateManualOrderRiskParams,
  validateRiskParamInput,
  type RiskParamAuditEntry,
  type RiskParamSnapshot,
  type RiskParamView,
} from '@/api/riskParams'
import { ApiError } from '@/api/client'

/**
 * 手工单风险参数配置卡片（ADR-055 / `UI-V2-W5-V42-RISK-PARAMS-ENTRY`）。
 *
 * 三条渲染纪律：
 *  1. 值缺失一律写「未登记」，**不得**渲染成 0 或默认值；
 *  2. `governance` 来源必须显式说「已保存但不生效」，并把治理值并列展示；
 *  3. `applicable=false`（门未接线）时输入禁用 —— 写面会 409，不能假装可改。
 */
const snapshot = ref<RiskParamSnapshot | null>(null)
const loading = ref(false)
const saving = ref(false)
const error = ref('')
const message = ref('')
const staleMessage = ref('')
const drafts = reactive<Record<string, string | number>>({})

async function load() {
  loading.value = true
  error.value = ''
  try {
    snapshot.value = await getManualOrderRiskParams()
    for (const param of snapshot.value.params) {
      drafts[param.key] = param.stored_value === null ? '' : String(param.stored_value)
    }
  } catch (e) {
    snapshot.value = null
    error.value = `读取风险参数失败：${errText(e)}`
  } finally {
    loading.value = false
  }
}

function validationError(key: string): string {
  const draft = drafts[key]
  if (draft === undefined || draft === '') return ''
  return validateRiskParamInput(draft)
}

// 空输入不报错（避免一进页面就满屏「不能为空」），但保存按钮必须是禁用的。
function draftReady(key: string): boolean {
  const draft = drafts[key]
  return draft !== undefined && String(draft).trim() !== ''
}

async function save(param: RiskParamView) {
  const raw = drafts[param.key] ?? ''
  const invalid = validateRiskParamInput(raw)
  if (invalid) {
    error.value = `${param.key}：${invalid}`
    return
  }
  saving.value = true
  message.value = ''
  staleMessage.value = ''
  try {
    snapshot.value = await updateManualOrderRiskParams(
      [{ key: param.key, value: Number(raw), expected_value: param.stored_value }],
      { reason: 'system-admin 手工编辑' },
    )
    syncDrafts()
    message.value = `已保存 ${param.key} = ${String(raw)}。${effectNote(param)}`
  } catch (e) {
    if (isStale(e)) {
      staleMessage.value = '该参数已被他人修改（期望值过期），已刷新当前值，请确认后重试。'
      await load()
    } else {
      error.value = `保存失败：${errText(e)}`
    }
  } finally {
    saving.value = false
  }
}

async function rollback(entry: RiskParamAuditEntry) {
  if (entry.old_value === null) return
  saving.value = true
  message.value = ''
  staleMessage.value = ''
  try {
    snapshot.value = await updateManualOrderRiskParams(
      [{ key: entry.key, value: entry.old_value }],
      { reason: `回滚审计 #${entry.id}`, source: 'rollback' },
    )
    syncDrafts()
    message.value = `已回滚 ${entry.key} 到 ${entry.old_value}（新写一行审计，历史不删）。`
  } catch (e) {
    if (isStale(e)) {
      staleMessage.value = '回滚被并发写入抢先（期望值过期），已刷新当前值。'
      await load()
    } else {
      error.value = `回滚失败：${errText(e)}`
    }
  } finally {
    saving.value = false
  }
}

function syncDrafts() {
  for (const param of snapshot.value?.params ?? []) {
    drafts[param.key] = param.stored_value === null ? '' : String(param.stored_value)
  }
}

function effectNote(param: RiskParamView): string {
  return param.key === 'risk.turnover.daily_fraction'
    ? '生效时机：当日换手账未开账则立即，已开账则自下一交易日起（当日账已冻结权益与口径）。'
    : '参与率即时生效；治理面已登记时以治理面为准。'
}

function isStale(e: unknown): boolean {
  return e instanceof ApiError && e.status === 409
}

function displayValue(value: number | null): string {
  return value === null ? '未登记' : String(value)
}

function formatTime(ts: string): string {
  const d = new Date(ts)
  return isNaN(d.getTime()) ? ts : d.toLocaleString('zh-CN', { hour12: false })
}

function errText(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

onMounted(load)
</script>

<style scoped>
.risk-params {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.rp-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
}
.rp-title {
  margin: 0;
  font-size: 15px;
}
.rp-sub {
  margin: 4px 0 0;
  color: var(--q-text3);
  font-size: 12px;
  line-height: 1.6;
}
.rp-row {
  border: 1px solid var(--q-border);
  border-radius: var(--q-radius-sm);
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.rp-row-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
}
.rp-name {
  font-weight: 600;
}
.rp-key {
  color: var(--q-text3);
  font-size: 12px;
}
.rp-values {
  display: flex;
  flex-wrap: wrap;
  gap: 18px;
  margin: 0;
}
.rp-values dt {
  color: var(--q-text3);
  font-size: 12px;
}
.rp-values dd {
  margin: 2px 0 0;
  font-variant-numeric: tabular-nums;
}
.rp-hint {
  margin: 0;
  color: var(--q-text3);
  font-size: 12px;
  line-height: 1.6;
}
.rp-warn {
  margin: 0;
  color: var(--q-warning);
  font-size: 12px;
}
.rp-error {
  margin: 0;
  color: var(--q-danger);
  font-size: 12px;
}
.rp-ok {
  margin: 0;
  color: var(--q-success);
  font-size: 12px;
}
.rp-muted {
  margin: 0;
  color: var(--q-text3);
  font-size: 12px;
}
.rp-edit {
  display: flex;
  align-items: flex-end;
  gap: 8px;
  flex-wrap: wrap;
}
.rp-edit label {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  color: var(--q-text3);
}
.rp-edit input {
  width: 140px;
  padding: 4px 6px;
  border: 1px solid var(--q-border);
  border-radius: var(--q-radius-sm);
  background: transparent;
  color: inherit;
}
.rp-btn {
  padding: 4px 10px;
  border: 1px solid var(--q-border);
  border-radius: var(--q-radius-sm);
  background: transparent;
  color: inherit;
  cursor: pointer;
  font-size: 12px;
}
.rp-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.rp-btn--primary {
  border-color: var(--q-primary-dark);
  color: var(--q-primary);
}
.rp-history {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.rp-history h4 {
  margin: 0;
  font-size: 13px;
}
.rp-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
}
.rp-table th,
.rp-table td {
  border-bottom: 1px solid var(--q-border);
  padding: 4px 6px;
  text-align: left;
  vertical-align: top;
}
</style>
