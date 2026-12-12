<template>
  <div class="research-overview">
    <n-page-header title="研究总览" subtitle="探索 run 台账 + 统一待办（研究闭环入口）">
      <template #extra>
        <n-button :loading="loading" title="重新读取三处数据源" @click="refetch">
          <template #icon>
            <n-icon><RefreshOutline /></n-icon>
          </template>
          刷新
        </n-button>
      </template>
    </n-page-header>

    <n-alert type="info" :bordered="false" class="scope-note">
      四个数字来自三处各自独立的只读接口：审阅角标来自 core 的聚合读面，
      待回填来自采纳台账，run 台账与故障/待复核来自 agent 的探索台账。
      任一源读不到就显示「—」，不把未知画成 0。
      终局评估在隔离库上跑一次、结果只记录不自动准入。
    </n-alert>

    <n-grid :cols="4" :x-gap="12" :y-gap="12" class="todo-grid">
      <n-gi v-for="card in cards" :key="card.key">
        <n-card embedded :data-testid="`todo-${card.key}`">
          <div class="todo-label">{{ card.label }}</div>
          <div class="todo-count" :data-testid="`todo-${card.key}-count`">
            {{ card.count === null ? '—' : card.count }}
          </div>
          <div class="todo-hint">{{ card.hint }}</div>
          <div v-if="card.error" class="todo-error" :data-testid="`todo-${card.key}-error`">
            {{ card.error }}
          </div>
          <ul v-if="card.items.length" class="todo-items">
            <li v-for="item in card.items" :key="item.id">
              <router-link :to="item.to" class="todo-link">
                <code>{{ item.id }}</code>
                <span class="todo-item-text">{{ item.text }}</span>
              </router-link>
            </li>
          </ul>
          <div v-else-if="card.count === 0" class="todo-empty">没有待办</div>
          <router-link :to="card.to" class="todo-more">去处理 →</router-link>
        </n-card>
      </n-gi>
    </n-grid>

    <n-card title="探索 run 台账" class="runs-card">
      <template #header-extra>
        <span class="runs-asof">{{ runsAsOf }}</span>
      </template>
      <n-alert v-if="runsError" type="error" :bordered="false" data-testid="runs-error">
        run 台账读取失败：{{ runsError }}
      </n-alert>
      <n-empty
        v-else-if="!loading && runs.length === 0"
        description="还没有跑过探索（agent 台账为空）"
      />
      <table v-else class="runs-table" data-testid="runs-table">
        <thead>
          <tr>
            <th>run_id</th>
            <th>状态</th>
            <th>描述</th>
            <th>尝试</th>
            <th>开始</th>
            <th>结束</th>
            <th>错误</th>
            <th>终局评估</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in runs" :key="r.run_id" :data-testid="`run-row-${r.run_id}`">
            <td><code>{{ r.run_id }}</code></td>
            <td>
              <n-tag size="small" :type="statusType(r.status)">{{ statusLabel(r.status) }}</n-tag>
            </td>
            <td class="cell-ellipsis" :title="r.description">{{ r.description || '—' }}</td>
            <td>{{ r.attempts }}/{{ r.max_tries }}</td>
            <td>{{ fmtTs(r.started_at) }}</td>
            <td>{{ fmtTs(r.finished_at) }}</td>
            <td class="cell-ellipsis" :title="r.error_message">{{ r.error_message || '—' }}</td>
            <td>
              <!-- 终局评估入口：状态与结果都按 run 逐行判定（每 run 一次，不可重试） -->
              <div
                v-if="!evalCells[r.run_id]?.available"
                class="eval-na"
                :title="evalCells[r.run_id]?.why"
              >
                —
              </div>
              <div v-else class="eval-cell">
                <n-button
                  size="tiny"
                  :data-testid="`terminal-eval-${r.run_id}`"
                  :disabled="!!evalCells[r.run_id].resultTag"
                  @click="openEval(r)"
                >
                  {{ evalCells[r.run_id].buttonLabel }}
                </n-button>
                <div
                  v-if="evalCells[r.run_id].resultTag"
                  class="eval-result"
                  :data-testid="`terminal-eval-result-${r.run_id}`"
                >
                  <n-tag size="small" :type="evalCells[r.run_id].resultTag === 'success' ? 'success' : 'error'">
                    {{ evalCells[r.run_id].resultLabel }}
                  </n-tag>
                  <div class="eval-result-text">{{ evalCells[r.run_id].resultText }}</div>
                </div>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </n-card>

    <!-- 终局 holdout 评估：每 run 一次，提交即锁定（失败也算这次提交的结论） -->
    <n-modal v-model:show="evalOpen" preset="card" style="width: 560px" title="终局评估（holdout）">
      <div class="terminal-eval" data-testid="terminal-eval-modal">
        <n-space vertical>
          <div class="eval-field">
            <div class="eval-label">run_id</div>
            <code data-testid="terminal-eval-run-id">{{ evalTarget?.run_id }}</code>
          </div>
          <div class="eval-field">
            <div class="eval-label">strategy（必填）</div>
            <n-input
              v-model:value="evalForm.strategy"
              placeholder="expression_template"
              data-testid="terminal-eval-strategy"
            />
          </div>
          <div class="eval-field">
            <div class="eval-label">stock_pool（必填，逗号分隔）</div>
            <n-input
              v-model:value="evalForm.stockPool"
              placeholder="600000.SH, 000001.SZ"
              data-testid="terminal-eval-pool"
            />
          </div>
          <div class="eval-field">
            <div class="eval-label">start_date（必填，YYYY-MM-DD）</div>
            <n-input
              v-model:value="evalForm.startDate"
              placeholder="YYYY-MM-DD"
              data-testid="terminal-eval-start"
            />
          </div>
          <div class="eval-field">
            <div class="eval-label">end_date（必填，YYYY-MM-DD）</div>
            <n-input
              v-model:value="evalForm.endDate"
              placeholder="YYYY-MM-DD"
              data-testid="terminal-eval-end"
            />
          </div>
          <div class="eval-field">
            <div class="eval-label">initial_capital（必填，&gt; 0）</div>
            <n-input-number
              v-model:value="evalCapital"
              :min="0.01"
              placeholder="初始资金"
              style="width: 100%"
              data-testid="terminal-eval-capital"
            />
          </div>
          <!-- locked_params 只从「参数锁定档案」读：没有档案就在本地拦下，不编默认值 -->
          <div class="eval-field">
            <div class="eval-label">locked_params</div>
            <div v-if="lockProfile" class="eval-lock" data-testid="terminal-eval-lock">
              <div>fill_timing：{{ lockProfile.params.fill_timing }}</div>
              <div>slippage_rate：{{ lockProfile.params.slippage_rate }}</div>
              <div>commission_rate：{{ lockProfile.params.commission_rate }}</div>
            </div>
            <n-alert v-else type="warning" data-testid="terminal-eval-lock-warning">
              未设置参数锁定（locked_params）：请先在参数锁定面板保存 fill_timing / slippage_rate / commission_rate
            </n-alert>
          </div>
          <div class="eval-field">
            <div class="eval-label">protocol_ref（可选）</div>
            <n-input v-model:value="evalForm.protocolRef" data-testid="terminal-eval-protocol" />
          </div>
          <div class="eval-field">
            <div class="eval-label">hypothesis（可选）</div>
            <n-input v-model:value="evalForm.hypothesis" data-testid="terminal-eval-hypothesis" />
          </div>
          <n-alert v-if="evalError" type="error" data-testid="terminal-eval-error">
            {{ evalError }}
          </n-alert>
        </n-space>
      </div>
      <template #footer>
        <n-space justify="end">
          <n-button size="small" @click="evalOpen = false">取消</n-button>
          <n-button
            size="small"
            type="primary"
            :loading="evalSubmitting"
            :disabled="!canSubmitEval"
            data-testid="terminal-eval-submit"
            @click="submitEval"
          >
            提交评估
          </n-button>
        </n-space>
      </template>
    </n-modal>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import {
  NAlert,
  NButton,
  NCard,
  NEmpty,
  NGi,
  NGrid,
  NIcon,
  NInput,
  NInputNumber,
  NModal,
  NPageHeader,
  NSpace,
  NTag,
} from 'naive-ui'
import { RefreshOutline } from '@vicons/ionicons5'
import { listExploreRuns, type ExploreRun } from '@/api/explore'
import { getCalibration, type Calibration, type CalibrationEntry } from '@/api/pipeline'
import { getReviewPending, type ReviewPending } from '@/api/review'
import { runTerminalEval, type TerminalEvalRequest, type TerminalEvalResponse } from '@/api/research'
import { ApiError } from '@/api/client'
import { useParamLock } from '@/composables/useParamLock'

