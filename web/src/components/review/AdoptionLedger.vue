<template>
  <section class="ledger-panel" data-testid="ledger-panel">
    <n-spin :show="loading">
      <div v-if="error" class="block" data-testid="ledger-error">
        <n-alert type="error" title="台账读取失败">{{ error }}</n-alert>
        <n-button size="small" class="retry" data-testid="ledger-retry" @click="load">重试</n-button>
      </div>

      <template v-else-if="data">
        <n-card size="small" :title="`采纳台账（${entries.length} 条）`" class="block">
          <template #header-extra>
            <n-button
              size="small"
              :disabled="entries.length === 0"
              data-testid="ledger-export"
              @click="exportHtml"
            >
              导出 HTML
            </n-button>
          </template>

          <div class="stat-row">
            <div class="stat">
              <div class="stat-label">主样本已回填</div>
              <div class="stat-value" data-testid="ledger-resolved">{{ mainResolved }}</div>
            </div>
            <div class="stat">
              <div class="stat-label">待复盘 / 待回填</div>
              <button
                type="button"
                class="stat-value as-link"
                data-testid="ledger-pending"
                :title="onlyPending ? '点击显示全部' : '点击只看待复盘 / 待回填'"
                @click="onlyPending = !onlyPending"
              >
                {{ pendingCount }}
              </button>
            </div>
            <div class="stat">
              <div class="stat-label">主样本命中率</div>
              <div class="stat-value" data-testid="ledger-hit-rate">
                {{ mainHitRate === null ? '—' : pct(mainHitRate) }}
              </div>
            </div>
            <div class="stat">
              <div class="stat-label">{{ latestMonth ? `${latestMonth} 采纳率` : '月度采纳率' }}</div>
              <div class="stat-value" data-testid="ledger-monthly-rate">
                {{ monthlyRate === null ? '—' : pct(monthlyRate) }}
              </div>
            </div>
          </div>

          <!-- 聚合口径必须写明是"按台账现算"，不能让它看起来像后端出的权威指标 -->
          <n-text depth="3" class="line" data-testid="ledger-method">
            聚合数按台账条目现算（非静默估算）；holdout 条目单独标注，不计入主样本命中率。
            「待复盘 / 待回填」= 已裁决但结果未知（outcome_hit 为 null）：先复盘，再回填命中 / 未命中。
            采纳只记账，不等于已进入策略库——入库/发版需在策略资产服务另行登记，这里没有"一键入库"按钮。
          </n-text>

          <div v-if="resolveError" class="block" data-testid="ledger-resolve-error">
            <n-alert type="error" title="结果回填失败">{{ resolveError }}</n-alert>
          </div>

          <div v-if="entries.length === 0" class="ledger-empty" data-testid="ledger-empty">
            还没有采纳记录 —— 采纳裁决写入后会出现在这里。
          </div>
          <div v-else-if="displayEntries.length === 0" class="ledger-empty" data-testid="ledger-pending-empty">
            没有待复盘 / 待回填的条目（点击上方数字恢复全部）。
          </div>

          <table v-else class="ledger-table" data-testid="ledger-table">
            <thead>
              <tr>
                <th>时间</th>
                <th>提案 / 回溯</th>
                <th>决策</th>
                <th>理由</th>
                <th>声称把握</th>
                <th>口径</th>
                <th>结果</th>
                <th>回填时间</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="e in displayEntries"
                :key="`${e.proposal_id}-${e.created_at}`"
                :data-testid="`ledger-row-${e.proposal_id}`"
              >
                <td class="mono">{{ dateOnly(e.created_at) }}</td>
                <td>
                  <router-link
                    v-if="traceOf(e).run"
                    :to="{ path: '/review', query: { run: traceOf(e).run, tab: 'review' } }"
                    class="mono"
                    :data-testid="`ledger-run-link-${e.proposal_id}`"
                  >
                    {{ e.proposal_id }}
                  </router-link>
                  <span v-else class="mono" :data-testid="`ledger-raw-${e.proposal_id}`">
                    {{ e.proposal_id }}
                  </span>
                  <div class="trace" :data-testid="`ledger-trace-${e.proposal_id}`">
                    seq {{ traceOf(e).seq ?? '未登记' }} · 实验 {{ e.result_ref || '未登记' }}
                  </div>
                </td>
                <td>
                  <n-tag :type="e.adopted ? 'success' : 'default'" size="small" :bordered="false">
                    {{ e.adopted ? '采纳' : '拒绝' }}
                  </n-tag>
                </td>
                <td class="reason">{{ e.intervention || '未登记' }}</td>
                <td class="mono">{{ pct(e.claimed_confidence) }}</td>
                <td>
                  <n-tag v-if="e.is_holdout" type="warning" size="small" :bordered="false" data-testid="ledger-holdout">
                    holdout
                  </n-tag>
                  <span v-else>主样本</span>
                </td>
                <td :data-testid="`ledger-outcome-${e.proposal_id}`">
                  <template v-if="e.outcome_hit === null">
                    <div class="pending-line">待复盘 / 待回填</div>
                    <div class="resolve-actions">
                      <n-button
                        size="tiny"
                        secondary
                        :loading="!!resolving[e.proposal_id]"
                        :data-testid="`ledger-resolve-hit-${e.proposal_id}`"
                        @click="resolve(e, true)"
                      >
                        命中
                      </n-button>
                      <n-button
                        size="tiny"
                        secondary
                        :loading="!!resolving[e.proposal_id]"
                        :data-testid="`ledger-resolve-miss-${e.proposal_id}`"
                        @click="resolve(e, false)"
                      >
                        未命中
                      </n-button>
                    </div>
                  </template>
                  <template v-else>{{ e.outcome_hit ? '命中' : '未命中' }}</template>
                </td>
                <td class="mono">{{ e.resolved_at ? dateOnly(e.resolved_at) : '—' }}</td>
              </tr>
            </tbody>
          </table>
        </n-card>
      </template>
    </n-spin>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { NAlert, NButton, NCard, NSpin, NTag, NText } from 'naive-ui'
