<template>
  <span class="status-badge" :data-tone="tag.type">{{ tag.label }}<slot /></span>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { statusTagFor } from '@/utils/runStatus'

/**
 * 回测三值（`completed` / `invalid` / `failed`）的统一徽标。
 *
 * 措辞与颜色**不在这里**：`statusTagFor` 是唯一真相（`utils/runStatus.ts`），
 * 本组件只负责把它画成一个 chip。`invalid` 是警示而不是失败，所以它拿
 * `--q-warning` 而不是 `--q-danger`；不认识的状态照旧显示「未知状态」。
 *
 * 默认插槽用于在标签后追加同一条文字（如「· ID: xxx」），保持上下文的
 * 文本连续性 —— 拆成两个元素会让「已完成」与它的 id 在屏幕阅读器里断开。
 */
const props = withDefaults(defineProps<{ status?: string | null }>(), { status: '' })

const tag = computed(() => statusTagFor(props.status))
</script>

<style scoped>
.status-badge {
  display: inline-flex;
  align-items: center;
  padding: 1px 8px;
  border-radius: var(--q-radius-sm);
  border: 1px solid var(--q-border);
  font-size: 11px;
  line-height: 18px;
  white-space: nowrap;
}
.status-badge[data-tone='success'] {
  color: var(--q-success);
  border-color: var(--q-success);
  background: var(--q-success-soft);
}
.status-badge[data-tone='warning'] {
  color: var(--q-warning);
  border-color: var(--q-warning);
  background: var(--q-warning-soft);
}
.status-badge[data-tone='error'] {
  color: var(--q-danger-text);
  border-color: var(--q-danger);
  background: var(--q-danger-soft);
}
.status-badge[data-tone='default'] {
  color: var(--q-text2);
}
</style>
