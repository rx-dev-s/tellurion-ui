<template>
  <div class="wf-batch-page" data-testid="walkforward-batch-page">
    <n-page-header
      title="走向与批量"
      subtitle="走向验证 · 批量回测（POST /api/walkforward · /api/batch，4 条）"
    />

    <n-tabs type="line" animated data-testid="wf-batch-tabs">
      <!-- ── Walk-forward ───────────────────────────────────── -->
      <n-tab-pane name="walkforward" tab="走向验证">
        <n-card title="滚动分段回测（纯计算，不落库）" embedded>
          <n-alert type="default" :bordered="false" class="hint">
            REV-20：train / test 两段用「同一策略、同一参数」各跑一段，报告是
            「分时段稳健性概览」，不是参数优化的过拟合度量。
          </n-alert>
          <n-grid :cols="3" :x-gap="12">
            <n-gi>
              <n-form-item label="策略">
                <n-input v-model:value="wf.strategy" placeholder="ma_cross" data-testid="wf-strategy" />
              </n-form-item>
            </n-gi>
            <n-gi>
              <n-form-item label="股票池（逗号分隔）">
                <n-input v-model:value="wf.pool" placeholder="600000,000001" data-testid="wf-pool" />
              </n-form-item>
            </n-gi>
            <n-gi>
              <n-form-item label="初始资金">
                <n-input-number v-model:value="wf.capital" :min="0" class="full" />
              </n-form-item>
            </n-gi>
            <n-gi>
              <n-form-item label="开始日期">
                <n-input v-model:value="wf.start" placeholder="2022-01-01" data-testid="wf-start" />
              </n-form-item>
            </n-gi>
            <n-gi>
              <n-form-item label="结束日期">
                <n-input v-model:value="wf.end" placeholder="2025-12-31" data-testid="wf-end" />
              </n-form-item>
            </n-gi>
            <n-gi>
              <n-form-item label="无风险利率">
                <n-input-number v-model:value="wf.riskFree" :step="0.001" class="full" />
              </n-form-item>
            </n-gi>
            <n-gi>
              <n-form-item label="Train（交易日）">
                <n-input-number v-model:value="wf.trainDays" :min="1" class="full" />
              </n-form-item>
            </n-gi>
            <n-gi>
              <n-form-item label="Test（交易日）">
                <n-input-number v-model:value="wf.testDays" :min="1" class="full" />
              </n-form-item>
            </n-gi>
            <n-gi>
              <n-form-item label="Step（交易日）">
                <n-input-number v-model:value="wf.stepDays" :min="1" class="full" />
              </n-form-item>
            </n-gi>
            <n-gi>
              <n-form-item label="Purge（交易日，必填）">
                <n-input-number
                  v-model:value="wf.purgeDays"
                  :min="0"
                  :precision="0"
                  class="full"
                  placeholder="训练段尾部切除"
                  data-testid="wf-purge-days"
                />
              </n-form-item>
            </n-gi>
            <n-gi>
              <n-form-item label="Embargo（交易日，必填）">
                <n-input-number
                  v-model:value="wf.embargoDays"
                  :min="0"
                  :precision="0"
                  class="full"
                  placeholder="训练与测试之间额外空出"
                  data-testid="wf-embargo-days"
                />
              </n-form-item>
            </n-gi>
          </n-grid>
          <n-alert type="default" :bordered="false" class="hint" data-testid="wf-band-hint">
            隔离带必须由你显式给出，页面不代填默认值：purge + embargo 合计需 ≥1 个交易日。
            后端对「缺字段 / 两项皆 0 / 负数」直接回 400 且不产出报告 —— gap=0 的滚动前向报告
            不能作为样本外证据。
          </n-alert>
          <n-space>
            <n-button type="primary" :loading="wfRunning" data-testid="wf-run" @click="handleWalkForward">
              运行
            </n-button>
            <span v-if="wfError" class="error-text" data-testid="wf-error">{{ wfError }}</span>
          </n-space>
          <div v-if="wfReport" class="report" data-testid="wf-report">
            <!-- 先给「能不能当样本外证据」的结论，再谈指标：oos_valid=false 的报告
                 指标再好看也只是稳健性参考。 -->
            <n-alert
              v-if="!wfReport.leakage_control"
              type="warning"
              title="本次运行没有自证块"
              :bordered="false"
              data-testid="wf-leakage-missing"
            >
              响应里没有 <code>leakage_control</code>：隔离带与测试窗锁都无法自证，
              本报告不得作为样本外证据。
            </n-alert>
            <template v-else>
              <n-alert
                v-if="!isLockedEvidence(wfReport.leakage_control)"
                type="error"
                title="本次不是有效样本外证据"
                data-testid="wf-leakage-invalid"
              >
                <div>
                  oos_valid = {{ wfReport.leakage_control.oos_valid }}，oos_status =
                  {{ wfReport.leakage_control.oos_status }}。只有
                  oos_status=locked 且 oos_valid=true 的报告才能当作样本外证据。
                </div>
                <ul v-if="wfReport.leakage_control.warnings?.length" class="leakage-warnings">
                  <li v-for="w in wfReport.leakage_control.warnings" :key="w">{{ w }}</li>
                </ul>
              </n-alert>
              <n-alert
                v-else
                type="success"
                :bordered="false"
                data-testid="wf-leakage-valid"
              >
                样本外证据：测试窗已锁定（oos_status=locked，oos_valid=true），隔离带已生效。
              </n-alert>
              <div class="leakage-grid" data-testid="wf-leakage">
                <div class="leakage-row">
                  <span class="leakage-label">隔离带</span>
                  <span class="leakage-value" data-testid="wf-leakage-band">
                    purge {{ wfReport.leakage_control.purge_embargo.purge_days }} /
                    embargo {{ wfReport.leakage_control.purge_embargo.embargo_days }} /
                    gap {{ wfReport.leakage_control.purge_embargo.gap_days }} 个交易日 ·
                    来源 {{ wfReport.leakage_control.purge_embargo.source }}
                  </span>
                </div>
                <div class="leakage-row">
                  <span class="leakage-label">测试窗锁</span>
                  <span class="leakage-value" data-testid="wf-leakage-lock">
                    {{ lockText(wfReport.leakage_control) }}
                  </span>
                </div>
                <div v-if="wfReport.leakage_control.test_window_lock.digest" class="leakage-row">
                  <span class="leakage-label">锁 Digest</span>
                  <span class="leakage-value leakage-digest" data-testid="wf-leakage-digest">
                    {{ wfReport.leakage_control.test_window_lock.digest }}
                  </span>
                </div>
              </div>
            </template>
            <n-alert
              v-if="wfReport.undefined_metrics?.length"
              type="warning"
              :bordered="false"
              data-testid="wf-undefined"
            >
              以下指标未定义（不是 0）：{{ undefinedMetricText(wfReport.undefined_metrics) }}
            </n-alert>
            <n-grid :cols="5" :x-gap="12">
              <n-gi><n-statistic label="平均 test Sharpe" :value="stat(wfReport.avg_test_sharpe)" :precision="3" /></n-gi>
              <n-gi><n-statistic label="平均 test 收益" :value="stat(wfReport.avg_test_return)" :precision="4" /></n-gi>
              <n-gi><n-statistic label="平均最大回撤" :value="stat(wfReport.avg_test_max_drawdown)" :precision="4" /></n-gi>
              <n-gi><n-statistic label="通过率" :value="stat(wfReport.pass_rate)" :precision="3" /></n-gi>
              <n-gi>
                <n-statistic label="整体">
                  <n-tag :type="wfReport.overall_pass ? 'success' : 'warning'" size="small">
                    {{ wfReport.overall_pass ? 'PASS' : '未通过' }}
                  </n-tag>
                </n-statistic>
              </n-gi>
            </n-grid>
            <n-empty v-if="wfReport.windows.length === 0" description="没有可评估的窗口" />
            <n-data-table
              v-else
              size="small"
              :columns="windowColumns"
              :data="wfReport.windows"
              :row-key="(row: WalkForwardWindow) => String(row.window_index)"
              :pagination="false"
              :scroll-x="900"
            />
          </div>
        </n-card>
      </n-tab-pane>

      <!-- ── 批量回测 ───────────────────────────────────────── -->
      <n-tab-pane name="batch" tab="批量回测">
        <n-card title="同步批量（并发 ≤16、任务 ≤100）" embedded>
          <n-grid :cols="3" :x-gap="12">
            <n-gi>
              <n-form-item label="并发">
                <n-input-number v-model:value="batch.concurrency" :min="1" :max="16" class="full" />
              </n-form-item>
            </n-gi>
            <n-gi>
              <n-form-item label="同时跑 walk-forward">
                <n-switch v-model:value="batch.runWF" data-testid="batch-runwf" />
              </n-form-item>
            </n-gi>
            <n-gi>
              <n-form-item label="WF train / test / step">
                <n-space>
                  <n-input-number v-model:value="batch.wfTrain" :min="1" style="width: 80px" />
                  <n-input-number v-model:value="batch.wfTest" :min="1" style="width: 80px" />
                  <n-input-number v-model:value="batch.wfStep" :min="1" style="width: 80px" />
                </n-space>
              </n-form-item>
            </n-gi>
            <n-gi v-if="batch.runWF">
              <n-form-item label="WF purge / embargo（必填）">
                <n-space>
                  <n-input-number
                    v-model:value="batch.wfPurge"
                    :min="0"
                    :precision="0"
                    placeholder="purge"
                    style="width: 80px"
                    data-testid="batch-wf-purge"
                  />
                  <n-input-number
                    v-model:value="batch.wfEmbargo"
                    :min="0"
                    :precision="0"
                    placeholder="embargo"
                    style="width: 80px"
                    data-testid="batch-wf-embargo"
                  />
                </n-space>
              </n-form-item>
            </n-gi>
          </n-grid>
          <n-alert
            v-if="batch.runWF"
            type="default"
            :bordered="false"
            class="hint"
            data-testid="batch-band-hint"
          >
            隔离带不代填默认值：purge + embargo 合计需 ≥1 个交易日，缺配置后端整批 400。
            批量侧不签发测试窗锁，其 walk-forward 只作稳健性参考，不是样本外证据。
          </n-alert>
          <n-form-item label="tasks（JSON 数组；字段见 BatchTask）">
            <n-input
              v-model:value="batch.tasksText"
              type="textarea"
              :autosize="{ minRows: 6, maxRows: 16 }"
              data-testid="batch-tasks"
            />
          </n-form-item>
          <n-space>
            <n-button type="primary" :loading="batchRunning" data-testid="batch-run" @click="handleBatch">
              运行
            </n-button>
            <n-button :loading="batchLoading" @click="handleLoadBatch">按 batch_id 读取</n-button>
            <n-input v-model:value="batchId" placeholder="batch_id" style="width: 240px" data-testid="batch-id" />
            <span v-if="batchError" class="error-text" data-testid="batch-error">{{ batchError }}</span>
          </n-space>
          <div v-if="batchReport" class="report" data-testid="batch-report">
            <n-space align="center">
              <n-tag size="small" type="info">{{ batchReport.batch_id }}</n-tag>
              <n-tag size="small">{{ batchReport.status }}</n-tag>
              <n-button size="small" data-testid="batch-export" @click="handleExport">
                下载 json
              </n-button>
            </n-space>
            <n-alert
              v-if="batchLeakageWarnings.length"
              type="error"
              title="本批 walk-forward 不是有效样本外证据"
              data-testid="batch-leakage-invalid"
            >
              <ul class="leakage-warnings">
                <li v-for="w in batchLeakageWarnings" :key="w">{{ w }}</li>
              </ul>
            </n-alert>
            <n-grid v-if="batchReport.summary" :cols="5" :x-gap="12" class="report-stats">
              <n-gi><n-statistic label="任务" :value="batchReport.summary.total_tasks" /></n-gi>
              <n-gi><n-statistic label="成功" :value="batchReport.summary.success_count" /></n-gi>
              <n-gi><n-statistic label="失败" :value="batchReport.summary.fail_count" /></n-gi>
              <n-gi><n-statistic label="平均 Sharpe" :value="batchReport.summary.avg_sharpe" :precision="3" /></n-gi>
              <n-gi><n-statistic label="最佳任务" :value="batchReport.summary.best_task_id || '—'" /></n-gi>
            </n-grid>
            <n-data-table
              size="small"
              :columns="batchColumns"
              :data="batchReport.results"
              :row-key="(row: BatchResult) => row.task_id"
              :pagination="{ pageSize: 10 }"
              :scroll-x="860"
            />
          </div>
        </n-card>
      </n-tab-pane>
    </n-tabs>
  </div>
