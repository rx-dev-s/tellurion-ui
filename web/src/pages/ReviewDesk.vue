<template>
  <div class="review-desk" data-testid="review-desk">
    <n-page-header title="审阅台" subtitle="按平台宽度与因果强度排序候选，并对每次尝试做采纳裁决（B-02）" />

    <!-- A-12：审阅台第二 tab。?tab=calibration 深链直达校准驾驶舱，不新增路由。 -->
    <n-tabs v-model:value="activeTab" type="line" class="tabs" data-testid="review-tabs">
      <n-tab-pane name="review" tab="候选审阅">
    <n-alert type="warning" :bordered="true" class="approx-banner" data-testid="approx-banner">
      近似聚合：core 的 G1 摘要读面尚未提供「平台面积 / 因果强度」这类派生量，本页按
      <code>attempts</code> + <code>verdict</code> 在前端现算。排序不是后端权威值，
      同一批尝试换个口径可能换名次。
    </n-alert>

    <n-card size="small" class="controls">
      <n-space align="center" :wrap="true">
        <n-input
          v-model:value="runID"
          placeholder="探索 run_id（默认取最近一次开始探索的运行）"
          style="width: 380px"
          data-testid="review-run-input"
        />
        <n-button :loading="loading" data-testid="review-load" @click="load">加载</n-button>
        <n-tag v-if="status" :type="status.running ? 'info' : 'success'" size="small">
          {{ status.running ? '进行中' : '已结束' }} · {{ attempts.length }} 次尝试
        </n-tag>
      </n-space>
    </n-card>

    <n-alert v-if="error" type="error" class="error" data-testid="review-error">{{ error }}</n-alert>

    <n-empty v-if="!ranked.length && !error" description="还没有可审阅的尝试" class="empty" />

    <div v-else-if="ranked.length" class="ranked-list" data-testid="ranked-list">
      <n-card
        v-for="(row, index) in ranked"
        :key="row.attempt.seq"
        size="small"
        class="ranked-card"
        :data-testid="`ranked-item-${row.attempt.seq}`"
      >
        <template #header>
          <n-space align="center" :size="8">
            <n-tag :type="index === 0 ? 'success' : 'default'" size="small">#{{ index + 1 }}</n-tag>
            <span>第 {{ row.attempt.seq }} 次</span>
            <!-- 失败尝试没有 Sharpe、没有裁决：只留失败原因（A-14 断言 4） -->
            <n-tag
              v-if="row.attempt.ok"
              type="success"
              size="small"
              :bordered="false"
              data-testid="sharpe-tag"
            >
              Sharpe {{ row.attempt.sharpe.toFixed(2) }}
            </n-tag>
            <n-tag v-else type="error" size="small" :bordered="false">失败</n-tag>
            <!-- AttemptView 今天没有证据坐标（G1 缺口）：如实标「无法回溯」，不造假 hash -->
            <EvidenceProbe
              v-if="row.attempt.ok"
              label="Sharpe 证据"
              :hash="null"
              reason="AttemptView 尚未携带证据坐标（content_hash），属于 G1 数据缺口"
              :value="`Sharpe ${row.attempt.sharpe.toFixed(2)}`"
            />
            <n-tag
              v-if="row.attempt.ok && probability(row.attempt) !== null"
              size="small"
              :bordered="false"
              data-testid="probability-tag"
            >
              P {{ probability(row.attempt)?.toFixed(2) }} · 最弱 {{ weakestLabel(row.attempt) }}
            </n-tag>
            <n-tag
              v-else-if="row.attempt.ok && !row.attempt.verdict"
              size="small"
              :bordered="false"
              data-testid="no-verdict"
            >
              无裁决
            </n-tag>
          </n-space>
        </template>

        <template #header-extra>
          <n-button
            size="tiny"
            secondary
            type="primary"
            :data-testid="`adopt-button-${row.attempt.seq}`"
            @click="openAdopt(row.attempt)"
          >
            采纳裁决
          </n-button>
        </template>

        <n-space :vertical="true" :size="6">
          <n-text depth="2" style="font-size: 12px">{{ row.attempt.hypothesis }}</n-text>
          <n-text depth="3" style="font-size: 11px">{{ fmtParams(row.attempt.params) }}</n-text>
          <n-text
            v-if="!row.attempt.ok"
            type="error"
            style="font-size: 11px"
            data-testid="attempt-error"
          >
            失败原因：{{ row.attempt.error || '未给出原因' }}
          </n-text>
          <n-space :size="12">
            <n-text depth="3" style="font-size: 11px">平台面积 {{ row.plateau }}</n-text>
            <n-text depth="3" style="font-size: 11px">因果强度 {{ row.causal.toFixed(2) }}</n-text>
            <n-text depth="3" style="font-size: 11px">综合分 {{ row.score.toFixed(2) }}</n-text>
          </n-space>
          <VerdictBars
            :verdict="verdictFor(row.attempt)"
            :num-trials="attempts.length"
            :failed-trials="envFailures"
          />
          <div v-if="groupedChallenges(row.attempt).length" class="challenge-groups" data-testid="challenge-groups">
            <div
              v-for="group in groupedChallenges(row.attempt)"
              :key="group.severity"
              class="challenge-group"
              :data-testid="`challenge-group-${group.severity}`"
            >
              <n-text
                :type="group.severity === 'blocking' ? 'error' : group.severity === 'warning' ? 'warning' : 'default'"
                style="font-size: 11px; font-weight: 600"
              >
                【{{ severityLabel(group.severity) }}】
              </n-text>
              <n-text
                v-for="(c, i) in group.items"
                :key="`${c.dimension}-${i}`"
                :type="group.severity === 'blocking' ? 'error' : group.severity === 'warning' ? 'warning' : 'default'"
                style="font-size: 11px"
              >
                [{{ dimensionLabel(c.dimension) }}] {{ c.message }}
              </n-text>
            </div>
          </div>
          <n-text
            v-else-if="row.attempt.ok && row.attempt.verdict"
            depth="3"
            style="font-size: 11px"
            data-testid="challenge-none"
          >
            无质疑
          </n-text>
          <InterventionBar
            :run-id="runID"
            :seq="row.attempt.seq"
            :running="status?.running ?? false"
            @changed="load"
          />
        </n-space>
      </n-card>
    </div>
      </n-tab-pane>

      <n-tab-pane name="calibration" tab="校准驾驶舱">
        <CalibrationPanel />
      </n-tab-pane>

      <!-- B-03：实验日志与采纳台账（只读 G6 采纳记录；不新增导航项/路由） -->
      <n-tab-pane name="ledger" tab="实验日志">
        <AdoptionLedger />
      </n-tab-pane>
    </n-tabs>

    <!-- 拍板：采纳 / 搁置 / 否决（F7）。搁置不写台账，否决要二次确认（P8） -->
    <n-modal v-model:show="adoptOpen" :mask-closable="false">
      <n-card style="width: 560px" title="拍板" :bordered="false" data-testid="adopt-modal">
        <n-space vertical>
          <n-descriptions :column="1" size="small" bordered>
            <n-descriptions-item label="提案">
              {{ adoptTarget?.seq }} · {{ adoptTarget?.hypothesis }}
            </n-descriptions-item>
            <n-descriptions-item label="概率快照">
              <span data-testid="adopt-prob">{{ snapshot }}</span>
            </n-descriptions-item>
            <n-descriptions-item label="结果坐标">
              {{ adoptTarget ? `exp:${adoptTarget.experiment_id}` : '—' }}
            </n-descriptions-item>
          </n-descriptions>

          <div class="decision-group" data-testid="adopt-decision">
            <n-button
              size="small"
              :type="decision === 'adopt' ? 'primary' : 'default'"
              :secondary="decision !== 'adopt'"
              data-testid="adopt-decision-adopt"
              @click="decision = 'adopt'"
            >
              采纳
            </n-button>
            <n-button
              size="small"
              :type="decision === 'hold' ? 'primary' : 'default'"
              :secondary="decision !== 'hold'"
              data-testid="adopt-decision-hold"
              @click="decision = 'hold'"
            >
              搁置
            </n-button>
            <n-button
              size="small"
              :type="decision === 'reject' ? 'error' : 'default'"
              :secondary="decision !== 'reject'"
              data-testid="adopt-decision-reject"
              @click="decision = 'reject'"
            >
              否决
            </n-button>
          </div>

          <n-text
            v-if="decision === 'hold'"
            depth="3"
            style="font-size: 12px"
            data-testid="adopt-hold-hint"
          >
            搁置不写入台账，也不改变提案状态；下次打开仍可再裁决。
          </n-text>

          <n-input
            v-if="decision !== 'hold'"
            v-model:value="adoptReason"
            type="textarea"
            :rows="3"
            maxlength="500"
            show-count
            data-testid="adopt-reason"
            placeholder="为什么这样裁决（必填；这条理由会随裁决进台账）"
          />
          <n-checkbox
            v-if="decision === 'reject'"
            v-model:checked="rejectConfirmed"
            data-testid="adopt-reject-confirm"
          >
            确认否决：台账写入后不可回写（同一提案再次提交会 409）
          </n-checkbox>
          <n-alert v-if="adoptError" type="error" data-testid="adopt-error">{{ adoptError }}</n-alert>

          <!-- 拍板的终点断在 strategy 服务：采纳只记账，入库能力对浏览器不可达（F7 步骤 5） -->
          <NotWired v-bind="NOT_WIRED.strategyAssetImport" testid="adopt-not-wired" />
        </n-space>
        <template #footer>
          <n-space justify="end">
            <n-button size="small" @click="adoptOpen = false">取消</n-button>
            <n-button
              v-if="decision === 'hold'"
              size="small"
              data-testid="adopt-hold-confirm"
              @click="adoptOpen = false"
            >
              搁置（不写入）
            </n-button>
            <n-button
              v-else
              size="small"
              type="primary"
              :loading="submitting"
              :disabled="!canSubmit"
              data-testid="adopt-submit"
              @click="submitAdopt"
            >
              {{ decision === 'reject' ? '写入否决' : '写入采纳' }}
            </n-button>
          </n-space>
        </template>
      </n-card>
    </n-modal>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  NAlert,
  NButton,
  NCard,
  NCheckbox,
  NDescriptions,
  NDescriptionsItem,
  NEmpty,
  NInput,
  NModal,
  NPageHeader,
  NSpace,
  NTabPane,
  NTabs,
  NTag,
  NText,
  useMessage,
} from 'naive-ui'
import {
  assessedProbability,
  dimensionLabel,
  getExploreStatus,
  orderAttemptsBySeq,
  weakestDimension,
  type AttemptView,
  type Challenge,
  type ExploreStatus,
  type Verdict,
} from '@/api/explore'
import { recordAdoption } from '@/api/pipeline'
import { ApiError } from '@/api/client'
import InterventionBar from '@/components/review/InterventionBar.vue'
import CalibrationPanel from '@/components/review/CalibrationPanel.vue'
import AdoptionLedger from '@/components/review/AdoptionLedger.vue'
import VerdictBars from '@/components/review/VerdictBars.vue'
import EvidenceProbe from '@/components/evidence/EvidenceProbe.vue'
import NotWired from '@/components/common/NotWired.vue'
import { NOT_WIRED } from '@/constants/notWired'
import { groupChallenges, rankAttempts, type ChallengeGroup } from '@/utils/review'
import { useRefreshKey } from '@/composables/useRefreshKey'

