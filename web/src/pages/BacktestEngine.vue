<template>
  <div class="bt-page">
    <!-- 左栏：参数与历史；右栏：作业条与报告（`docs/design/redesign/pages/backtest.md` §3） -->
    <aside class="bt-left">
      <BacktestForm
        :strategy="form.strategy"
        :stock-pool="form.stockPool"
        :start-date="form.startDate"
        :end-date="form.endDate"
        :initial-capital="form.initialCapital"
        :commission-rate="form.commissionRate"
        :slippage-rate="form.slippageRate"
        :loading="isRunning"
        :strategies="strategiesCache"
        @update:strategy="form.strategy = $event"
        @update:stock-pool="form.stockPool = $event"
        @update:start-date="form.startDate = $event"
        @update:end-date="form.endDate = $event"
        @update:initial-capital="form.initialCapital = $event"
        @update:commission-rate="form.commissionRate = $event"
        @update:slippage-rate="form.slippageRate = $event"
        @submit="runBacktest"
      />

      <ParamLockPanel :caliber="costCaliber" />

      <div class="mode-toggle">
        <n-button-group size="tiny">
          <n-button :type="asyncMode ? 'default' : 'primary'" size="tiny" @click="asyncMode = false">同步</n-button>
          <n-button :type="asyncMode ? 'primary' : 'default'" size="tiny" @click="asyncMode = true">异步</n-button>
        </n-button-group>
      </div>

      <BacktestHistory
        :history="backtestStore.history"
        @clear="backtestStore.clearHistory()"
        @view-report="loadReport"
      />
    </aside>

    <section class="bt-right">

    <!-- V-40.P2：参数锁定的拒绝要按 code 分开读（未锁定 / 不合规 / 改过），
         drift 还要把键与两个值摆出来 —— 只弹一句 toast 等于把「差在哪」丢了。 -->
    <n-alert
      v-if="lockErrorView"
      type="error"
      :title="lockErrorView.title"
      data-testid="lock-error"
      closable
      @close="clearLockError"
    >
      <div data-testid="lock-error-detail">{{ lockErrorView.detail }}</div>
      <div v-if="lockErrorView.key" class="lock-drift" data-testid="lock-error-drift">
        键 <code>{{ lockErrorView.key }}</code>：锁定值
        <code>{{ lockErrorView.locked }}</code>，本次实际值
        <code>{{ lockErrorView.actual }}</code>
      </div>
      <div v-if="lockErrorView.hint" class="lock-drift" data-testid="lock-error-hint">
        {{ lockErrorView.hint }}
      </div>
    </n-alert>

    <BacktestProgress
      v-if="asyncMode && asyncState.status !== 'idle'"
      :visible="true"
      :status="asyncState.status"
      :progress="asyncState.progress"
      :error="asyncState.error"
      :cancellable="asyncState.status === 'running' || asyncState.status === 'pending'"
      @cancel="asyncBacktest.cancel()"
    />

    <div v-if="result" class="results-section">
      <n-space class="result-actions" align="center" justify="space-between">
        <n-space align="center">
          <!-- K9：状态标签由 result.status 三值决定（不是 result.id 是否存在 ——
               id 是身份不是结论，invalid / failed 的运行同样带 id） -->
          <StatusBadge :status="resultStatus" data-testid="result-status-tag">{{ result.id ? ` · ID: ${result.id}` : ' · 未持久化' }}</StatusBadge>
          <!-- V-40.P2：这次运行的参数是锁定的，锁的是哪一版口径（档案保存时间） -->
          <n-tag v-if="runLock" type="info" size="small" :bordered="false" data-testid="run-lock-badge">
            参数已锁定
          </n-tag>
          <n-text v-if="runLock" depth="3" class="run-lock-detail" data-testid="run-lock-detail">
            {{ runLockSummary }}
          </n-text>
          <n-text depth="3" style="font-size: 12px">
            <n-checkbox v-model:checked="compareSelected" :disabled="!result.id">
              加入对比
            </n-checkbox>
          </n-text>
        </n-space>
        <n-space>
          <n-button
            size="small"
            ghost
            :disabled="!result.id || exporting"
            :loading="exporting"
            data-testid="export-html"
            @click="onExportHtml"
          >
            <n-icon><DownloadOutline /></n-icon>
            导出 HTML
          </n-button>
          <n-button
            size="small"
            type="primary"
            ghost
            :disabled="compareIds.length < 2"
            data-testid="go-compare"
            @click="goCompare"
          >
            <n-icon><GitCompareOutline /></n-icon>
            对比所选 ({{ compareIds.length }})
          </n-button>
        </n-space>
      </n-space>
      <!-- K9：status 三值显式呈现 —— invalid 警示 + reasons 列表、failed 错误块。
           两者都不得被当成成功观测；指标面板只在「跑完了」（completed/invalid）
           时出现 —— failed 的指标字段无意义（ResultSpec 冻结）。 -->
      <n-alert
        v-if="isInvalidResult"
        type="warning"
        title="无效运行 —— 结果不可用作成功观测"
        data-testid="result-invalid"
      >
        <ul data-testid="invalid-reasons" class="invalid-reasons">
          <li v-for="code in invalidReasons" :key="code" data-testid="invalid-reason-item">{{ invalidReasonLabel(code) }}</li>
        </ul>
      </n-alert>
      <n-alert v-if="isFailedResult" type="error" title="回测失败" data-testid="result-failed">
        {{ result.error || '未知错误' }}
      </n-alert>

      <template v-if="!isFailedResult">
        <MetricsCards :metrics="resultMetrics" />
        <EquityChart
          :portfolio-values="result.portfolio_values || []"
          :trades="safeTrades"
          :show-trades="showTrades"
          :stock-prices="stockPrices"
          @toggle-trades="showTrades = !showTrades"
        />
        <TradeTable v-if="showTrades && safeTrades.length > 0" :trades="safeTrades" />
        <DetailMetrics :metrics="safeMetrics" />
        <!-- UI-V2-P1A-PROVENANCE-DISPLAY：这次结果是怎么来的（读 core 的血缘读面）。
             只在有持久化 id 时挂载 —— 没有 id 就没有可查的运行；failed 的运行不写留痕。 -->
        <ProvenancePanel v-if="result.id" :run-id="result.id" @dataset-hash="datasetHash = $event" />
        <!-- W6 前端支撑：run 级监控结论（未评估 / 回退态 / 两窗对照 / 证据入口）。
             同样是独立读面，只有持久化 id 才挂载。 -->
        <MonitorPanel v-if="result.id" :run-id="result.id" />
        <!-- W6 回退腿：数据集快照的显式回退状态（fallback_state 三态）。
             hash 来自血缘读面；载荷含完整 bars，用户显式点击才读取。 -->
        <DatasetSnapshotPanel v-if="result.id && datasetHash" :hash="datasetHash" />
      </template>
    </div>

    <n-empty v-else-if="!isRunning && !fromQuickRun && !loadError && asyncState.status === 'idle'" description="配置参数后运行回测" class="empty-state"></n-empty>

    <n-alert v-if="loadError" type="warning" title="报告加载失败" closable @close="loadError = ''">
      {{ loadError }}
      <template #icon>
        <n-button size="small" @click="loadError = ''; fromQuickRun = false">确定</n-button>
      </template>
    </n-alert>
    </section>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, nextTick, shallowRef, triggerRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { NEmpty, NAlert, NButton, NButtonGroup, NCheckbox, NSpace, NTag, NText, NIcon, useMessage } from 'naive-ui'