</template>

<script setup lang="ts">
import { computed, h, reactive, ref } from 'vue'
import type { DataTableColumns } from 'naive-ui'
import {
  NAlert,
  NButton,
  NCard,
  NDataTable,
  NEmpty,
  NFormItem,
  NGi,
  NGrid,
  NInput,
  NInputNumber,
  NPageHeader,
  NSpace,
  NStatistic,
  NSwitch,
  NTabPane,
  NTabs,
  NTag,
} from 'naive-ui'
import { getAccessToken } from '@/api/authToken'
import {
  batchExportUrl,
  getBatchReport,
  runBatch,
  runWalkForward,
  type BatchReport,
  type BatchResult,
  type BatchTask,
  type LeakageControl,
  type PurgeEmbargoSpec,
  type UndefinedMetric,
  type WalkForwardReport,
  type WalkForwardWindow,
} from '@/api/walkforward'

// ── walk-forward ───────────────────────────────────────────────────
const wf = reactive({
  strategy: 'ma_cross',
  pool: '600000,000001',
  start: '2022-01-01',
  end: '2025-12-31',
  capital: 1_000_000,
  riskFree: 0.02,
  trainDays: 250 as number | null,
  testDays: 60 as number | null,
  stepDays: 60 as number | null,
  // 隔离带必须由用户显式给出：null = 没填。**不设静默默认值** —— 后端对
  // 缺字段 / 两项皆 0 直接 400，代填一个数字等于替用户决定「隔离多少」。
  purgeDays: null as number | null,
  embargoDays: null as number | null,
})
const wfRunning = ref(false)
const wfError = ref('')
const wfReport = ref<WalkForwardReport | null>(null)