/**
 * B-02 审阅台。
 *
 * 排序口径见 `utils/review.ts`（近似），页面顶部必须把「近似」写出来。
 * 采纳动作写 `ai.adoption_ledger`：`proposal_id` 是幂等键（重复 → 409），
 * 理由与概率快照都是台账可回溯的承重字段，缺一个就不让提交。
 */
const LAST_RUN_KEY = 'ql.lastRunId'

const message = useMessage()
const route = useRoute()
const router = useRouter()

/**
 * tab 状态住 URL（`?tab=calibration` / `?tab=ledger`）：驾驶舱与台账都要能被人
 * 直接贴给别人，不靠「先点进去再点一下」。不新增路由，只改 query。
 */
const TAB_NAMES = ['review', 'calibration', 'ledger'] as const
type TabName = (typeof TAB_NAMES)[number]

const activeTab = computed<TabName>({
  get: () => {
    const t = route.query.tab
    return typeof t === 'string' && (TAB_NAMES as readonly string[]).includes(t)
      ? (t as TabName)
      : 'review'
  },
  set: (value) => {
    const query = { ...route.query }
    if (value === 'review') delete query.tab
    else query.tab = value
    void router.replace({ query })
  },
})

// A-15：「去审阅」深链带 `?run=<id>`，必须优先于上次记住的 run ——
// 否则链接看着指到了某一轮，页面却打开另一轮，比不给链接更糟。
const queryRun = typeof route.query.run === 'string' ? route.query.run : ''
const runID = ref(queryRun || localStorage.getItem(LAST_RUN_KEY) || '')
const status = ref<ExploreStatus | null>(null)
const loading = ref(false)
const error = ref('')

