<template>
  <span class="not-evaluated" :title="reason || undefined">
    <span class="ne-label">未评估</span>
    <span v-if="reason" class="ne-reason">{{ reason }}</span>
  </span>
</template>

<script setup lang="ts">
/**
 * 「未评估」独立一档（UI-REDESIGN-READING-SEMANTICS）。
 *
 * `not_evaluated` **不是** `pass`：它既不是绿（判过且通过）也不是红（判过且拒绝），
 * 也不是中性灰（灰会把「没判过」读成「没问题」）。所以这里是琥珀色**虚线**描边、
 * 无实底色 —— 形状本身就在说「这一档还没落定」。
 *
 * 为什么单独成组件而不是各处写 `:class`：这一档在闸门链、监控结论、验证器六维里
 * 各出现一次，三处各写一遍样式，迟早有一处被改成绿色。
 */
withDefaults(defineProps<{ reason?: string }>(), { reason: '' })
</script>

<style scoped>
.not-evaluated {
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
  padding: 1px 8px;
  border-radius: var(--q-radius-sm);
  border: 1px dashed var(--q-warning);
  font-size: 11px;
  line-height: 18px;
  white-space: nowrap;
}
.ne-label {
  color: var(--q-warning);
}
.ne-reason {
  color: var(--q-text2);
  font-size: 11px;
}
</style>