// F8：研究闭环总览。
//
// 边界（ODR-078 D7）：core **不**做跨服务聚合，本页直接消费各服务已登记的只读端点，
// 因此每个数据源独立成败——一个源挂了不能把另外三个数字也涂成未知。
// 所有条目都带稳定 ID（run_id / proposal_id）并可深链到对应处理页，
// 不再要求用户记住 5 个端口或从 ID 反推来源。

const runs = ref<ExploreRun[]>([])
const calibration = ref<Calibration | null>(null)
const review = ref<ReviewPending | null>(null)
const loading = ref(false)
const runsError = ref('')
const calibrationError = ref('')
const reviewError = ref('')
const runsAsOf = ref('')

const STATUS_META: Record<string, { label: string; type: 'info' | 'success' | 'warning' | 'error' | 'default' }> = {
  running: { label: '进行中', type: 'info' },
  completed: { label: '已完成', type: 'success' },
  cancelled: { label: '已叫停', type: 'default' },
  failed: { label: '失败', type: 'error' },
  interrupted: { label: '中断', type: 'warning' },
}

function statusLabel(status: string): string {
  return STATUS_META[status]?.label ?? status
}

function statusType(status: string): 'info' | 'success' | 'warning' | 'error' | 'default' {
  return STATUS_META[status]?.type ?? 'default'
}

