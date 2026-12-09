<template>
  <div class="promote-gate" data-testid="promote-gate">
    <div class="promote-row">
      <span class="promote-target">
        坐标：<code>{{ target.strategyId }}</code> / <code>{{ target.versionHash }}</code>
      </span>
    </div>

    <!-- 放行是写操作，而写面在 strategy 服务：core 没有 promote 路由。
         这里保留坐标（人的决定需要知道在给哪个版本背书），但不画可点按钮——
         一个注定 404 的按钮不是入口。（UI-REDESIGN-STRATEGY） -->
    <NotWired v-bind="NOT_WIRED.strategyPromote" testid="promote-not-wired" />
  </div>
</template>

<script setup lang="ts">
// promote 人工闸门的**未接线**形态。
//
// 历史：本组件曾实现「本人 JWT + X-Actor=用户名」的放行按钮（2026-11-12 裁决）。
// 但 core 至今只登记了 GET /api/strategies 与 GET /api/strategies/{id}，没有
// promote 路由；保留按钮只会让每次点击都落成 404 错误，正是设计稿禁止的
// 「假装失败/成功」。身份口径没有丢：它写在 NotWired 的「前置」里，等 core
// 补了反代再恢复可点入口。
import { NOT_WIRED } from '@/constants/notWired'
import NotWired from '@/components/common/NotWired.vue'
import type { PromoteTarget } from '@/api/strategy'

defineProps<{ target: PromoteTarget }>()
</script>

<style scoped>
.promote-gate {
  margin-top: 10px;
  padding: 12px 14px;
  border: 1px solid var(--q-border);
  border-radius: var(--q-radius-sm);
  background: var(--q-surface);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.promote-target { font-size: 12px; color: var(--q-text3); }
.promote-target code { font-family: var(--q-mono); color: var(--q-text2); }
</style>