import { DownloadOutline, GitCompareOutline } from '@vicons/ionicons5'
import { useBacktestStore } from '@/stores/backtest'
import { runBacktest as apiRunBacktest, getBacktestReport, getOHLCV, exportHtml, getCostCaliber, type OHLCVAPIResponse, type OHLCVDataPoint } from '@/api/backtest'
import { getStrategies } from '@/api/strategy'
import { fmtPercent, fmtNumber, readingState } from '@/utils/format'
// A-07：三值的颜色/措辞与无效原因的人话化都在 utils/runStatus，全站一份
import { invalidReasonLabel } from '@/utils/runStatus'
import StatusBadge from '@/components/common/StatusBadge.vue'
import { loadCompareIds, saveCompareIds } from '@/constants/backtest'
import type { BacktestResult, PortfolioPoint, Trade, Strategy } from '@/types/api'
import BacktestForm from '@/components/backtest/BacktestForm.vue'
import MetricsCards from '@/components/backtest/MetricsCards.vue'
import EquityChart from '@/components/backtest/EquityChart.vue'
import TradeTable from '@/components/backtest/TradeTable.vue'
import DetailMetrics from '@/components/backtest/DetailMetrics.vue'
import ProvenancePanel from '@/components/backtest/ProvenancePanel.vue'
import MonitorPanel from '@/components/backtest/MonitorPanel.vue'
import DatasetSnapshotPanel from '@/components/backtest/DatasetSnapshotPanel.vue'
import BacktestHistory from '@/components/backtest/BacktestHistory.vue'
import BacktestProgress from '@/components/backtest/BacktestProgress.vue'
import ParamLockPanel from '@/components/backtest/ParamLockPanel.vue'
import { useAsyncBacktest } from '@/composables/useAsyncBacktest'
import { useParamLock } from '@/composables/useParamLock'
import {
  ENGINE_DEFAULT_COMMISSION_RATE,
  ENGINE_DEFAULT_SLIPPAGE_RATE,
  lockSummary,
  missingLockView,
  parseLockErrorMessage,
  readLockError,
  type LockErrorView,
  type SavedLockProfile,
} from '@/utils/paramLock'
import type { LockedParams } from '@/types/api'

