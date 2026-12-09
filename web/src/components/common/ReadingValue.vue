<template>
  <span class="reading-value" :data-state="state" :title="reason || undefined">
    {{ text }}
  </span>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { readingState, fmtPercent, fmtNumber, fmtCurrency, fmtVolume, fmtAmount } from '@/utils/format'

/**
 * 读数四态的统一渲染（UI-REDESIGN-READING-SEMANTICS）。
 *
 * | 态 | 判据 | 渲染 |
 * |---|---|---|
 * | 值 | 数字存在（含 `0`） | 按 `format` 格式化，`0` 就是 `0` |
 * | 未读取 | `null` / 缺键 / 空串 | 「未读取」，不补 0 |
 * | 不可判定 | 调用方传 `undetermined` | 「不可判定」，不画默认值 |
 *
 * 判据**只有一份**：`utils/format.ts` 的 `readingState`。组件里不再出现
 * `!value` 这种写法 —— `!0` 为真，那正是把「读数为 0」说成「没读到」的老坑。
 */
const props = withDefaults(
  defineProps<{
    value?: unknown
    /** `raw` 只用于数值；文本类字段不属于读数，别用这个组件渲染 */
    format?: 'raw' | 'percent' | 'number' | 'currency' | 'volume' | 'amount'
    decimals?: number
    /** 这次读数在响应级就不可判定（503 / unknown / not_evaluated） */
    undetermined?: boolean
    missingText?: string
    undeterminedText?: string
    /** 悬浮原因：说清楚为什么没读到 / 为什么不可判定 */
    reason?: string
  }>(),
  {
    value: undefined,
    format: 'raw',
    decimals: 2,
    undetermined: false,
    missingText: '未读取',
    undeterminedText: '不可判定',
    reason: '',
  },
)

const state = computed(() => readingState(props.value, { undetermined: props.undetermined }))

const text = computed(() => {
  if (state.value === 'undetermined') return props.undeterminedText
  if (state.value === 'missing') return props.missingText
  const n = Number(props.value)
  switch (props.format) {
    case 'percent':
      return fmtPercent(n)
    case 'number':
      return fmtNumber(n, props.decimals)
    case 'currency':
      return fmtCurrency(n)
    case 'volume':
      return fmtVolume(n)
    case 'amount':
      return fmtAmount(n)
    default:
      return String(props.value)
  }
})
</script>

<style scoped>
.reading-value {
  font-family: var(--q-mono);
  font-variant-numeric: tabular-nums;
}
/* 未读取与不可判定都不是读数：用文字色区分，不借绿/红暗示结论 */
.reading-value[data-state='missing'] {
  color: var(--q-text3);
}
.reading-value[data-state='undetermined'] {
  color: var(--q-warning);
}
</style>