const attempts = computed<AttemptView[]>(() =>
  orderAttemptsBySeq(status.value?.attempts ?? []),
)
const ranked = computed(() => rankAttempts(attempts.value))

/**
 * 试验分账（UI-V2-P1A-ENV-FAILURE-COLUMN，本次运行口径）。
 *
 * 读面今天不送 `failed_trials`（AttemptView.verdict 没这个字段），所以按**同一语义**
 * 从 attempts 现算：没跑出可评价结果的尝试 = 环境失败，跑出结果的 = 有效试验。
 * 三数自洽（有效 + 环境失败 = 试验总数）；刻意不与后端累计 `num_trials` 混算 ——
 * 那个数含重启前的历史尝试，UI 看不到它们的失败数，混用会算出一个编出来的分母。
 */
const envFailures = computed(() => attempts.value.filter((a) => !a.ok).length)

const adoptOpen = ref(false)
const adoptTarget = ref<AttemptView | null>(null)
const adoptReason = ref('')
const adoptError = ref('')
const submitting = ref(false)

/**
 * 拍板三态（F7）：采纳 / 搁置 / 否决。
 *
 * - 采纳 / 否决写台账（`adopted` = true / false），理由必填；
 * - 搁置**不写台账**，只关弹窗 —— 它没有对应的 `adopted` 取值，硬塞一个
 *   会把「还没决定」记成「否决」，而台账是决策不可回写的地方；
 * - 否决不可逆（P8），要勾二次确认才放行。
 */