const route = useRoute()
const router = useRouter()
const message = useMessage()
const backtestStore = useBacktestStore()

const loading = ref(false)
const btRunning = ref(false)
const loadError = ref('')
const showTrades = ref(true)
const result = shallowRef<BacktestResult | null>(null)
// 本次结果的数据集快照 hash：由血缘面板读出后交给快照面板，避免重复请求血缘
const datasetHash = ref('')
const asyncMode = ref(true)
const exporting = ref(false)

// P2-2 (ODR-027): multi-select backtest IDs that participate in the
// "compare" page. Persisted in localStorage via constants/backtest.ts
// so the selection survives route changes / page reloads.
const compareIds = ref<string[]>(loadCompareIds())
const compareSelected = computed({
  get: () => !!(result.value?.id && compareIds.value.includes(result.value.id)),
  set: (on: boolean) => {
    const id = result.value?.id
    if (!id) return
    if (on) {
      if (!compareIds.value.includes(id)) compareIds.value = [...compareIds.value, id]
    } else {
      compareIds.value = compareIds.value.filter(x => x !== id)
    }
    saveCompareIds(compareIds.value)
  },
})
interface StockPricePoint {
  date: string
  price: number
}

const stockPrices = ref<StockPricePoint[]>([])

const form = reactive({
  strategy: (route.query.strategy as string) || 'momentum',
  stockPool: (route.query.stock as string) || '600000.SH',
  startDate: (route.query.start as string) || '2024-01-01',
  endDate: (route.query.end as string) || '2024-06-30',
  initialCapital: 1000000,
  // F5：表单默认值必须与引擎**实际生效**口径一致（未配置时滑点 0.001、
  // 佣金 0.0003）。旧默认 0.0001 是 contracts 模拟盘的建议值，锁它必被
  // locked_params_drift 拒绝 —— 界面看起来在描述一次可复现的运行。
  commissionRate: ENGINE_DEFAULT_COMMISSION_RATE,
  slippageRate: ENGINE_DEFAULT_SLIPPAGE_RATE,
})

// CR-45 (ODR-012): strategiesCache is intentionally typed `string[]`
// because BacktestForm.vue consumes labels, not full Strategy objects
// (it only needs a `<n-select>` option list). The previous code stored
// `s.name || s.id || s.description` directly in a string[] — if ALL
// three were undefined the result was `undefined` in a `string[]`,
// which TypeScript couldn't catch (the type widens to `string |
// undefined` only under strictNullChecks + noUncheckedIndexedAccess).
// Normalise to '' here so the array is strictly `string[]`, and
// drop empties so the dropdown doesn't show a blank option.
const strategiesCache = ref<string[]>([])

function strategyLabel(s: Strategy): string {
  return s.name ?? s.id ?? s.description ?? ''
}
const fromQuickRun = ref(!!route.query.id)

const asyncBacktest = useAsyncBacktest()
const asyncState = computed(() => asyncBacktest.state.value)

// V-40.P2：参数锁定只认「用户显式保存的口径档案」，没有任何默认值。
const paramLock = useParamLock()
const localLockError = ref<LockErrorView | null>(null)
// 本次运行提交时用的那一版口径（事后改档案不影响对这次运行的说明）
const runLock = ref<SavedLockProfile | null>(null)

// A（成本口径单源）：锁定档案里的滑点/佣金恒等于引擎常量；主表单随之同步。
watch(
  () => paramLock.profile.value,
  (p) => {
    if (p) {
      form.commissionRate = p.params.commission_rate
      form.slippageRate = p.params.slippage_rate
    }
  },
  { immediate: true },
)