/**
 * 把表单里的隔离带收成请求体，或给出拦截原因。
 *
 * 与后端 `PurgeEmbargoSpec.Validate()` 同口径：非负整数、合计 ≥1；额外多一条
 * 「没填」—— 后端只会说「缺字段」，这里要把「为什么不能留空」讲给用户听。
 */
function resolveBand(
  purgeDays: number | null,
  embargoDays: number | null,
): { band: PurgeEmbargoSpec; error: '' } | { band: null; error: string } {
  if (purgeDays === null || embargoDays === null) {
    return {
      band: null,
      error:
        '隔离带必填：请填写 Purge 与 Embargo 天数（交易日）。' +
        '没有隔离带的 walk-forward 报告不能作为样本外证据，后端会直接回 400。',
    }
  }
  if (!Number.isInteger(purgeDays) || !Number.isInteger(embargoDays) || purgeDays < 0 || embargoDays < 0) {
    return { band: null, error: '隔离带必须是 ≥0 的整数（交易日）' }
  }
  if (purgeDays + embargoDays < 1) {
    return {
      band: null,
      error:
        '隔离带 purge 与 embargo 合计需 ≥1 个交易日：两项皆 0 等于没有隔离带，' +
        '后端会回 400 且不产出报告。',
    }
  }
  return { band: { purge_days: purgeDays, embargo_days: embargoDays }, error: '' }
}