function fmtTs(ts?: string | null): string {
  if (!ts) return '—'
  const d = new Date(ts)
  return Number.isNaN(d.getTime()) ? ts : d.toLocaleString()
}

function msgOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

/** 待处理故障：进程重启收尸的 interrupted 与显式 failed 都算"需要人看一眼"。 */
const failedRuns = computed(() =>
  runs.value.filter((r) => r.status === 'failed' || r.status === 'interrupted'),
)

/** 待复核证据：跑完但未采纳——结论已出、还没人签字。 */
const unreviewedRuns = computed(() =>
  runs.value.filter((r) => r.status === 'completed' && !r.admitted),
)

/** 待回填结果：采纳台账里 outcome_hit 仍为 null 的记录。 */
const pendingAdoptions = computed<CalibrationEntry[]>(() =>
  (calibration.value?.entries ?? []).filter((e) => e.outcome_hit === null),
)

interface TodoCard {
  key: string
  label: string
  hint: string
  count: number | null
  error: string
  to: string
  items: { id: string; text: string; to: string }[]
}

const cards = computed<TodoCard[]>(() => [
  {
    key: 'review',
    label: '待审阅候选',
    hint: 'core /api/review/pending 聚合；任一源未知即「—」',
    // contract：pending=null 表示有源不可用，绝不当 0
    count: review.value ? review.value.pending : null,
    error: reviewError.value,
    to: '/review',
    items: [],
  },
  {
    key: 'adoption',
    label: '待回填结果',
    hint: '采纳台账 outcome_hit 为空；回填一次即锁定',
    count: calibration.value ? (calibration.value.pending ?? pendingAdoptions.value.length) : null,
    error: calibrationError.value,
    to: '/review',
    items: pendingAdoptions.value.slice(0, 5).map((e) => ({
      id: e.proposal_id,
      text: `${e.adopted ? '已采纳' : '未采纳'} · 自报 ${(e.claimed_confidence * 100).toFixed(0)}%`,
      to: '/review',
    })),
  },
  {
    key: 'evidence',
    label: '待复核证据',
    hint: '已完成但未采纳的探索 run（run_id 可深链）',
    count: runsError.value ? null : unreviewedRuns.value.length,
    error: runsError.value,
    to: '/explore',
    items: unreviewedRuns.value.slice(0, 5).map((r) => ({
      id: r.run_id,
      text: r.description || '（无描述）',
      to: '/explore',
    })),
  },
  {
    key: 'failure',
    label: '待处理故障',
    hint: 'failed / interrupted 的 run（含重启收尸）',
    count: runsError.value ? null : failedRuns.value.length,
    error: runsError.value,
    to: '/explore',
    items: failedRuns.value.slice(0, 5).map((r) => ({
      id: r.run_id,
      text: r.error_message || statusLabel(r.status),
      to: '/explore',
    })),
  },
])

// ── 终局 holdout 评估（每 run 一次；提交过就不再允许重试） ──
//
// 结果按 run_id 缓存在组件内：本次会话里提交过（成功或失败）就不再让按钮可点 ——
// 上游对同一 run 的第二次提交恒 409，与其让用户点了再吃一个冲突，
// 不如把「已评估 / 已提交（失败）」直接写在行里。
const { profile: lockProfile } = useParamLock()