// 把锁定档案的滑点/佣金对齐到引擎常量（保留用户选的 fill_timing），
// 使 locked_params 恒等于引擎实际口径 —— drift 从结构上不可能发生。
// SSOT：引擎实际成本口径（默认契约常量，onMounted 后读 core 覆盖）。
const costCaliber = ref<{ slippage_rate: number; commission_rate: number }>({
  slippage_rate: ENGINE_DEFAULT_SLIPPAGE_RATE,
  commission_rate: ENGINE_DEFAULT_COMMISSION_RATE,
})

async function loadCostCaliber() {
  try {
    const c = await getCostCaliber()
    costCaliber.value = { slippage_rate: c.slippage_rate, commission_rate: c.commission_rate }
  } catch {
    // 读面不可用时回落契约常量（离线/本地），不阻塞回测页。
  }
}

function ensureCostCaliber() {
  const cur = paramLock.profile.value
  const fill = (cur?.params.fill_timing ?? 'next_open') as LockedParams['fill_timing']
  const p = cur?.params
  const { slippage_rate: slip, commission_rate: comm } = costCaliber.value
  if (
    !p ||
    Math.abs(p.slippage_rate - slip) > 1e-12 ||
    Math.abs(p.commission_rate - comm) > 1e-12
  ) {
    paramLock.save({
      fill_timing: fill,
      slippage_rate: slip,
      commission_rate: comm,
    } satisfies LockedParams)
  }
}

/** 异步失败时 composable 只留了 code + 文案，这里还原成同一份可读结论。 */
const asyncLockError = computed<LockErrorView | null>(() => {
  const st = asyncState.value as { errorCode?: string | null; error?: string | null }
  if (!st.errorCode || !st.error) return null
  return parseLockErrorMessage(st.errorCode, st.error)
})

const lockErrorView = computed<LockErrorView | null>(() => localLockError.value ?? asyncLockError.value)

const runLockSummary = computed(() => {
  const p = runLock.value
  if (!p) return ''
  const at = new Date(p.savedAt)
  const savedAt = Number.isNaN(at.getTime()) ? p.savedAt : at.toLocaleString()
  return `${lockSummary(p.params)} · 口径档案 ${savedAt}`
})

function clearLockError() {
  localLockError.value = null
}


const isRunning = computed(() => btRunning.value || ['pending', 'running'].includes(asyncState.value.status))

const safeTrades = computed<Trade[]>(() => result.value?.trades || [])
/**
 * A-06 断言 1 + 4：回测报告的每个可质问数字都要有质问入口，而**这条链路上今天
 * 没有证据坐标** —— `GET /api/backtest/:id/report` 的响应里零个 hash/citation
 * （逐字段遍历过，2026-10-14 实测）。所以入口一律渲染"无法回溯"。
 *
 * 这是如实标注，不是占位：一个查不到来源的数照常显示，读的人会默认它查得到。
 * 原因写具体，因为质问一个**派生数**的正确问法不是"哪条原始记录"，而是
 * "这组输入下能不能重算出同一个数"。
 */
const BACKTEST_EVIDENCE_REASON =
  '回测指标是这次运行的派生结果，不在 ingest.raw 里，所以没有「来源记录」可回溯。' +
  '要质问它，该问的是：这组输入（策略 / 股票池 / 区间 / 费率）下能否重算出同一个数。'

const safeMetrics = computed(() => result.value?.metrics || null)

/** 缺键 / `null` 写「未读取」：0 是读数，缺失不是（UI-REDESIGN-BACKTEST 断言 4） */
function metricText(v: number | null | undefined, fmt: (n: number) => string): string {
  return readingState(v) === 'value' ? fmt(v as number) : '未读取'
}

/** 缺失读数不染色：绿/红是结论，没读到就没有结论 */
function metricCls(v: number | null | undefined): string {
  if (readingState(v) !== 'value') return ''
  return (v as number) >= 0 ? 'positive' : 'negative'
}

