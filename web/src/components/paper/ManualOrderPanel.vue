<template>
  <n-card title="手动下单（纸面 / Mock）" embedded data-testid="manual-order-panel">
    <!--
      提交前就告知：这条路径只判硬边界，其余门是「未评估」。
      依据是 core 的现行口径（ADR-046 修订 2026-12-01 §5 + GatePreset）：
      手工单 `manual_order` 的适用集只有边界（bounds）真判；新鲜度 / 熔断 /
      冷静期 / 换手 / 流动性 五道因缺触发源或取数口而 `not_evaluated`，
      逐条原因以响应里的 `risk_chain.gates[].reason` 为准，不在前端推断。
    -->
    <n-alert
      type="warning"
      :bordered="false"
      class="preflight"
      data-testid="manual-order-preflight"
    >
      按 core 现行口径：手工单（<code>manual_order</code>）只有<strong>硬边界</strong>会真判；
      新鲜度 / 熔断 / 冷静期 / 换手 / 流动性 五道为「未评估」（缺触发源或取数口，
      不是默认通过）。实际结论以响应里的 <code>risk_chain</code> 为准；补触发源的前置单是
      <code>CORE-V2-W5-V42-MANUAL-ORDER-SOURCES</code>。
    </n-alert>

    <div class="order-form">
      <n-form-item label="标的" :show-feedback="false">
        <n-input
          v-model:value="form.symbol"
          placeholder="如 600000.SH"
          data-testid="manual-order-symbol"
        />
      </n-form-item>
      <n-form-item label="决策 ID" :show-feedback="false">
        <n-input
          v-model:value="form.decisionId"
          placeholder="必填：32 位小写 hex"
          data-testid="manual-order-decision-id"
        />
      </n-form-item>
      <n-form-item label="方向" :show-feedback="false">
        <n-select
          v-model:value="form.side"
          :options="sideOptions"
          data-testid="manual-order-side"
        />
      </n-form-item>
      <n-form-item label="类型" :show-feedback="false">
        <n-select
          v-model:value="form.type"
          :options="typeOptions"
          data-testid="manual-order-type"
        />
      </n-form-item>
      <n-form-item label="数量" :show-feedback="false">
        <n-input-number
          v-model:value="form.quantity"
          :min="1"
          :show-button="false"
          placeholder="股数"
          data-testid="manual-order-quantity"
        />
      </n-form-item>
      <n-form-item label="价格" :show-feedback="false">
        <n-input-number
          v-model:value="form.price"
          :min="0"
          :show-button="false"
          placeholder="可选"
          data-testid="manual-order-price"
        />
      </n-form-item>
      <n-button
        type="primary"
        :loading="submitting"
        :disabled="!canSubmit"
        data-testid="manual-order-submit"
        @click="submit"
      >
        提交纸面订单
      </n-button>
    </div>

    <p class="hint">
      走 <code>POST /api/execution/orders</code>（MockTrader），要求角色 trader / admin；
      <code>decision_id</code> 必填：它来自产出 <code>RebalanceDecision</code> 的那一处（32 位小写 hex），
      页面不代生成（伪造的 id 会指向一条不存在的决策）。写请求不自动重试，失败原话照实显示。
    </p>

    <n-alert
      v-if="submitError"
      type="error"
      closable
      data-testid="manual-order-error"
      @close="submitError = null"
    >
      <div data-testid="manual-order-error-message">{{ submitError.message }}</div>
      <div v-if="submitError.code" class="error-meta" data-testid="manual-order-error-code">
        后端结论 <code>{{ submitError.code }}</code><template v-if="submitError.field"> · 字段
        <code>{{ submitError.field }}</code></template>
      </div>
      <div v-if="submitError.hint" class="error-hint" data-testid="manual-order-error-hint">
        {{ submitError.hint }}
      </div>
    </n-alert>

    <div v-if="last" class="order-result" data-testid="manual-order-result">
      <n-alert
        v-if="last.recovered"
        type="warning"
        :bordered="false"
        data-testid="manual-order-recovered"
      >
        这次提交没有正常受理：core 按同一个幂等键（client_order_id）找回了此前那笔订单。
        下面展示的是<strong>旧单</strong>，不是新成交；确认状态后再决定是否重新下单。
      </n-alert>
      <p class="order-result-line">
        订单 <code>{{ last.order_id }}</code> · 状态 {{ last.status }}
      </p>
      <!-- risk_chain 缺席 => 面板写「读不到」，不在这里补一个结论 -->
      <RiskChainPanel :report="last.risk_chain ?? null" />
    </div>
  </n-card>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import {
  NAlert,
  NButton,
  NCard,
  NFormItem,
  NInput,
  NInputNumber,
  NSelect,
} from 'naive-ui'
import RiskChainPanel from './RiskChainPanel.vue'
import { createOrder, type CreateOrderRequest, type CreateOrderResponse } from '@/api/execution'
import { ApiError } from '@/api/client'