async function handleWalkForward() {
  wfError.value = ''
  const pool = wf.pool
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  if (!wf.strategy.trim() || pool.length === 0) {
    wfError.value = '策略与股票池必填'
    return
  }
  const { band, error } = resolveBand(wf.purgeDays, wf.embargoDays)
  if (!band) {
    wfError.value = error
    return
  }
  // 切窗参数与后端同口径：null = 没填，不替用户代填默认值。
  if (wf.trainDays === null || wf.testDays === null || wf.stepDays === null) {
    wfError.value = 'Train / Test / Step 必须填写正整数（交易日）'
    return
  }
  wfRunning.value = true
  try {
    wfReport.value = await runWalkForward({
      strategy: wf.strategy.trim(),
      stock_pool: pool,
      start_date: wf.start.trim(),
      end_date: wf.end.trim(),
      initial_capital: wf.capital,
      risk_free_rate: wf.riskFree,
      walk_forward_params: {
        train_days: wf.trainDays,
        test_days: wf.testDays,
        step_days: wf.stepDays,
        // min_train_days 省略 = 引擎按 train_days/2 取；显式 0 会被后端 400，
        // 所以这里刻意不发这个键（旧代码发 MinTrainDays: 0 是错的）。
      },
      purge_embargo: band,
    })
  } catch (e) {
    wfReport.value = null
    wfError.value = `运行失败：${errText(e)}`
  } finally {
    wfRunning.value = false
  }
}