const resultMetrics = computed(() => {
  if (!result.value) return []
  const r = result.value
  const evidence = { hash: null, reason: BACKTEST_EVIDENCE_REASON }
  return [
    {
      label: '总收益率',
      value: metricText(r.total_return, fmtPercent),
      cls: metricCls(r.total_return),
      evidence,
    },
    {
      label: '年化收益',
      value: metricText(r.annual_return, fmtPercent),
      cls: metricCls(r.annual_return),
      evidence,
    },
    { label: '夏普比率', value: metricText(r.sharpe_ratio, (n) => fmtNumber(n, 2)), cls: '', evidence },
    {
      label: '最大回撤',
      value: metricText(r.max_drawdown, fmtPercent),
      cls: readingState(r.max_drawdown) === 'value' ? 'negative' : '',
      evidence,
    },
    {
      label: 'Calmar 比率',
      value: metricText(r.calmar_ratio, (n) => fmtNumber(n, 2)),
      cls: '',
      evidence,
    },
  ]
})

// K9（ResultSpec status 三值收口）：成功判据是 result.status **本身** ——
// 不是 result.id 是否存在（id 是身份不是结论，invalid / failed 的运行
// 同样带 id）。三值语义见 docs/SPEC.md「ResultSpec 冻结」。
const resultStatus = computed(() => result.value?.status ?? '')
const isInvalidResult = computed(() => resultStatus.value === 'invalid')
const isFailedResult = computed(() => resultStatus.value === 'failed')
const invalidReasons = computed(() => result.value?.invalid_reasons ?? [])

watch(() => asyncState.value.result, (newResult) => {
  if (newResult) {
    result.value = newResult
    backtestStore.addToHistory(newResult)
    fromQuickRun.value = false
    fetchStockPrices()
  }
}, { immediate: true })

// Fetch OHLCV data for price chart when result changes
async function fetchStockPrices() {
  const r = result.value
  if (!r?.stock_pool?.length || !r.start_date || !r.end_date) {
    stockPrices.value = []
    return
  }
  const symbol = r.stock_pool[0]

  try {
    const res: OHLCVAPIResponse = await getOHLCV(symbol, r.start_date, r.end_date)

    let ohlcvData: OHLCVDataPoint[] = []
    if (res.ohlcv && Array.isArray(res.ohlcv)) {
      ohlcvData = res.ohlcv
    } else if (res.data && Array.isArray(res.data)) {
      ohlcvData = res.data
    }

    if (ohlcvData.length > 0) {
      stockPrices.value = ohlcvData
        .map((d: OHLCVDataPoint) => ({
          date: d.trade_date || d.date || '',
          price: Number(d.close) || 0,
        }))
        .filter((p: StockPricePoint) => p.date && p.price > 0)
      return
    } else {
      console.warn('[fetchStockPrices] OHLCV API returned empty data')
    }
  } catch (e: unknown) {
    console.warn('[fetchStockPrices] OHLCV API failed:', e instanceof Error ? e.message : String(e))
  }

  // Fallback: Extract price points from trades
  if (r.trades?.length) {
    const priceMap = new Map<string, number>()
    // Use trade execution prices as data points
    r.trades.forEach((t: Trade) => {
      if (t.timestamp && t.price != null) {
        const dateKey = t.timestamp.split('T')[0]
        if (dateKey && !priceMap.has(dateKey)) {
          priceMap.set(dateKey, t.price)
        }
      }
    })
    if (priceMap.size > 0) {
      stockPrices.value = Array.from(priceMap.entries())
        .map(([date, price]) => ({ date, price }))
        .sort((a: StockPricePoint, b: StockPricePoint) => a.date.localeCompare(b.date))
      return
    }
  }

  console.warn('[fetchStockPrices] No price data available')
  stockPrices.value = []
}

onMounted(async () => {
  await loadCostCaliber()
  ensureCostCaliber()
  backtestStore.loadHistory()
  backtestStore.loadHistoryFromDB()
  try {
    const res = await getStrategies()
    strategiesCache.value = (res.strategies || [])
      .map(strategyLabel)
      .filter((label): label is string => label !== '')
  } catch { /* best-effort; ignore failure */ }
  if (route.query.id) {
    await nextTick()
    await loadReport(route.query.id as string)
  }
})

async function runBacktest() {
  if (isRunning.value) return
  if (!form.stockPool) { message.warning('请输入股票代码'); return }
  localLockError.value = null
  // V-40.P2：没有锁定口径就不发请求 —— 缺口在本地讲清楚，不等后端 400 兜底。
  const profile = paramLock.profile.value
  if (!profile) {
    localLockError.value = missingLockView(null)
    message.warning('未设置参数锁定（locked_params），已拦下：请先在「参数锁定」里选好成交口径并保存')
    return
  }
  runLock.value = profile
  loadError.value = ''
  showTrades.value = false
  result.value = null
  triggerRef(result)

  if (asyncMode.value) {
    runAsyncBacktest(profile)
  } else {
    await runSyncBacktest(profile)
  }
}