type EvalOutcome = TerminalEvalResponse | { error: string }

const evalResults = ref<Record<string, EvalOutcome>>({})
const evalOpen = ref(false)
const evalTarget = ref<ExploreRun | null>(null)
const evalSubmitting = ref(false)
const evalError = ref('')
const evalCapital = ref<number | null>(null)
const evalForm = reactive({
  strategy: '',
  stockPool: '',
  startDate: '',
  endDate: '',
  protocolRef: '',
  hypothesis: '',
})

/** 失败只以 `{ error }` 存放（成功响应必有 status），据此区分两种结果。 */
function isEvalFailure(o: EvalOutcome): o is { error: string } {
  return !('status' in o)
}

/** 502 的 body 仍是 JSON：真正的失败原因在 body.error，优先于网关模板文案。 */
function evalErrorText(err: unknown): string {
  if (err instanceof ApiError) {
    const bodyError = err.body?.error
    if (typeof bodyError === 'string' && bodyError.trim()) return bodyError
  }
  return msgOf(err)
}

function fmtNum(v: number): string {
  return Number.isFinite(v) ? v.toFixed(2) : '—'
}

function fmtPct(v: number): string {
  return Number.isFinite(v) ? `${(v * 100).toFixed(2)}%` : '—'
}

/** 结果摘要：指标缺席说「未返回」，不补 0。 */
function evalSummaryText(res: TerminalEvalResponse): string {
  const trials = `试验 ${res.search_trials?.before ?? '—'}→${res.search_trials?.after ?? '—'}`
  const m = res.metrics
  if (!m) return `指标未返回 · ${trials}`
  return `Sharpe ${fmtNum(m.sharpe_ratio)} · 总收益 ${fmtPct(m.total_return)} · 成交 ${m.total_trades} · ${trials}`
}

interface EvalCell {
  /** 只有 completed + admitted 才开放（上游只收这两种前提） */
  available: boolean
  /** 不可用原因（渲染为 title） */
  why: string
  buttonLabel: string
  resultTag: 'success' | 'error' | ''
  resultLabel: string
  resultText: string
}

const evalCells = computed<Record<string, EvalCell>>(() => {
  const out: Record<string, EvalCell> = {}
  for (const r of runs.value) {
    if (r.status !== 'completed') {
      out[r.run_id] = {
        available: false,
        why: '只有已完成的 run 才能做终局评估',
        buttonLabel: '',
        resultTag: '',
        resultLabel: '',
        resultText: '',
      }
      continue
    }
    if (!r.admitted) {
      out[r.run_id] = {
        available: false,
        why: '终局评估只对委员会已采纳的候选开放',
        buttonLabel: '',
        resultTag: '',
        resultLabel: '',
        resultText: '',
      }
      continue
    }
    const res = evalResults.value[r.run_id]
    out[r.run_id] = {
      available: true,
      why: '',
      buttonLabel: res ? (isEvalFailure(res) ? '已提交（失败）' : '已评估') : '终局评估',
      resultTag: res ? (isEvalFailure(res) ? 'error' : 'success') : '',
      resultLabel: res ? (isEvalFailure(res) ? '失败' : '成功') : '',
      resultText: res ? (isEvalFailure(res) ? res.error : evalSummaryText(res)) : '',
    }
  }
  return out
})

/** 票池按逗号拆分：trim 后丢空串，不许把 ", ," 变成空代码。 */
const evalStockPool = computed(() => {
  return evalForm.stockPool.split(',').map((s) => s.trim()).filter(Boolean)
})

/** 本地能查出来的事不丢给后端：三键锁 + 必填项齐了才允许提交。 */
const canSubmitEval = computed(() => {
  if (!lockProfile.value) return false
  if (!evalForm.strategy.trim()) return false
  if (!evalStockPool.value.length) return false
  if (!evalForm.startDate.trim() || !evalForm.endDate.trim()) return false
  return typeof evalCapital.value === 'number' && evalCapital.value > 0
})

function openEval(r: ExploreRun) {
  evalTarget.value = r
  evalError.value = ''
  evalCapital.value = null
  evalForm.strategy = ''
  evalForm.stockPool = ''
  evalForm.startDate = ''
  evalForm.endDate = ''
  evalForm.protocolRef = ''
  evalForm.hypothesis = ''
  evalOpen.value = true
}

