<template>
  <div class="screener-page">
    <n-card title="选股与市场">
      <n-form :model="form" label-placement="left" :label-width="100">
        <n-grid :cols="4" :x-gap="16" :y-gap="16" responsive="screen">
          <n-grid-item>
            <n-form-item label="PE 上限">
              <n-input-number v-model:value="form.peMax" placeholder="30" :min="0" style="width:100%" />
            </n-form-item>
          </n-grid-item>
          <n-grid-item>
            <n-form-item label="PB 上限">
              <n-input-number v-model:value="form.pbMax" placeholder="3" :min="0" style="width:100%" />
            </n-form-item>
          </n-grid-item>
          <n-grid-item>
            <n-form-item label="ROE 下限 (%)">
              <n-input-number v-model:value="form.roeMin" placeholder="10" style="width:100%" />
            </n-form-item>
          </n-grid-item>
          <n-grid-item>
            <n-form-item label="ROA 下限 (%)">
              <n-input-number v-model:value="form.roaMin" placeholder="5" style="width:100%" />
            </n-form-item>
          </n-grid-item>
          <n-grid-item>
            <n-form-item label="毛利率 下限 (%)">
              <n-input-number v-model:value="form.grossMarginMin" placeholder="30" style="width:100%" />
            </n-form-item>
          </n-grid-item>
          <n-grid-item>
            <n-form-item label="净利率 下限 (%)">
              <n-input-number v-model:value="form.netMarginMin" placeholder="10" style="width:100%" />
            </n-form-item>
          </n-grid-item>
          <n-grid-item>
            <n-form-item label="市值 下限 (亿)">
              <n-input-number v-model:value="form.marketCapMin" placeholder="100" :min="0" style="width:100%" />
            </n-form-item>
          </n-grid-item>
          <n-grid-item>
            <n-form-item label="最多返回">
              <n-select v-model:value="form.limit" :options="limitOptions" style="width:100%" />
            </n-form-item>
          </n-grid-item>
        </n-grid>
        <n-space justify="end" style="margin-top: 16px;">
          <n-button type="primary" :loading="loading" @click="runScreen">🔍 开始选股</n-button>
          <n-button @click="resetForm">重置</n-button>
        </n-space>
      </n-form>
    </n-card>

    <!-- 市场读数：票池规模与指数。`null` 是「没读到」，不是 0（P4 读数四态）。 -->
    <n-card size="small" title="市场读数" data-testid="screener-readouts">
      <div class="readout-row">
        <div class="readout-block" data-testid="screener-stock-count">
          <span class="readout-label">票池规模</span>
          <span class="readout-value">{{ stockCountText }}</span>
          <span v-if="latestDateText" class="readout-sub">最新行情 {{ latestDateText }}</span>
        </div>
        <div class="readout-block" data-testid="screener-index">
          <span class="readout-label">指数</span>
          <template v-if="indexRows.length">
            <span
              v-for="idx in indexRows"
              :key="idx.code"
              class="readout-value"
              :data-testid="`screener-index-${idx.code}`"
            >
              {{ idx.name || idx.code }} {{ idx.close }}
              <span v-if="idx.pct !== null" :class="idx.pct >= 0 ? 'positive' : 'negative'">
                {{ idx.pct >= 0 ? '+' : '' }}{{ idx.pct.toFixed(2) }}%
              </span>
              <span v-else class="readout-sub">涨跌幅未读取</span>
            </span>
          </template>
          <span v-else class="readout-value">未读取</span>
        </div>
      </div>
    </n-card>

    <!-- 失败与空结果必须分开呈现：请求没成功时页面不许说「未找到符合条件的股票」
         —— 那是在替后端断言「确实没有命中」，而我们根本没拿到结论。 -->
    <n-alert v-if="failure" type="error" class="screen-error" data-testid="screen-error">
      <div class="screen-error-body">
        <span class="screen-error-text">选股请求失败：{{ failure }}</span>
        <n-button size="small" :loading="loading" data-testid="screen-retry" @click="runScreen">重试</n-button>
      </div>
    </n-alert>

    <n-card v-if="results.results.length" title="选股结果" class="results-card">
      <template #header-extra>
        <n-tag type="success" round :bordered="false">找到 {{ results.count }} 只股票</n-tag>
      </template>
      <n-data-table
        :columns="columns"
        :data="tableData"
        :pagination="{ pageSize: 20 }"
        size="small"
        striped
        bordered
      />
    </n-card>

    <n-empty
      v-else-if="!loading && hasSearched && !failure"
      description="未找到符合条件的股票"
      class="empty-state"
      data-testid="screen-empty"
    />

    <!-- 失败态上方已有错误条，这里不再叠一句「设置筛选条件」把失败说成没查过。 -->
    <n-empty v-else-if="!failure" description="设置筛选条件后开始选股" class="empty-state" />

    <n-modal
      v-model:show="quoteOpen"
      preset="card"
      style="width: 640px"
      :title="`行情 · ${quoteSymbol}`"
      data-testid="screener-quote-modal"
    >
      <n-alert v-if="quoteError" type="error" data-testid="screener-quote-error">
        {{ quoteError }}
      </n-alert>
      <table
        v-else-if="quoteRows && quoteRows.length"
        class="quote-table"
        data-testid="screener-quote-table"
      >
        <thead>
          <tr>
            <th>交易日</th>
            <th>收盘</th>
            <th>成交量</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(p, i) in quoteRows.slice(0, 20)" :key="`${p.trade_date || p.date}-${i}`">
            <td>{{ p.trade_date || p.date || '—' }}</td>
            <td>{{ p.close ?? '未读取' }}</td>
            <td>{{ p.volume ?? '未读取' }}</td>
          </tr>
        </tbody>
      </table>
      <n-empty v-else description="读取中或窗口内没有行情记录（没有数据不等于 0）" />
    </n-modal>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, h } from 'vue'
