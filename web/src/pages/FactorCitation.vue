<script setup lang="ts">
// 因子证据 —— 「已退役」入口 + **只读**历史（UI-B05-FACTOR-HISTORY-READONLY）。
//
// 2026-11-11 core 按 ADR-037 §5 / ADR-041 把 `GET /api/factors/:factor_name`
// 收回为 410 Gone，因子值改由 core 按需求值。产品裁决（2026-11-30，B-05）：
// **保留这个入口**，并让它只读地展示已有的因子分析历史（列表 / 分位收益 / IC）——
// 用户问「这个因子历史上算出来过什么」时有一条可见落点。
//
// 只读的边界（不许越）：
//   - 不发任何 `/api/factors/*` 请求（那条面已退役）；
//   - 不提供新建 / 启用（`POST /api/factor-analytics/compute` 是写面，
//     与「已退役」语义冲突，启用要走退役状态机另立单）；
//   - 没有数据就说「未登记」，不推导、不估算、不显示占位数值。
import { computed, onMounted, ref } from 'vue'
import { useRefreshKey } from '@/composables/useRefreshKey'
import { NAlert, NButton, NCard, NSelect, NSpace, NSpin, NText } from 'naive-ui'
import FactorCitation from '@/components/factor/FactorCitation.vue'
import {
  getFactorIC,
  getFactorReturns,
  listFactorAnalytics,
  type FactorAnalyticsSummary,
  type FactorICPoint,
  type FactorReturnPoint,
} from '@/api/factorAnalytics'

const summaries = ref<FactorAnalyticsSummary[]>([])
const selected = ref<string | null>(null)
const returns = ref<FactorReturnPoint[]>([])
const ic = ref<FactorICPoint[]>([])

const loadingList = ref(false)
const loadingSeries = ref(false)
const listError = ref('')
const seriesError = ref('')

const options = computed(() =>
  summaries.value.map((s) => ({
    label: `${s.factor_name}（观测 ${s.observations}）`,
    value: s.factor_name,
  })),
)
const hasHistory = computed(() => summaries.value.length > 0)
const showEmpty = computed(() => !loadingList.value && !listError.value && !hasHistory.value)

function errorText(prefix: string, e: unknown): string {
  const detail = e instanceof Error ? e.message : String(e)
  return `${prefix}：${detail}`
}

async function loadSeries(factor: string) {
  loadingSeries.value = true
  seriesError.value = ''
  try {
    const [returnsRes, icRes] = await Promise.all([getFactorReturns(factor), getFactorIC(factor)])
    returns.value = returnsRes.points
    ic.value = icRes.points
  } catch (e) {
    // 失败必须显式：清空两份数据后报错，绝不把上一份因子的数字留在屏上。
    returns.value = []
    ic.value = []
    seriesError.value = errorText('因子历史读取失败', e)
  } finally {
    loadingSeries.value = false
  }
}

async function loadList() {
  loadingList.value = true
  listError.value = ''
  try {
    const res = await listFactorAnalytics()
    summaries.value = res.factors
    selected.value = res.factors.length > 0 ? res.factors[0].factor_name : null
    if (selected.value) {
      await loadSeries(selected.value)
    } else {
      returns.value = []
      ic.value = []
    }
  } catch (e) {
    summaries.value = []
    selected.value = null
    returns.value = []
    ic.value = []
    listError.value = errorText('因子分析列表读取失败', e)
  } finally {
    loadingList.value = false
  }
}

function onSelect(factor: string) {
  selected.value = factor
  void loadSeries(factor)
}

function day(ts: string): string {
  return ts.slice(0, 10)
}

function pct(v: number): string {
  return `${(v * 100).toFixed(2)}%`
}

function fixed4(v: number): string {
  return v.toFixed(4)
}

onMounted(loadList)

// `R` 只重拉当前因子的历史（GET）；不重跑任何计算（写面已退役）。
useRefreshKey(() => {
  if (selected.value) void loadSeries(selected.value)
})
</script>

