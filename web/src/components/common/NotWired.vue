<template>
  <section class="not-wired" data-state="not-wired" :data-testid="testid">
    <p class="nw-title">{{ title }}</p>
    <p class="nw-fact">{{ fact }}</p>
    <p class="nw-prereq">
      <span class="nw-key">前置</span>
      <span>{{ prerequisite }}</span>
    </p>
    <router-link v-if="alternative" :to="alternative.to" class="nw-alt" data-testid="not-wired-alternative">
      {{ alternative.label }}
    </router-link>
  </section>
</template>

<script setup lang="ts">
import { RouterLink } from 'vue-router'

/**
 * 「能力未接线」空态（UI-REDESIGN-GAP-SURFACES）。
 *
 * 它回答三件事，顺序固定：**是什么 → 现在什么事实 → 要开通什么**。可选第四件：
 * 一条**真实存在**的替代路径。
 *
 * 三条禁止（用例扫描本文件与 `constants/notWired.ts`）：
 *  1. 不写时间承诺（「即将」「马上」「敬请期待」）；
 *  2. 不画假按钮 —— 唯一可点的东西是替代路径，它必须指向真实路由；
 *  3. 不把它渲染成错误 / 失败态：能力没接线不是故障，也不需要「重试」。
 */
withDefaults(
  defineProps<{
    title: string
    fact: string
    prerequisite: string
    alternative?: { label: string; to: string }
    testid?: string
  }>(),
  { testid: 'not-wired', alternative: undefined },
)
</script>

<style scoped>
.not-wired {
  border: 1px dashed var(--q-border);
  border-radius: var(--q-radius-sm);
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.nw-title {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
  color: var(--q-text2);
}
.nw-fact,
.nw-prereq {
  margin: 0;
  font-size: 11px;
  line-height: 1.55;
  color: var(--q-text3);
}
.nw-key {
  display: inline-block;
  margin-right: 6px;
  color: var(--q-text2);
}
.nw-alt {
  align-self: flex-start;
  font-size: 11px;
  color: var(--q-primary);
  text-decoration: none;
}
.nw-alt:hover {
  text-decoration: underline;
}
</style>