/**
 * 纸面下单入口：把 `POST /api/execution/orders` 的 201（含 `risk_chain`）接到屏幕上。
 *
 * 为什么不在这里判风控：结论只有 core 能给（`verdict` / `summary` 同源）。
 * 本组件只做两件事 —— 提交请求、把响应原样交给闸门链面板。
 */
const emit = defineEmits<{ submitted: [order: CreateOrderResponse] }>()

const sideOptions = [
  { label: '多', value: 'long' },
  { label: '空', value: 'short' },
  { label: '平', value: 'close' },
]

const typeOptions = [
  { label: '市价', value: 'market' },
  { label: '限价', value: 'limit' },
  { label: '止损', value: 'stop' },
  { label: '跟踪', value: 'trailing' },
]

const form = reactive<{
  symbol: string
  decisionId: string
  side: CreateOrderRequest['side']
  type: NonNullable<CreateOrderRequest['type']>
  quantity: number | null
  price: number | null
}>({
  symbol: '',
  decisionId: '',
  side: 'long',
  type: 'market',
  quantity: null,
  price: null,
})

interface SubmitErrorView {
  /** 后端原话（4xx 的 `error` 字段由 client 原样作为 message），不折成「请求失败」。 */
  message: string
  /** 后端专用错误码（如 `decision_id_required` / `risk_rejected`）。 */
  code?: string
  /** 该错误指向的字段（core 用 `field` 给出）。 */
  field?: string
  /** 只做引导，不替后端下结论。 */
  hint?: string
}

/**
 * 按后端 wire code 给出「下一步该做什么」。这是引导，不是结论 ——
 * 结论仍在 `message` 里（后端原话）。不认识的 code 不猜。
 */
function hintForCode(code?: string): string | undefined {
  if (code === 'decision_id_required') {
    return '缺少决策身份：请在「决策 ID」填入产出该决策时生成的 32 位小写 hex。页面不会代生成（伪造 id 比空串更坏）。'
  }
  if (code === 'risk_rejected') {
    return '这笔单被风控拒绝（422）：改参数重试没有意义，请按响应里的 rule / gate 处理后重新决策。'
  }
  return undefined
}

const submitting = ref(false)
const submitError = ref<SubmitErrorView | null>(null)
const last = ref<CreateOrderResponse | null>(null)

// F9：一次订单意图一个幂等键。提交失败后**复用**同一个键重试（网关幂等重放），
// 只有成功、或表单内容确实变了（另一笔意图）才换新键。
let pendingClientOrderID = ''
let pendingSignature = ''

function newClientOrderID(): string {
  const uuid =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`
  return `core-${uuid.slice(0, 32)}`
}

const canSubmit = computed(
  () => form.symbol.trim() !== '' && form.quantity !== null && form.quantity > 0,
)

async function submit() {
  if (!canSubmit.value || submitting.value) return
  submitting.value = true
  submitError.value = null
  try {
    const req: CreateOrderRequest = {
      symbol: form.symbol.trim(),
      decision_id: form.decisionId.trim(),
      side: form.side,
      type: form.type,
      quantity: form.quantity as number,
    }
    // 价格可空：不填就不发这个键，不拿 0 代替「没填」
    if (form.price !== null) req.price = form.price

    const signature = JSON.stringify(req)
    if (pendingSignature !== signature || pendingClientOrderID === '') {
      pendingClientOrderID = newClientOrderID()
      pendingSignature = signature
    }
    req.client_order_id = pendingClientOrderID

    last.value = await createOrder(req)
    // 成功后才清空：下一笔是新的意图。
    pendingClientOrderID = ''
    pendingSignature = ''
    emit('submitted', last.value)
  } catch (e: unknown) {
    if (e instanceof ApiError) {
      const body = e.body ?? {}
      const code = typeof body.code === 'string' ? body.code : undefined
      submitError.value = {
        message: e.message,
        code,
        field: typeof body.field === 'string' ? body.field : undefined,
        hint: hintForCode(code),
      }
    } else {
      submitError.value = { message: e instanceof Error ? e.message : String(e) }
    }
  } finally {
    submitting.value = false
  }
}
</script>

<style scoped>
.preflight {
  margin-bottom: 12px;
}
.order-form {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 12px;
  align-items: flex-end;
}
.order-form :deep(.n-form-item) {
  margin-bottom: 0;
}
.hint {
  margin: 10px 0 0;
  font-size: 11px;
  color: var(--q-text3);
  line-height: 1.5;
}
.error-meta {
  margin-top: 6px;
  font-size: 12px;
  color: var(--q-text3);
}
.error-hint {
  margin-top: 6px;
  font-size: 12px;
  line-height: 1.6;
}
.order-result {
  margin-top: 12px;
}
.order-result-line {
  margin: 0;
  font-size: 12px;
  color: var(--q-text2);
}
</style>
