<template>
  <n-card size="small" title="参数锁定（locked_params）" data-testid="param-lock">
    <template v-if="profile && !editing">
      <n-space align="center" justify="space-between" class="lock-current">
        <n-space align="center" :size="8">
          <n-tag type="success" size="small" :bordered="false" data-testid="lock-tag">已锁定</n-tag>
          <n-text data-testid="lock-values">{{ summary }}</n-text>
        </n-space>
        <n-space :size="8">
          <n-button size="tiny" ghost data-testid="lock-edit" @click="startEdit">修改</n-button>
          <n-button size="tiny" ghost data-testid="lock-clear" @click="clear">清除锁定</n-button>
        </n-space>
      </n-space>
      <n-text depth="3" class="lock-saved" data-testid="lock-saved-at">
        口径档案保存于 {{ savedAtText }}（这次运行锁的就是这一版）
      </n-text>
      <div v-if="savedSlippageOffCaliber" class="lock-warn" data-testid="lock-slippage-warning-saved">
        已锁定的滑点 <code>{{ formatRate(savedParams?.slippage_rate ?? 0) }}</code> ≠ 引擎实际生效值
        <code>{{ formatRate(effectiveSlippage) }}</code>：现在运行会被 core 以
        <code>locked_params_drift</code> 拒绝。点上方「修改」再「锁定并保存」即可把成本两键
        对齐到引擎口径，或「清除锁定」重来（成本两键只读，主表单的「滑点率」不改变锁定值）。
      </div>
      <div v-if="savedCommissionOffCaliber" class="lock-warn" data-testid="lock-commission-warning-saved">
        已锁定的佣金 <code>{{ formatRate(savedParams?.commission_rate ?? 0) }}</code> ≠ 引擎实际生效值
        <code>{{ formatRate(effectiveCommission) }}</code>：同样会被 <code>locked_params_drift</code>
        拒绝，点上方「修改」再「锁定并保存」即可对齐到引擎口径。
      </div>
    </template>

    <template v-else>
      <div class="lock-grid">
        <div class="lock-item">
          <label class="lock-label">成交口径 fill_timing</label>
          <n-select
            :value="draft.fillTiming"
            :options="fillTimingOptions"
            size="small"
            placeholder="必选"
            data-testid="lock-fill-timing"
            @update:value="(v: FillTiming) => (draft.fillTiming = v)"
          />
        </div>
        <div class="lock-item">
          <label class="lock-label">滑点 slippage_rate</label>
          <n-input-number
            v-model:value="draft.slippage"
            :min="0"
            :precision="6"
            :step="0.0001"
            size="small"
            placeholder="引擎口径"
            :disabled="true"
            data-testid="lock-slippage"
          />
        </div>
        <div class="lock-item">
          <label class="lock-label">佣金 commission_rate</label>
          <n-input-number
            v-model:value="draft.commission"
            :min="0"
            :precision="6"
            :step="0.0001"
            size="small"
            placeholder="引擎口径"
            :disabled="true"
            data-testid="lock-commission"
          />
        </div>
        <div class="lock-item lock-item-btn">
          <n-button type="primary" size="small" block data-testid="lock-save" @click="save">
            锁定并保存
          </n-button>
        </div>
      </div>
      <div v-if="error" class="lock-error" data-testid="lock-missing">{{ error }}</div>
    </template>

    <n-text depth="3" class="lock-hint">
      锁的是「测量口径」，不是策略旋钮：core 会在执行/提交之前把它与引擎实际生效值
      逐项比对（滑点比的是撮合实际用的值，不是配置旋钮；异步腿成交口径恒为默认口径）。
      成本两键（滑点 / 佣金）由页面直接对齐引擎实际口径、只读，不再提供可编辑旋钮；
      你只需选成交口径 fill_timing 再「锁定并保存」。本次读到的引擎口径是
      滑点 {{ formatRate(effectiveSlippage) }} / 佣金 {{ formatRate(effectiveCommission) }}
      （读面不可用时回落契约常量 {{ ENGINE_DEFAULT_SLIPPAGE_RATE }} /
      {{ ENGINE_DEFAULT_COMMISSION_RATE }}，部署若改过配置以 drift 错误里给出的实际值为准）。
      锁定值与实际不一致会被拒跑（locked_params_drift），错误会点名键与两个值。
    </n-text>
  </n-card>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { NButton, NCard, NInputNumber, NSelect, NSpace, NTag, NText } from 'naive-ui'
import type { FillTiming, LockedParams } from '@/types/api'
import { useParamLock } from '@/composables/useParamLock'
import {
  ENGINE_DEFAULT_COMMISSION_RATE,
  ENGINE_DEFAULT_SLIPPAGE_RATE,
  FILL_TIMING_LABELS,
  formatRate,
  missingLockKeys,
} from '@/utils/paramLock'

