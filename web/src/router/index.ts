import { createRouter, createWebHistory } from 'vue-router'
import type { RouteRecordRaw } from 'vue-router'
import { authGuard } from './authGuard'

const routes: RouteRecordRaw[] = [
  {
    // 登录页在 AppLayout **之外**：没有侧边栏/顶栏可点，也不该有 —— 那时
    // 用户还没有任何可导航的身份。
    path: '/login',
    name: 'login',
    component: () => import('@/pages/Login.vue'),
    // public 由下面的守卫读：这一条是唯一允许「未登录也能停在上面」的路由，
    // 少了它就会守卫把自己重定向到自己的死循环。
    meta: { title: '登录', public: true },
  },
  {
    path: '/',
    component: () => import('@/components/layout/AppLayout.vue'),
    children: [
      {
        path: '',
        name: 'dashboard',
        component: () => import('@/pages/Dashboard.vue'),
        meta: { title: '控制台' },
      },
      {
        path: 'backtest',
        name: 'backtest',
        component: () => import('@/pages/BacktestEngine.vue'),
        meta: { title: '回测引擎' },
      },
      {
        // P2-2 (ODR-027): multi-strategy comparison page. Must be
        // registered BEFORE any `/backtest/:id` style catch-all if one
        // is added later. For now it sits next to the engine page
        // because both are static paths.
        path: 'backtest/compare',
        name: 'backtest-compare',
        component: () => import('@/pages/BacktestCompare.vue'),
        meta: { title: '多策略对比' },
      },
      {
        // A-10：walk-forward 纯计算 + 批量回测（4 条；csv 导出后端 501，不画）。
        path: 'walkforward',
        name: 'walkforward',
        component: () => import('@/pages/WalkForwardBatch.vue'),
        meta: { title: '走向与批量' },
      },
      {
        // A-09：纸交易观测台（F16）—— 订单/持仓/账户 + 紧急平仓；
        // 外部信号流因 core 只有 `POST /api/signals` 写门而 disabled。
        path: 'paper-trading',
        name: 'paper-trading',
        component: () => import('@/pages/PaperTrading.vue'),
        meta: { title: '纸交易' },
      },
      {
        path: 'screener',
        name: 'screener',
        component: () => import('@/pages/Screener.vue'),
        meta: { title: '选股与市场' },
      },
      {
        // B-04：策略库 / 编辑器 / Copilot 三页合一。旧路径作为别名保留，
        // URL 不变（深链与既有 e2e 不断），由 StrategyHub 依据路径选 tab。
        path: 'strategy-lab',
        alias: ['/copilot', '/strategy-builder'],
        name: 'strategy-lab',
        component: () => import('@/pages/StrategyHub.vue'),
        meta: { title: '策略库' },
      },
      {
        // P1-3: 探索观察台 —— 看见 AI 正在试什么、试得怎么样，并随时叫停。
        path: 'explore',
        name: 'explore',
        component: () => import('@/pages/Explore.vue'),
        meta: { title: '探索观察' },
      },
      {
        // F8：研究闭环总览 —— run 台账 + 统一待办。不做跨服务聚合缓存（ODR-078 D7），
        // 页面直接读 agent 台账 / 采纳台账 / core 审阅角标三个只读端点。
        path: 'research',
        name: 'research-overview',
        component: () => import('@/pages/ResearchOverview.vue'),
        meta: { title: '研究总览' },
      },
      {
        // B-02 审阅台：按平台宽度 × 因果强度排序候选（近似），并写采纳裁决（G6）。
        path: 'review',
        name: 'review',
        component: () => import('@/pages/ReviewDesk.vue'),
        meta: { title: '审阅台' },
      },
      {
        path: 'data-sync',
        name: 'data-sync',
        component: () => import('@/pages/DataSync.vue'),
        meta: { title: '数据管理' },
      },
      {
        path: 'alerts',
        name: 'alerts',
        component: () => import('@/pages/Alerts.vue'),
        meta: { title: '风险告警' },
      },
      {
        // A-10 / F17：合规 9 条端点（适当性 / 异常交易 / 大额日报 / 减持）。
        path: 'compliance',
        name: 'compliance',
        component: () => import('@/pages/Compliance.vue'),
        meta: { title: '合规' },
      },
      {
        // A-10 / F18：鉴权状态 / 用户 / 审计 / 插件（/api/auth/admin/* 与
        // /api/plugins* 9 条）。
        path: 'system-admin',
        name: 'system-admin',
        component: () => import('@/pages/SystemAdmin.vue'),
        meta: { title: '系统管理' },
      },
      {
        // ADR-022 §5: L0 evidence lookup — content_hash -> ingest.raw row.
        path: 'evidence',
        name: 'evidence',
        component: () => import('@/pages/Evidence.vue'),
        meta: { title: '证据质问' },
      },
      {
        // TASKS.md P5-3: factor_cache row -> its evidence coordinates.
        // A-06 改了交接方式：质问**就地开抽屉**，不再一跳去 /evidence；
        // 完整页只剩抽屉里的深链兜底（那条跳是用户主动要的）。
        // UI-FACTOR-RESEARCH-LABEL：ADR-037 退役后这页只是说明页，标签走 navItems.ts
        // 的同一份词表（nav-labels.test.ts 逐字校验两处一致），不再是「因子研究」。
        path: 'factors',
        name: 'factors',
        component: () => import('@/pages/FactorCitation.vue'),
        meta: { title: '因子证据（已退役）' },
      },
    ],
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: () => import('@/pages/NotFound.vue'),
    meta: { title: '页面不存在' },
  },
]

const router = createRouter({
  history: createWebHistory(),
  routes,
})

// 守卫本体在 ./authGuard.ts（单独成文件是为了能被单测直接调用）。
// useAuthStore() 在守卫里是安全的：main.ts 先 app.use(createPinia()) 再
// app.use(router)，首次导航在 mount 时才发生。
router.beforeEach(async (to) => {
  document.title = `${to.meta.title || 'Quant Lab'} — Quant Lab`
  return authGuard(to)
})

export default router