async function runSyncBacktest(profile: SavedLockProfile) {
  btRunning.value = true
  loading.value = true
  try {
    const res = await apiRunBacktest({
      strategy: form.strategy,
      stock_pool: form.stockPool.split(',').map(s => s.trim()),
      start_date: form.startDate,
      end_date: form.endDate,
      initial_capital: form.initialCapital,
      commission_rate: form.commissionRate,
      slippage_rate: form.slippageRate,
      locked_params: profile.params,
    })
    if (!res) {
      throw new Error('回测无响应')
    }
    // K9：判据是 status 三值本身。旧缺陷是 `!res.id` 当失败 —— id 是身份
    // 不是结论；invalid / failed 都照常进结果区显式呈现（警示块 / 错误块）。
    result.value = res
    triggerRef(result)
    backtestStore.addToHistory(res)
    fromQuickRun.value = false
    fetchStockPrices()
  } catch (e: unknown) {
    // 锁定类拒绝按 code 单独呈现（drift 带键与两个值）；其余错误照旧 toast。
    const lockView = readLockError(e)
    if (lockView) {
      localLockError.value = lockView
      result.value = null
      triggerRef(result)
    } else {
      message.error('回测失败: ' + (e instanceof Error ? e.message : String(e)))
    }
  } finally {
    loading.value = false
    btRunning.value = false
  }
}

function runAsyncBacktest(profile: SavedLockProfile) {
  loading.value = true
  asyncBacktest.submit({
    strategy_id: form.strategy,
    universe: form.stockPool,
    start_date: form.startDate,
    end_date: form.endDate,
    initial_capital: form.initialCapital,
    commission_rate: form.commissionRate,
    slippage_rate: form.slippageRate,
    locked_params: profile.params,
  })
}

async function loadReport(id: string) {
  loading.value = true
  loadError.value = ''
  try {
    const res = await getBacktestReport(id)
    if (!res) {
      throw new Error('报告数据为空')
    }
    if (!res.id) {
      res.id = id
    }
    result.value = res
    triggerRef(result)
    fromQuickRun.value = false
    showTrades.value = false

    backtestStore.addToHistory(res)

    fetchStockPrices()
  } catch (e: unknown) {
    loadError.value = '加载失败: ' + (e instanceof Error ? e.message : '未知错误')
  } finally {
    loading.value = false
  }
}

// P2-1 (ODR-027): trigger an HTML export for the current backtest.
// The browser save dialog appears via a synthetic `<a download>` click;
// the Blob is revoked once the user has had a chance to start the
// download (revoke-after-click is the safe pattern in Chromium).
async function onExportHtml() {
  const id = result.value?.id
  if (!id) {
    message.warning('当前结果尚未持久化，无法导出')
    return
  }
  exporting.value = true
  try {
    const { blob, filename } = await exportHtml(id)
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename || `backtest-${id}.html`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    message.success(`已下载: ${a.download}`)
  } catch (e: unknown) {
    message.error('导出失败: ' + (e instanceof Error ? e.message : String(e)))
  } finally {
    exporting.value = false
  }
}

// P2-2 (ODR-027): jump to the multi-strategy comparison page with the
// current selection. We pass IDs through the query string so a deep
// link (e.g. shared URL) can recreate the same view.
function goCompare() {
  if (compareIds.value.length < 2) {
    message.warning('请至少选择 2 个回测进行对比')
    return
  }
  router.push({ path: '/backtest/compare', query: { ids: compareIds.value.join(',') } })
}
</script>

<style scoped>
.bt-page {
  max-width: 1400px;
  margin: 0 auto;
  display: grid;
  grid-template-columns: 360px minmax(0, 1fr);
  gap: 20px;
  align-items: start;
}
.bt-left,
.bt-right {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}
@media (max-width: 1100px) {
  .bt-page { grid-template-columns: 1fr; }
}
.results-section { display: flex; flex-direction: column; gap: 16px; }
/* A-07 断言 6：invalid 的原因列表用站点给 invalid 定的色（--q-warning） */
.invalid-reasons { color: var(--q-warning); }
.empty-state { padding: 60px 0; }
.mode-toggle { display: flex; justify-content: flex-start; }
.lock-drift { margin-top: 6px; font-size: 12px; font-variant-numeric: tabular-nums; }
.run-lock-detail { font-size: 12px; }
</style>
