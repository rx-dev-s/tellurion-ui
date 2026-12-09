<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  NAlert,
  NButton,
  NCard,
  NDivider,
  NEmpty,
  NH1,
  NInput,
  NInputNumber,
  NList,
  NListItem,
  NScrollbar,
  NSpace,
  NStatistic,
  NTag,
  NText,
} from 'naive-ui'
import {
  assessedProbability,
  getExploreStatus,
  orderAttemptsBySeq,
  startExplore,
  stopExplore,
  type AttemptView,
  type ExploreStatus,
} from '@/api/explore'
import InterventionBar from '@/components/review/InterventionBar.vue'
import VerdictPanel from '@/components/validation/VerdictPanel.vue'
import { subscribe, type SubscriptionHandle } from '@/api/subscription'
import { LAST_RUN_KEY, resolveRunId } from '@/utils/exploreRunLink'
import { useRefreshKey } from '@/composables/useRefreshKey'

// P2-9 裁决的展示口径。
//
// 概率不是「通过率」：综合概率取已评估维度的**最小值**，所以一眼看去最该
// 关注的永远是 Weakest 那一维，而不是那个最好看的数字。
type SeverityType = 'error' | 'warning' | 'default' | 'success'

function probType(p: number): SeverityType {
  if (p < 0.2) return 'error'
  if (p < 0.5) return 'warning'
  return 'success'
}

/**
 * 结果流上的 "P x.xx" 与裁决面板的"综合概率"必须是**同一个函数**算出来的同一个数。
 * 此前这里直接读 verdict.probability（后端聚合字段），而面板按已评估维度取最小值 ——
 * 两处口径不同，一旦后端那个字段与六个维度不一致，用户会在同一行看到两个概率。
 */
function attemptProbability(a: AttemptView): number | null {
  return assessedProbability(a.verdict)
}

// P1-3 观察页：正在试什么 / 结果流 / 当前最优。
//
// 三栏不是排版偏好，是「人在环」的最低配置：看不见正在试什么就没法判断
// 方向对不对，看不见结果流就不知道试了多少次才撞出来，看不见当前最优
// 就没法决定该继续还是该叫停。

const description = ref('做一个动量策略')
const maxTries = ref(20)
const runID = ref('')
const status = ref<ExploreStatus | null>(null)
const busy = ref(false)
const error = ref('')

const route = useRoute()
const router = useRouter()

let subscription: SubscriptionHandle<ExploreStatus> | null = null

const attempts = computed<AttemptView[]>(() =>
  // B-01 断言 3：回放按 seq 升序，不随后端数组的插入顺序漂移。
  orderAttemptsBySeq(status.value?.attempts ?? []),
)
const latest = computed<AttemptView | null>(() =>
  attempts.value.length ? attempts.value[attempts.value.length - 1] : null,
)
const succeeded = computed(() => attempts.value.filter((a) => a.ok))
const failedCount = computed(() => attempts.value.length - succeeded.value.length)
const running = computed(() => status.value?.running ?? false)
const best = computed<AttemptView | null>(() => {
  const seq = status.value?.best_seq
  if (seq == null) return null
  return attempts.value.find((a) => a.seq === seq) ?? null
})

// 裁决详情看哪一次：默认跟最新，点结果流里任一行可切过去。
const selectedSeq = ref<number | null>(null)
const selected = computed<AttemptView | null>(() => {
  if (selectedSeq.value !== null) {
    const hit = attempts.value.find((a) => a.seq === selectedSeq.value)
    if (hit) return hit
  }
  return latest.value
})
const verdict = computed(() => selected.value?.verdict ?? null)

/**
 * 刷新节奏。一次尝试要跑「意图解析 → 表达式 → 回测 → 六维校验」，实测 90 秒
 * 以上；1 秒一跳看不到任何新东西，却把 analysis-service 每人 100 次/分钟的
 * 预算吃掉 60 次（同一 IP 还要和页面上其余请求共享）。实测就是这样撞出 429。
 */
const POLL_MS = 2500

/** 连续失败到第几次才认定真断线（约 15 秒），此前五次以内按瞬时抖动处理 */
const MAX_POLL_FAILS = 6

/**
 * 动作后的立即回读（叫停 / 干预）：请求成功只代表「已受理」，
 * 屏幕上的状态必须以读回来的那条为准 —— 其余时间由订阅层按节奏回读。
 */