<template>
  <div class="factor-citation-page">
    <!-- UI-FACTOR-RESEARCH-LABEL：标题必须与侧栏/标签页同名（nav-labels.test.ts 逐字校验）。 -->
    <h1 class="page-title">因子证据（已退役）</h1>

    <NSpace vertical size="large">
      <FactorCitation />

      <NCard title="因子分析历史（只读）" embedded>
        <NSpace vertical>
          <NText depth="3">
            本页只读：可按因子查看已有分析结果，不提供新建或启用（启用需走退役状态机另立单）。
          </NText>

          <NAlert v-if="listError" type="error" data-testid="factor-history-error" :title="listError">
            <NSpace align="center">
              <span>没有读到历史数据，不代表「没有结论」—— 请重试。</span>
              <NButton size="small" data-testid="factor-history-retry" @click="loadList">重试</NButton>
            </NSpace>
          </NAlert>

          <NAlert v-else-if="showEmpty" type="info" data-testid="factor-history-empty">
            未登记：core 侧没有任何因子分析结果。本页不推导、不估算，也不会显示占位数值。
          </NAlert>

          <template v-else>
            <NSelect
              v-if="options.length > 0"
              :value="selected"
              :options="options"
              data-testid="factor-history-select"
              placeholder="选择因子"
              @update:value="onSelect"
            />

            <NAlert v-if="seriesError" type="error" data-testid="factor-series-error" :title="seriesError" />

            <NSpin :show="loadingSeries">
              <NSpace vertical>
                <div>
                  <h3 class="section-title">分位收益</h3>
                  <table v-if="returns.length > 0" class="data-table" data-testid="factor-returns-table">
                    <thead>
                      <tr>
                        <th>交易日</th>
                        <th>分位</th>
                        <th>平均收益</th>
                        <th>累计收益</th>
                        <th>Top − Bot</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr v-for="p in returns" :key="`${p.trade_date}-${p.quintile}`">
                        <td>{{ day(p.trade_date) }}</td>
                        <td>Q{{ p.quintile }}</td>
                        <td>{{ pct(p.avg_return) }}</td>
                        <td>{{ pct(p.cumulative_return) }}</td>
                        <td>{{ pct(p.top_minus_bot) }}</td>
                      </tr>
                    </tbody>
                  </table>
                  <NText v-else depth="3">该窗口内没有分位收益记录。</NText>
                </div>

                <div>
                  <h3 class="section-title">IC</h3>
                  <table v-if="ic.length > 0" class="data-table" data-testid="factor-ic-table">
                    <thead>
                      <tr>
                        <th>交易日</th>
                        <th>IC</th>
                        <th>p 值</th>
                        <th>Top IC</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr v-for="p in ic" :key="`${p.trade_date}-${p.id}`">
                        <td>{{ day(p.trade_date) }}</td>
                        <td>{{ fixed4(p.ic) }}</td>
                        <td>{{ fixed4(p.p_value) }}</td>
                        <td>{{ fixed4(p.top_ic) }}</td>
                      </tr>
                    </tbody>
                  </table>
                  <NText v-else depth="3">该窗口内没有 IC 记录。</NText>
                </div>
              </NSpace>
            </NSpin>
          </template>
        </NSpace>
      </NCard>
    </NSpace>
  </div>
</template>

<style scoped>
.factor-citation-page {
  padding: 24px;
  max-width: 1200px;
  margin: 0 auto;
}

.page-title {
  margin: 0 0 16px;
  font-size: 20px;
  font-weight: 600;
}

.section-title {
  margin: 0 0 8px;
  font-size: 14px;
  font-weight: 600;
}

.data-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}

.data-table th,
.data-table td {
  border-bottom: 1px solid var(--n-border-color, #efefef);
  padding: 6px 8px;
  text-align: left;
}
</style>
