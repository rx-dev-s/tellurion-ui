<template>
  <n-card v-if="metrics && Object.keys(metrics).length > 0" title="详细指标" class="detail-metrics">
    <div class="metrics-detail-grid">
      <div v-for="(v, k) in metrics" :key="k" class="metric-box-sm">
        <span class="sm-label">{{ k }}</span>
        <span class="sm-val">{{ formatMetric(v) }}</span>
      </div>
    </div>
  </n-card>
</template>

<script setup lang="ts">
import { fmtMetric, readingState } from '@/utils/format'

// CR-22 (ODR-012): `const props = defineProps(...)` was assigned to a variable
// but never referenced — ESLint flagged it. In <script setup> the prop is auto-
// exposed to the template by name, so we can call defineProps() as a side-effect
// purely for the type annotation. The `metrics` template binding works without
// the `props.` prefix.
defineProps<{ metrics: Record<string, number> | null }>()

/**
 * 缺键 / `null` 写「未读取」，不落 `-`（UI-REDESIGN-BACKTEST）：
 * 一个破折号在密集网格里读起来像排版占位，而不是「这条读数没拿到」。
 * 判据仍走 `utils/format.ts` 的唯一实现，组件里不再就地判空。
 */
function formatMetric(v: number | null | undefined): string {
  return readingState(v) === 'value' ? fmtMetric(v as number) : '未读取'
}
</script>

<style scoped>
.detail-metrics { margin-top: 4px; }
.metrics-detail-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 4px 24px;
}
.metric-box-sm {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 7px 0;
  border-bottom: 1px solid var(--q-border-light);
}
.metric-box-sm:last-child { border-bottom: none; }
.sm-label { color: var(--q-text3); font-size: 12px; flex-shrink: 0; }
.sm-val { color: var(--q-text); font-weight: 600; font-size: 12px; margin-left: 12px; word-break: all; }

@media (max-width: 640px) {
  .metrics-detail-grid { grid-template-columns: 1fr; }
}
</style>