import {
  getCalibration,
  resolveAdoption,
  type Calibration,
  type CalibrationEntry,
} from '@/api/pipeline'

/**
 * B-03 实验日志与采纳台账（审阅台第三 tab）。
 *
 * 数据只读 `GET /api/pipeline/calibration` 的 `entries`（G6 已落地的采纳记录，
 * 每条 = 一次实验的采纳裁决：proposal_id / 决策 / 理由 / 声称把握 / holdout / 结果）。
 *
 * F7 起唯一写操作是「结果回填」（pending → 命中 / 未命中）；它只对尚未回填
 * 的 proposal 生效一次，失败 409/404/503 原样展示，不静默重试。
 * 其余口径不变：
 * - 读面没有的字段（run / seq 只能从 `proposal_id` 解析，实验取 `result_ref`）
 *   解析不出来就写「未登记」；
 * - 聚合数一律标注「按台账现算」，不冒充后端权威指标；
 * - 空台账显示显式空态，不画 0% 假图。
 */
const loading = ref(false)
const data = ref<Calibration | null>(null)
const error = ref('')
const resolveError = ref('')
const onlyPending = ref(false)
const resolving = ref<Record<string, boolean>>({})

const entries = computed<CalibrationEntry[]>(() => data.value?.entries ?? [])

const pendingCount = computed(() => entries.value.filter((e) => e.outcome_hit === null).length)

/** 待复盘筛选：点击「待复盘 / 待回填」数字后只列 outcome_hit 为 null 的条目。 */
const displayEntries = computed<CalibrationEntry[]>(() =>
  onlyPending.value ? entries.value.filter((e) => e.outcome_hit === null) : entries.value,
)

/** 主样本 = 非 holdout 且已回填；holdout 单独标注，不混进命中率分母 */
const mainResolved = computed(
  () => entries.value.filter((e) => !e.is_holdout && e.outcome_hit !== null).length,
)

const mainHitRate = computed<number | null>(() => {
  const resolved = entries.value.filter((e) => !e.is_holdout && e.outcome_hit !== null)
  if (resolved.length === 0) return null
  return resolved.filter((e) => e.outcome_hit).length / resolved.length
})

/** 最近有记录的月份（YYYY-MM）：不用当前时钟，避免台账停更时"本月 0 条"误导 */
const latestMonth = computed<string | null>(() => {
  const months = entries.value.map((e) => e.created_at?.slice(0, 7)).filter(Boolean) as string[]
  if (months.length === 0) return null
  return months.sort().at(-1) ?? null
})

const monthlyRate = computed<number | null>(() => {
  const month = latestMonth.value
  if (!month) return null
  const rows = entries.value.filter((e) => e.created_at?.slice(0, 7) === month)
  if (rows.length === 0) return null
  return rows.filter((e) => e.adopted).length / rows.length
})

interface Trace {
  run: string | null
  seq: number | null
}

/**
 * `proposal_id` 的既有格式是 `<run_id>:<seq>`（B-02 采纳弹窗写入的幂等键）。
 * 解析失败就返回空，界面写「未登记」—— 不猜、不把整串当 run。
 */
