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
          </tr>
        </tbody>
      </table>
    </n-card>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  NAlert,
  NButton,
  NCard,
  NEmpty,
  NGi,
  NGrid,
  NIcon,
  NPageHeader,
  NTag,
} from 'naive-ui'
import { RefreshOutline } from '@vicons/ionicons5'
import { listExploreRuns, type ExploreRun } from '@/api/explore'
import { getCalibration, type Calibration, type CalibrationEntry } from '@/api/pipeline'
import { getReviewPending, type ReviewPending } from '@/api/review'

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
</style>