async function refreshNow(): Promise<void> {
  if (!runID.value) return
  try {
    status.value = await getExploreStatus(runID.value)
    error.value = ''
  } catch (e: unknown) {
    error.value = e instanceof Error ? e.message : String(e)
  }
}

function stopPolling() {
  subscription?.stop()
  subscription = null
}

/**
 * 观察循环交给订阅层（UI-REDESIGN-API-LAYER）：终态自动停、失败退避并保留上次
 * 进展、连续失败达上限才放弃 —— 这三条以前是本文件自己维护的计时器 + 计数器，
 * 现在只有一份实现，页面不再自己管 `setInterval`。
 *
 * **一次瞬时失败绝不许停掉轮询**：这个页面存在的唯一理由是「看得见他在干什么」，
 * 循环一停，窗口就永久瞎在最后一次成功的那一帧上，而用户看不出自己看的是旧的。
 */
function startPolling() {
  if (!runID.value) return
  stopPolling()
  subscription = subscribe<ExploreStatus>(`explore:${runID.value}`, {
    poll: {
      fetch: () => getExploreStatus(runID.value),
      intervalMs: POLL_MS,
      maxFails: MAX_POLL_FAILS,
      // 终态即停：已结束的 run 再拉一万次也不会变，只是白烧限流预算
      isTerminal: (s) => !s.running,
    },
    onValue: (s) => {
      status.value = s
      error.value = ''
    },
    onError: (e: unknown, info) => {
      const msg = e instanceof Error ? e.message : String(e)
      error.value = info.stopped
        ? `状态刷新已停止（连续 ${info.fails} 次失败）：${msg} —— 屏幕上的是最后一次成功拿到的进展，可能已经过期。`
        : `状态刷新失败，正在重试（第 ${info.fails} 次）：${msg}`
    },
  })
}

async function run() {
  error.value = ''
  busy.value = true
  status.value = null
  selectedSeq.value = null
  try {
    const res = await startExplore({ description: description.value, max_tries: maxTries.value })
    runID.value = res.run_id
    // 审阅台默认读这一条：开始探索后把 run_id 记住，省得两边各填一次。
    localStorage.setItem(LAST_RUN_KEY, res.run_id)
    // 地址栏跟着当前 run 走，这条 URL 就是可分享的深链（replace 不污染返回栈）
    void router.replace({ query: { ...route.query, run: res.run_id } })
    startPolling()
  } catch (e: unknown) {
    error.value = e instanceof Error ? e.message : String(e)
  } finally {
    busy.value = false
  }
}

async function stop() {
  if (!runID.value) return
  try {
    await stopExplore(runID.value)
    // 叫停是请求，状态以读回为准（订阅层随后按节奏收敛到终态）
    await refreshNow()
  } catch (e: unknown) {
    error.value = e instanceof Error ? e.message : String(e)
  }
}

function fmtParams(p: Record<string, unknown>): string {
  return Object.entries(p)
    .map(([k, v]) => `${k}=${v}`)
    .join('  ')
}

// 深链优先，没有就回到上一次看的那一轮（判据在 utils/exploreRunLink）
onMounted(() => {
  const id = resolveRunId(route.query.run, localStorage.getItem(LAST_RUN_KEY))
  if (!id) return
  runID.value = id
  startPolling()
})

// `R` 只重拉当前 run 的状态（GET）；四干预是写操作，不挂快捷键。
useRefreshKey(() => {
  if (runID.value.trim()) void refreshNow()
})

onUnmounted(stopPolling)
</script>