type Decision = 'adopt' | 'hold' | 'reject'
const decision = ref<Decision>('adopt')
const rejectConfirmed = ref(false)

const snapshot = computed(() => {
  const p = adoptTarget.value ? assessedProbability(adoptTarget.value.verdict) : null
  return p === null ? '—' : p.toFixed(3)
})

const canSubmit = computed(
  () =>
    decision.value !== 'hold' &&
    adoptReason.value.trim().length > 0 &&
    snapshot.value !== '—' &&
    (decision.value !== 'reject' || rejectConfirmed.value),
)

function describe(e: unknown): string {
  if (e instanceof ApiError && e.status === 409) return '该提案已裁决过（409）：决策不可回写。'
  if (e instanceof ApiError && (e.status === 400 || e.status === 422)) {
    return `后端拒收（${e.status}）：${e.message}`
  }
  if (e instanceof ApiError && e.status === 503) return '采纳台账未接入（503），本次裁决未记录。'
  return e instanceof Error ? e.message : String(e)
}

async function load() {
  const id = runID.value.trim()
  if (!id) {
    error.value = '先填一个 run_id（开始一次探索后会自动记住）'
    return
  }
  loading.value = true
  error.value = ''
  try {
    status.value = await getExploreStatus(id)
    localStorage.setItem(LAST_RUN_KEY, id)
  } catch (e) {
    status.value = null
    error.value = describe(e)
  } finally {
    loading.value = false
  }
}

function probability(a: AttemptView): number | null {
  return assessedProbability(a.verdict)
}

function weakestLabel(a: AttemptView): string {
  const d = weakestDimension(a.verdict)
  return d ? dimensionLabel(d) : '—'
}

function challengesOf(a: AttemptView): Challenge[] {
  return a.verdict?.challenges ?? []
}

/** 只有成功的尝试才有裁决可画；失败/缺席一律 null（卡片据此不渲染微条） */
function verdictFor(a: AttemptView): Verdict | null {
  return a.ok ? (a.verdict ?? null) : null
}

function groupedChallenges(a: AttemptView): ChallengeGroup[] {
  return groupChallenges(challengesOf(a))
}

function severityLabel(s: Challenge['severity']): string {
  return s === 'blocking' ? '阻断' : s === 'warning' ? '警告' : '提示'
}

function fmtParams(p: Record<string, unknown>): string {
  return Object.entries(p)
    .map(([k, v]) => `${k}=${v}`)
    .join('  ')
}

function openAdopt(a: AttemptView) {
  adoptTarget.value = a
  adoptReason.value = ''
  adoptError.value = ''
  decision.value = 'adopt'
  rejectConfirmed.value = false
  adoptOpen.value = true
}

async function submitAdopt() {
  const a = adoptTarget.value
  const p = a ? assessedProbability(a.verdict) : null
  if (!a || p === null) {
    adoptError.value = '这次尝试没有裁决概率，无法记录"当时声称多少把握"。'
    return
  }
  if (decision.value === 'hold' || !canSubmit.value) return
  const adopted = decision.value === 'adopt'
  submitting.value = true
  adoptError.value = ''
  try {
    await recordAdoption({
      proposal_id: `${runID.value.trim()}:${a.seq}`,
      actor: localStorage.getItem('ql.actor') ?? 'local',
      intervention: adoptReason.value.trim(),
      adopted,
      claimed_confidence: p,
      result_ref: `exp:${a.experiment_id}`,
    })
    adoptOpen.value = false
    message.success(adopted ? '采纳已写入台账' : '否决已写入台账')
  } catch (e) {
    adoptError.value = describe(e)
  } finally {
    submitting.value = false
  }
}

onMounted(() => {
  if (runID.value) void load()
})

// `R` 只重拉审阅读面；采纳 / 否决是写操作，不挂快捷键。
useRefreshKey(() => {
  if (runID.value.trim()) void load()
})
</script>

<style scoped>
.review-desk { padding: 24px; max-width: 1100px; margin: 0 auto; }
.approx-banner { margin: 16px 0; }
.controls { margin-bottom: 16px; }
.error { margin-bottom: 16px; }
.empty { margin-top: 32px; }
.ranked-list { display: flex; flex-direction: column; gap: 12px; }
.challenge-groups { display: flex; flex-direction: column; gap: 4px; }
.challenge-group { display: flex; flex-direction: column; gap: 2px; }
.decision-group { display: flex; gap: 6px; }
</style>