import { useRouter } from 'vue-router'
import {
  NAlert, NCard, NForm, NFormItem, NInputNumber, NSelect, NButton,
  NDataTable, NEmpty, NTag, NSpace, NGrid, NGridItem, NModal, useMessage,
} from 'naive-ui'
import { getMarketIndex, getStockCount, screenStocks } from '@/api/market'
import { getOHLCV, type OHLCVDataPoint } from '@/api/backtest'
import { apiMessage } from '@/utils/apiMessage'
import { readingState } from '@/utils/format'
import { useRefreshKey } from '@/composables/useRefreshKey'
import type { MarketIndex, ScreenResultItem, StockCount } from '@/types/api'

const router = useRouter()
const message = useMessage()
const loading = ref(false)
const hasSearched = ref(false)
/** 请求失败的原因。与「查到了但 0 条」互斥：前者说明我们没有结论，后者才是一条结论。 */
const failure = ref<string | null>(null)

// ── 市场读数（票池 / 指数）：读不到就写「未读取」，不拿 0 冒充 ──────────
const stockCount = ref<StockCount | null>(null)
const stockCountFailed = ref(false)
const indexRows = ref<MarketIndex[]>([])

const stockCountText = computed(() => {
  if (stockCountFailed.value || !stockCount.value) return '未读取'
  // count 类型写的是 number，但契约允许 null（DATA-02）；null 与 0 必须分开说。
  return readingState(stockCount.value.count) === 'value' ? `${stockCount.value.count} 只` : '未读取'
})
const latestDateText = computed(() => stockCount.value?.latest_date ?? '')

async function loadReadouts() {
  const [countRes, indexRes] = await Promise.allSettled([getStockCount(), getMarketIndex()])
  if (countRes.status === 'fulfilled') stockCount.value = countRes.value
  else stockCountFailed.value = true
  if (indexRes.status === 'fulfilled') indexRows.value = indexRes.value.indices ?? []
}

// ── 行内动作：看行情（只读回读） / 去回测（预填 stock）────────────────
const quoteOpen = ref(false)
const quoteSymbol = ref('')
const quoteRows = ref<OHLCVDataPoint[] | null>(null)
const quoteError = ref('')

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10)
}

async function openQuote(symbol: string) {
  quoteOpen.value = true
  quoteSymbol.value = symbol
  quoteRows.value = null
  quoteError.value = ''
  try {
    const end = new Date()
    const start = new Date()
    start.setMonth(start.getMonth() - 3)
    const res = await getOHLCV(symbol, isoDate(start), isoDate(end))
    quoteRows.value = res.ohlcv ?? res.data ?? []
  } catch (e: unknown) {
    quoteError.value = apiMessage(e, '行情读取失败')
  }
}

function goBacktest(code: string) {
  router.push({ name: 'backtest', query: { stock: code } })
}