const windowColumns: DataTableColumns<WalkForwardWindow> = [
  { title: '#', key: 'window_index', width: 50 },
  {
    title: 'train',
    key: 'train_start',
    width: 180,
    render: (row) => `${row.train_start} → ${row.train_end}`,
  },
  {
    title: 'test',
    key: 'test_start',
    width: 180,
    render: (row) => `${row.test_start} → ${row.test_end}`,
  },
  { title: 'train Sharpe', key: 'train_sharpe', width: 110, render: (row) => fmt(row.train_sharpe) },
  { title: 'test Sharpe', key: 'test_sharpe', width: 110, render: (row) => fmt(row.test_sharpe) },
  { title: 'test 收益', key: 'test_return', width: 100, render: (row) => fmt(row.test_return) },
  { title: 'test 回撤', key: 'test_max_drawdown', width: 100, render: (row) => fmt(row.test_max_drawdown) },
  { title: 'OOS/train', key: 'oos_vs_train', width: 100, render: (row) => fmt(row.oos_vs_train) },
]

// ── batch ──────────────────────────────────────────────────────────
const batch = reactive({
  concurrency: 4,
  runWF: false,
  wfTrain: 252,
  wfTest: 63,
  wfStep: 63,
  // 同 walk-forward：只开 run_walk_forward 时才要求，且不代填默认值。
  wfPurge: null as number | null,
  wfEmbargo: null as number | null,
  tasksText: JSON.stringify(
    [
      {
        id: 't1',
        strategy: 'ma_cross',
        stock_pool: ['600000', '000001'],
        start_date: '2022-01-01',
        end_date: '2025-12-31',
        capital: 1_000_000,
      },
    ],
    null,
    2,
  ),
})
const batchRunning = ref(false)
const batchLoading = ref(false)
const batchError = ref('')
const batchReport = ref<BatchReport | null>(null)
const batchId = ref('')

async function handleBatch() {
  batchError.value = ''
  let tasks: BatchTask[]
  try {
    tasks = JSON.parse(batch.tasksText)
  } catch (e) {
    batchError.value = `tasks JSON 解析失败：${errText(e)}`
    return
  }
  if (!Array.isArray(tasks) || tasks.length === 0) {
    batchError.value = 'tasks 必须是非空数组'
    return
  }
  if (tasks.length > 100) {
    batchError.value = 'tasks 超过 100 个（后端上限）'
    return
  }
  // run_walk_forward=true 时隔离带是硬前置：缺了整批 400，所以先在本地拦下。
  let band: PurgeEmbargoSpec | null = null
  if (batch.runWF) {
    const resolved = resolveBand(batch.wfPurge, batch.wfEmbargo)
    if (!resolved.band) {
      batchError.value = resolved.error
      return
    }
    band = resolved.band
  }
  batchRunning.value = true
  try {
    batchReport.value = await runBatch({
      tasks,
      config: {
        concurrency: batch.concurrency,
        run_walk_forward: batch.runWF,
        wf_train_days: batch.wfTrain,
        wf_test_days: batch.wfTest,
        wf_step_days: batch.wfStep,
        ...(band ? { wf_purge_days: band.purge_days, wf_embargo_days: band.embargo_days } : {}),
      },
    })
    batchId.value = batchReport.value.batch_id
  } catch (e) {
    batchReport.value = null
    batchError.value = `运行失败：${errText(e)}`
  } finally {
    batchRunning.value = false
  }
}

async function handleLoadBatch() {
  if (!batchId.value.trim()) {
    batchError.value = '请填写 batch_id'
    return
  }
  batchLoading.value = true
  batchError.value = ''
  try {
    batchReport.value = await getBatchReport(batchId.value.trim())
  } catch (e) {
    batchReport.value = null
    batchError.value = `读取失败：${errText(e)}`
  } finally {
    batchLoading.value = false
  }
}

/**
 * 走 export 端点的 json 分支。不能直接用 `<a href>`：鉴权开启时
 * 浏览器导航不带 Authorization 头，会 401。这里带 token 取回 Blob。
 */