<template>
  <div class="explore-page">
    <NH1>探索观察</NH1>

    <NCard size="small" class="controls">
      <NSpace align="center" :wrap="true">
        <NInput v-model:value="description" placeholder="想试的方向，例如：做一个动量策略" style="width: 320px" />
        <NText depth="3">最多试</NText>
        <NInputNumber v-model:value="maxTries" :min="1" :max="500" style="width: 120px" />
        <NText depth="3">次</NText>
        <NButton type="primary" :loading="busy" :disabled="running" @click="run">开始探索</NButton>
        <NButton :disabled="!running" @click="stop">叫停</NButton>
        <NTag v-if="running" type="info">进行中 · 已试 {{ attempts.length }}</NTag>
        <NTag v-else-if="status && status.stopped === 'cancelled'" type="warning">已叫停</NTag>
        <NTag v-else-if="status" type="success">已完成</NTag>
      </NSpace>
    </NCard>

    <NAlert v-if="error" type="error" :title="error" style="margin-bottom: 16px" />

    <div class="grid">
      <!-- 左：正在试什么 -->
      <NCard title="正在试什么" size="small">
        <NEmpty v-if="!latest" description="还没有开始" />
        <template v-else>
          <NText strong>第 {{ latest.seq + 1 }} 次</NText>
          <NDivider style="margin: 8px 0" />
          <NText depth="2">{{ latest.hypothesis }}</NText>
          <NDivider style="margin: 8px 0" />
          <NText depth="3" style="font-size: 12px">{{ fmtParams(latest.params) }}</NText>
        </template>
      </NCard>

      <!-- 中：结果流 -->
      <NCard title="结果流" size="small">
        <NEmpty v-if="!attempts.length" description="结果会按尝试顺序出现" />
        <NScrollbar v-else style="max-height: 460px">
          <NList size="small" :bordered="false" clickable hoverable>
            <NListItem v-for="a in attempts" :key="a.seq" @click="selectedSeq = a.seq">
              <NSpace align="center" :wrap="false" justify="space-between">
                <NSpace align="center" :size="8">
                  <NText depth="3" style="width: 44px">#{{ a.seq }}</NText>
                  <NTag :type="a.ok ? 'success' : 'error'" size="small">
                    {{ a.ok ? a.sharpe.toFixed(2) : '失败' }}
                  </NTag>
                  <!-- 裁决概率：Sharpe 是「跑出来多少」，概率是「这个数有多少可信」 -->
                  <NTag
                    v-if="attemptProbability(a) !== null"
                    :type="probType(attemptProbability(a) ?? 0)"
                    size="small"
                    :bordered="false"
                  >
                    P {{ attemptProbability(a)?.toFixed(2) }}
                  </NTag>
                  <NText depth="2" style="font-size: 12px">{{ a.hypothesis }}</NText>
                </NSpace>
                <NText depth="3" style="font-size: 12px">{{ fmtParams(a.params) }}</NText>
              </NSpace>
            </NListItem>
          </NList>
        </NScrollbar>
      </NCard>

      <!-- 右：当前最优 -->
      <NCard title="当前最优" size="small">
        <NEmpty v-if="!best" description="还没有成功的一次" />
        <template v-else>
          <NStatistic label="Sharpe" :value="best.sharpe" :precision="3" />
          <NDivider style="margin: 12px 0" />
          <NText depth="3" style="font-size: 12px">第 {{ best.seq }} 次 · {{ fmtParams(best.params) }}</NText>
          <NDivider style="margin: 12px 0" />
          <NSpace :vertical="true" :size="4">
            <NText depth="3" style="font-size: 12px">总共试了 {{ attempts.length }} 次</NText>
            <NText depth="3" style="font-size: 12px">失败 {{ failedCount }} 次</NText>
          </NSpace>
          <NDivider style="margin: 12px 0" />
          <NText depth="3" style="font-size: 12px">
            试 {{ attempts.length }} 次里撞出这个数 —— 次数越多，同样的结果越可疑。
          </NText>
          <template v-if="best.verdict">
            <NDivider style="margin: 12px 0" />
            <NStatistic label="裁决概率" :value="best.verdict.probability" :precision="3" />
          </template>
        </template>
      </NCard>
    </div>

    <!-- 下：验证器裁决（A-05 横切组件，六维 + 未评估 + 最弱一环 + 因果下注 + 质疑分级） -->
    <NCard title="验证器裁决" size="small" class="verdict-card">
      <template #header-extra>
        <NText depth="3" style="font-size: 12px">
          第 {{ selected?.seq ?? 0 }} 次 · 点结果流里任一行可切换
        </NText>
      </template>
      <VerdictPanel :verdict="verdict" />
      <NDivider style="margin: 12px 0" />
      <!-- B-06：人的三只手（指方向 / 追问 / 标记），run 已结束时只改 disabled 不改结构 -->
      <InterventionBar
        :run-id="runID"
        :seq="selected?.seq ?? null"
        :running="running"
        @changed="refreshNow"
      />
    </NCard>
  </div>
</template>

<style scoped>
.explore-page {
  padding: 24px;
  max-width: 1400px;
  margin: 0 auto;
}

.controls {
  margin-bottom: 16px;
}

.grid {
  display: grid;
  grid-template-columns: 280px 1fr 280px;
  gap: 16px;
  align-items: start;
}

.verdict-card {
  margin-top: 16px;
}

@media (max-width: 1100px) {
  .grid {
    grid-template-columns: 1fr;
  }
}
</style>