async function submitEval() {
  const target = evalTarget.value
  const lock = lockProfile.value
  const capital = evalCapital.value
  if (!target || !lock || !canSubmitEval.value || capital === null) return

  evalSubmitting.value = true
  evalError.value = ''
  const req: TerminalEvalRequest = {
    run_id: target.run_id,
    strategy: evalForm.strategy.trim(),
    stock_pool: evalStockPool.value,
    start_date: evalForm.startDate.trim(),
    end_date: evalForm.endDate.trim(),
    initial_capital: capital,
    locked_params: lock.params,
  }
  const protocolRef = evalForm.protocolRef.trim()
  if (protocolRef) req.protocol_ref = protocolRef
  const hypothesis = evalForm.hypothesis.trim()
  if (hypothesis) req.hypothesis = hypothesis

  try {
    const res = await runTerminalEval(req)
    evalResults.value = { ...evalResults.value, [target.run_id]: res }
    evalOpen.value = false
  } catch (e) {
    // 失败也是这次提交的结论：写进行里并禁用按钮，避免用户以为可以重试（上游会 409）
    const text = evalErrorText(e)
    evalError.value = text
    evalResults.value = { ...evalResults.value, [target.run_id]: { error: text } }
  } finally {
    evalSubmitting.value = false
  }
}

async function refetch() {
  loading.value = true
  runsError.value = ''
  calibrationError.value = ''
  reviewError.value = ''
  // 三个源相互独立：用 allSettled 而不是 Promise.all，避免一个失败吞掉另外两个结果。
  const [runsRes, calRes, reviewRes] = await Promise.allSettled([
    listExploreRuns(),
    getCalibration(),
    getReviewPending(),
  ])

  if (runsRes.status === 'fulfilled') {
    runs.value = runsRes.value.runs ?? []
    runsAsOf.value = `读取于 ${new Date().toLocaleTimeString()}`
  } else {
    runs.value = []
    runsError.value = msgOf(runsRes.reason)
  }

  if (calRes.status === 'fulfilled') {
    calibration.value = calRes.value
  } else {
    calibration.value = null
    calibrationError.value = msgOf(calRes.reason)
  }

  if (reviewRes.status === 'fulfilled') {
    review.value = reviewRes.value
  } else {
    review.value = null
    reviewError.value = msgOf(reviewRes.reason)
  }

  loading.value = false
}

onMounted(refetch)
</script>

<style scoped>
.research-overview { display: flex; flex-direction: column; gap: 12px; }

.scope-note { font-size: 12px; }

.todo-grid { margin-top: 4px; }

.todo-label { font-size: 12px; color: var(--q-text3); }

.todo-count { font-size: 24px; font-weight: 700; color: var(--q-text); line-height: 1.3; }

.todo-hint { margin-top: 4px; font-size: 11px; color: var(--q-text3); }

.todo-error { margin-top: 6px; font-size: 12px; color: var(--q-danger, #d03050); }

.todo-items { margin: 8px 0 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 4px; }

.todo-link { display: flex; gap: 6px; align-items: baseline; font-size: 12px; color: inherit; text-decoration: none; }

.todo-link:hover { color: var(--q-primary); }

.todo-item-text { color: var(--q-text3); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.todo-empty { margin-top: 8px; font-size: 12px; color: var(--q-text3); }

.todo-more { display: inline-block; margin-top: 8px; font-size: 12px; color: var(--q-primary); text-decoration: none; }

.runs-asof { font-size: 12px; color: var(--q-text3); }

.runs-table { width: 100%; border-collapse: collapse; font-size: 12px; }

.runs-table th,
.runs-table td {
  padding: 6px 8px;
  border-bottom: 1px solid var(--q-border);
  text-align: left;
  vertical-align: top;
}

.runs-table th { color: var(--q-text3); font-weight: 600; }

.cell-ellipsis { max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.eval-na { color: var(--q-text3); }

.eval-cell { display: flex; flex-direction: column; gap: 4px; min-width: 160px; }

.eval-result { display: flex; flex-direction: column; gap: 4px; }

.eval-result-text { font-size: 11px; color: var(--q-text3); }

.eval-field { display: flex; flex-direction: column; gap: 4px; }

.eval-label { font-size: 12px; color: var(--q-text3); }

.eval-lock { font-size: 12px; color: var(--q-text); }
</style>