async function handleExport() {
  if (!batchReport.value) return
  try {
    const token = getAccessToken()
    const res = await fetch(batchExportUrl(batchReport.value.batch_id), {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `batch_${batchReport.value.batch_id}.json`
    a.click()
    URL.revokeObjectURL(url)
  } catch (e) {
    batchError.value = `导出失败：${errText(e)}`
  }
}

const batchColumns: DataTableColumns<BatchResult> = [
  { title: '任务', key: 'task_id', width: 100 },
  { title: '策略', key: 'strategy', width: 120 },
  {
    title: '状态',
    key: 'status',
    width: 100,
    render: (row) =>
      h(
        NTag,
        { size: 'small', type: row.status === 'success' ? 'success' : 'error' },
        { default: () => row.status },
      ),
  },
  { title: '耗时(ms)', key: 'duration_ms', width: 100 },
  {
    title: 'Sharpe',
    key: 'sharpe',
    width: 90,
    render: (row) => fmt(row.result?.sharpe_ratio),
  },
  {
    title: '年化',
    key: 'annual',
    width: 90,
    render: (row) => fmt(row.result?.annual_return),
  },
  { title: '评级', key: 'grade', width: 80, render: (row) => row.score?.grade ?? '—' },
  {
    title: '样本外',
    key: 'oos_evidence',
    width: 130,
    render: (row) => {
      if (!row.walk_forward) return '—'
      const lc = row.leakage_control
      if (!lc) return h(NTag, { size: 'small', type: 'warning' }, { default: () => '未自证' })
      return isLockedEvidence(lc)
        ? h(NTag, { size: 'small', type: 'success' }, { default: () => '有效（已锁定）' })
        : h(NTag, { size: 'small', type: 'error' }, { default: () => '不是样本外证据' })
    },
  },
  { title: '错误', key: 'error', ellipsis: { tooltip: true }, render: (row) => row.error || '—' },
]

/**
 * 样本外结论是否立得住：`oos_valid` 与 `oos_status` 必须**同时**成立。
 * 只看其中一个会把「批量侧 unlocked」或「gap=0 却自称 valid」读成有效证据。
 */
function isLockedEvidence(control: LeakageControl): boolean {
  return control.oos_valid === true && control.oos_status === 'locked'
}

/** 锁的自述：未锁定时不显示 digest/折数（那几个字段本来就没有）。 */
function lockText(control: LeakageControl): string {
  const lock = control.test_window_lock
  if (!lock.locked) return '未锁定（本次没有测试窗锁）'
  const folds = lock.folds === undefined ? '折数未登记' : `${lock.folds} 折`
  const issuer = lock.issuer || '签发方未登记'
  const issuedAt = lock.issued_at || '签发时间未登记'
  return `已锁定 · ${folds} · ${issuer} · ${issuedAt}`
}

/**
 * 批量结果里「不是有效样本外证据」的逐条说明。
 *
 * 批量引擎不签发测试窗锁 ⇒ 恒 unlocked；这里据实列出来，而不是只在表里
 * 打一个不显眼的标签。
 */
const batchLeakageWarnings = computed<string[]>(() => {
  const out: string[] = []
  for (const row of batchReport.value?.results ?? []) {
    if (!row.walk_forward) continue
    const lc = row.leakage_control
    if (!lc) {
      out.push(`${row.task_id}：响应没有 leakage_control 自证块，不得作为样本外证据`)
      continue
    }
    if (isLockedEvidence(lc)) continue
    out.push(
      `${row.task_id}：oos_valid=${lc.oos_valid} / oos_status=${lc.oos_status}，不得作为样本外证据`,
    )
    for (const w of lc.warnings ?? []) out.push(`${row.task_id}：${w}`)
  }
  return out
})

/**
 * 未定义（null）与「没有这个值」（undefined）必须分开：前者是后端点名的
 * 「指标未定义」，后者是这一格本来就没有读数。
 */
function fmt(v: number | null | undefined): string {
  if (v === null) return '未定义'
  return v === undefined ? '—' : v.toFixed(4)
}

/** n-statistic 的 value 只收 number/string：未定义时显示文字而不是 0。 */
function stat(v: number | null): number | string {
  return v === null ? '未定义' : v
}

function undefinedMetricText(list: UndefinedMetric[] | undefined): string {
  return (list ?? []).map((m) => `${m.metric}（${m.reason}）`).join('；')
}

function errText(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}
</script>

<style scoped>
.wf-batch-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 16px;
}

.hint {
  margin-bottom: 12px;
}

.full {
  width: 100%;
}

.report {
  margin-top: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.report-stats {
  margin-top: 4px;
}

.leakage-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(360px, 1fr));
  gap: 4px 16px;
}

.leakage-row {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.leakage-label {
  font-size: 11px;
  color: var(--q-text3);
}

.leakage-value {
  font-size: 12px;
  color: var(--q-text);
  font-variant-numeric: tabular-nums;
}

/* Digest 是长指纹：允许换行，不截断成看不出是哪一把锁 */
.leakage-digest {
  font-family: var(--q-mono);
  font-size: 11px;
  word-break: break-all;
}

.leakage-warnings {
  margin: 4px 0 0;
  padding-left: 18px;
  font-size: 12px;
}

.error-text {
  color: var(--q-danger-text);
  font-size: 12px;
}
</style>