// 引擎实际成本口径（core GET /api/backtest/cost-caliber，经 BacktestEngine 传入）。
const props = defineProps<{ caliber?: { slippage_rate: number; commission_rate: number } }>()

const paramLock = useParamLock()
const profile = computed(() => paramLock.profile.value)

// A（成本口径单源）：引擎口径是唯一真相源，UI 不拿契约常量当第二份口径；
// 常量只在读面不可用时兜底（离线 / 本地开发）。
const effectiveSlippage = computed(
  () => props.caliber?.slippage_rate ?? ENGINE_DEFAULT_SLIPPAGE_RATE,
)
const effectiveCommission = computed(
  () => props.caliber?.commission_rate ?? ENGINE_DEFAULT_COMMISSION_RATE,
)

const editing = ref(false)
const error = ref('')
const draft = reactive({
  fillTiming: null as FillTiming | null,
  slippage: ENGINE_DEFAULT_SLIPPAGE_RATE as number | null,
  commission: ENGINE_DEFAULT_COMMISSION_RATE as number | null,
})

// 成本两键恒等于引擎口径：口径后到 / 部署改过都要跟（只读，不存在改到一半的草稿）。
watch(
  [effectiveSlippage, effectiveCommission],
  ([slip, comm]) => {
    draft.slippage = slip
    draft.commission = comm
  },
  { immediate: true },
)

const fillTimingOptions = (Object.keys(FILL_TIMING_LABELS) as FillTiming[]).map((value) => ({
  label: FILL_TIMING_LABELS[value],
  value,
}))

const summary = computed(() => {
  const p = profile.value?.params
  if (!p) return ''
  return `${FILL_TIMING_LABELS[p.fill_timing]} · 滑点 ${formatRate(p.slippage_rate)} · 佣金 ${formatRate(p.commission_rate)}`
})

const savedAtText = computed(() => {
  const at = profile.value?.savedAt
  if (!at) return ''
  const date = new Date(at)
  return Number.isNaN(date.getTime()) ? at : date.toLocaleString()
})

/** 费率与引擎实际生效值不一致 ⇒ 提交必被 drift 拒绝，先在界面上说清。 */
function offCaliber(v: number | null, caliber: number): boolean {
  return v !== null && Math.abs(v - caliber) > 1e-12
}

// 已保存的只读档案若与引擎实际生效值不一致（旧版本留下的档案 / 部署改过口径）：
// 不点最上层的「修改」就改不动，而主表单的滑点/手续费又不影响 locked_params ——
// 这里把坑直接写在只读态上，且**按引擎口径**判断（不是 UI 里的常量）。
const savedParams = computed(() => profile.value?.params ?? null)
const savedSlippageOffCaliber = computed(() => {
  const p = savedParams.value
  return !!p && offCaliber(p.slippage_rate, effectiveSlippage.value)
})
const savedCommissionOffCaliber = computed(() => {
  const p = savedParams.value
  return !!p && offCaliber(p.commission_rate, effectiveCommission.value)
})

function startEdit() {
  error.value = ''
  // A（成本口径单源）：滑点/佣金恒取引擎口径（只读）；用户只需选成交口径。
  const p = profile.value?.params
  draft.fillTiming = p?.fill_timing ?? null
  draft.slippage = effectiveSlippage.value
  draft.commission = effectiveCommission.value
  editing.value = true
}

function save() {
  const candidate: Partial<LockedParams> = {
    ...(draft.fillTiming ? { fill_timing: draft.fillTiming } : {}),
    ...(draft.slippage === null ? {} : { slippage_rate: draft.slippage }),
    ...(draft.commission === null ? {} : { commission_rate: draft.commission }),
  }
  const missing = missingLockKeys(candidate)
  if (missing.length > 0) {
    error.value = `还不能锁定：缺 ${missing.join(' / ')}。成交口径必须由你选（成本两键已按引擎口径带出）。`
    return
  }
  paramLock.save(candidate as LockedParams)
  error.value = ''
  editing.value = false
}

function clear() {
  paramLock.clear()
  editing.value = false
  error.value = ''
  draft.fillTiming = null
  // 成本两键不是用户输入：清掉档案后照样按引擎口径带出，不回到空框。
  draft.slippage = effectiveSlippage.value
  draft.commission = effectiveCommission.value
}
</script>

<style scoped>
.lock-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
  gap: 12px 16px;
  align-items: end;
}
.lock-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.lock-item-btn { min-width: 120px; }
.lock-label {
  font-size: 11px;
  color: var(--q-text3);
  font-weight: 600;
  letter-spacing: 0.5px;
}
.lock-error {
  margin-top: 8px;
  font-size: 12px;
  color: var(--q-danger-text, var(--q-warning));
}
.lock-warn {
  margin-top: 8px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--q-warning);
}
.lock-saved {
  display: block;
  margin-top: 6px;
  font-size: 12px;
}
.lock-hint {
  display: block;
  margin-top: 10px;
  font-size: 12px;
  line-height: 1.6;
}
</style>