function traceOf(e: CalibrationEntry): Trace {
  const id = e.proposal_id ?? ''
  const idx = id.lastIndexOf(':')
  if (idx <= 0) return { run: null, seq: null }
  const run = id.slice(0, idx)
  const seqRaw = id.slice(idx + 1)
  if (!/^\d+$/.test(seqRaw)) return { run: null, seq: null }
  return { run, seq: Number(seqRaw) }
}

function pct(v: number): string {
  return `${(v * 100).toFixed(1)}%`
}

function dateOnly(iso: string): string {
  return iso ? iso.slice(0, 10) : '—'
}

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * 导出只提供 HTML（B-03 断言 5）：由当前条目生成静态表格，数据仍是读面给的，
 * 不引入第二种格式选项。
 */
function exportHtml() {
  const rows = entries.value
    .map(
      (e) => `<tr>
<td>${esc(dateOnly(e.created_at))}</td>
<td>${esc(e.proposal_id)}</td>
<td>${esc(e.adopted ? '采纳' : '拒绝')}</td>
<td>${esc(e.intervention || '未登记')}</td>
<td>${esc(pct(e.claimed_confidence))}</td>
<td>${esc(e.is_holdout ? 'holdout' : '主样本')}</td>
<td>${esc(e.outcome_hit === null ? '待回填' : e.outcome_hit ? '命中' : '未命中')}</td>
<td>${esc(e.result_ref || '未登记')}</td>
</tr>`,
    )
    .join('\n')
  const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>采纳台账</title>
<style>body{font-family:system-ui,sans-serif;margin:24px}h1{font-size:18px}
table{border-collapse:collapse;width:100%;font-size:12px}th,td{border:1px solid #ccc;padding:6px;text-align:left}
th{background:#f3f3f3}</style></head>
<body><h1>采纳台账（${entries.value.length} 条）</h1>
<p>聚合数按台账条目现算；holdout 不计入主样本命中率。</p>
<table><thead><tr><th>时间</th><th>提案</th><th>决策</th><th>理由</th><th>声称把握</th><th>口径</th><th>结果</th><th>实验</th></tr></thead>
<tbody>${rows}</tbody></table></body></html>`

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'adoption-ledger.html'
  a.click()
  URL.revokeObjectURL(url)
}

async function load() {
  loading.value = true
  error.value = ''
  try {
    data.value = await getCalibration()
  } catch (e: unknown) {
    data.value = null
    error.value = e instanceof Error ? e.message : '台账读面不可用'
  } finally {
    loading.value = false
  }
}

/**
 * 回填一次结果。后端对重复回填回 409、对不存在回 404、对未装配回 503 —
 * 原样展示后端 message，不吞掉、不乐观改本地状态。
 */
async function resolve(e: CalibrationEntry, hit: boolean) {
  if (resolving.value[e.proposal_id]) return
  resolveError.value = ''
  resolving.value = { ...resolving.value, [e.proposal_id]: true }
  try {
    await resolveAdoption(e.proposal_id, { outcome_hit: hit })
    await load()
  } catch (err: unknown) {
    resolveError.value =
      err instanceof Error ? err.message : '结果回填失败（后端未确认，台账未改）'
  } finally {
    const next = { ...resolving.value }
    delete next[e.proposal_id]
    resolving.value = next
  }
}

onMounted(load)
</script>

<style scoped>
.block {
  margin-bottom: 12px;
}

.retry {
  margin-top: 8px;
}

.as-link {
  background: none;
  border: 0;
  padding: 0;
  cursor: pointer;
  color: var(--q-accent, #2563eb);
  text-decoration: underline dotted;
}

.pending-line {
  font-size: 12px;
  color: var(--q-text3);
}

.resolve-actions {
  display: flex;
  gap: 6px;
  margin-top: 4px;
}

.stat-row {
  display: flex;
  flex-wrap: wrap;
  gap: 24px;
  margin-bottom: 8px;
}

.stat-label {
  font-size: 11px;
  color: var(--q-text3);
}

.stat-value {
  font-size: 18px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.line {
  display: block;
  margin-bottom: 8px;
}

.ledger-empty {
  padding: 24px 0;
  font-size: 12px;
  color: var(--q-text3);
  text-align: center;
}

.ledger-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
}

.ledger-table th,
.ledger-table td {
  padding: 6px 8px;
  border-bottom: 1px solid var(--q-border);
  text-align: left;
  vertical-align: top;
}

.ledger-table th {
  font-weight: 600;
  color: var(--q-text3);
}

.mono {
  font-family: var(--q-mono);
  font-variant-numeric: tabular-nums;
}

.reason {
  max-width: 260px;
  white-space: pre-wrap;
  word-break: break-word;
}

.trace {
  margin-top: 2px;
  font-size: 10px;
  color: var(--q-text3);
}
</style>