const form = reactive({
  peMax: null as number | null,
  pbMax: null as number | null,
  roeMin: null as number | null,
  roaMin: null as number | null,
  grossMarginMin: null as number | null,
  netMarginMin: null as number | null,
  marketCapMin: null as number | null,
  limit: 50,
})

const results = ref<{ count: number; results: ScreenResultItem[] }>({ count: 0, results: [] })

const limitOptions = [
  { label: '10 只', value: 10 },
  { label: '20 只', value: 20 },
  { label: '50 只', value: 50 },
  { label: '100 只', value: 100 },
]

const columns = [
  { title: '#', key: 'index', width: 50, render: (_row: unknown, i: number) => i + 1 },
  { title: '股票代码', key: 'ts_code', width: 120 },
  { title: 'PE (TTM)', key: 'pe', width: 90 },
  { title: 'PB', key: 'pb', width: 80 },
  { title: 'ROE (%)', key: 'roe', width: 90 },
  { title: 'ROA (%)', key: 'roa', width: 90 },
  { title: '毛利率 (%)', key: 'gross_margin', width: 100 },
  { title: '净利率 (%)', key: 'net_margin', width: 100 },
  { title: '市值(亿)', key: 'market_cap', width: 100 },
  {
    title: '操作',
    key: 'actions',
    width: 150,
    render: (row: ScreenResultItem) =>
      h(NSpace, { size: 6 }, {
        default: () => [
          h(NButton, { size: 'tiny', secondary: true, onClick: () => openQuote(row.ts_code) }, {
            default: () => '看行情',
          }),
          h(NButton, { size: 'tiny', type: 'primary', onClick: () => goBacktest(row.ts_code) }, {
            default: () => '去回测',
          }),
        ],
      }),
  },
]

const tableData = computed(() =>
  results.value.results.map((row, i) => ({ index: i + 1, ...row }))
)

async function runScreen() {
  loading.value = true
  hasSearched.value = true
  failure.value = null
  try {
    const params: Record<string, number> = {}
    if (form.peMax != null) params.pe_max = form.peMax
    if (form.pbMax != null) params.pb_max = form.pbMax
    if (form.roeMin != null) params.roe_min = form.roeMin
    if (form.roaMin != null) params.roa_min = form.roaMin
    if (form.grossMarginMin != null) params.gross_margin_min = form.grossMarginMin
    if (form.netMarginMin != null) params.net_margin_min = form.netMarginMin
    if (form.marketCapMin != null) params.market_cap_min = form.marketCapMin
    params.limit = form.limit

    const res = await screenStocks(params)
    results.value = res
    message.success(`找到 ${res.count} 只股票`)
  } catch (e: unknown) {
    // 失败要把「上一次的结果」一起清掉：留着旧表格 + 一条错误条，读者会以为
    // 屏幕上这些行就是这次筛选的结果。
    results.value = { count: 0, results: [] }
    failure.value = apiMessage(e, '请求没有成功')
  } finally {
    loading.value = false
  }
}

function resetForm() {
  Object.assign(form, { peMax: null, pbMax: null, roeMin: null, roaMin: null, grossMarginMin: null, netMarginMin: null, marketCapMin: null, limit: 50 })
  results.value = { count: 0, results: [] }
  hasSearched.value = false
  failure.value = null
}

onMounted(loadReadouts)

// `R` 只重拉市场读数。选股本身是 POST（/api/screen），不挂快捷键 ——
// 按一下 R 就重跑一遍筛选会是「用快捷键触发写操作」。
useRefreshKey(() => {
  void loadReadouts()
})
</script>

<style scoped>
.screener-page { max-width: 1400px; margin: 0 auto; display: flex; flex-direction: column; gap: 20px; }
.empty-state { padding: 60px 0; }
.results-card { min-height: 300px; }
.screen-error-body { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
.readout-row { display: flex; gap: 32px; flex-wrap: wrap; }
.readout-block { display: flex; flex-direction: column; gap: 4px; min-width: 180px; }
.readout-label { font-size: 12px; color: var(--q-text3); }
.readout-value { font-size: 16px; color: var(--q-text); font-variant-numeric: tabular-nums; }
.readout-sub { font-size: 11px; color: var(--q-text3); }
.positive { color: var(--q-success); }
.negative { color: var(--q-danger); }
.quote-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.quote-table th,
.quote-table td { text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--q-border); }
</style>
