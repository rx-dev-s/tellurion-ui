# Quant Lab 设计系统

> **版本**: 1.0
> **日期**: 2026-05-03
> **状态**: Active
> **适用范围**: Quant Lab 前端 (Vue 3 + Naive UI)
>
> ⚠️ **目录语义边界 (2026-09-15, ODR-047 DR-8；2026-10-08 微调)**: 本目录（`docs/design/`）根下**专指前端设计系统**。其他设计规格**不得**直接平铺在根下 —— 放入独立子目录：
> - `tellurion:docs/design/equitydeep/` — EquityDeep 纵向深研规格（工作面 1，上位定义见 `tellurion:docs/PRODUCT.md`）；**未随前端拆仓迁入，属 core 仓文档**
> - `tellurion:docs/design/kernel/` — **后端架构设计**（模块化内核目标架构等，2026-10-08 起）；**属 core 仓文档**

---

## 目录

**前端设计系统（根下）**

1. [设计原则](principles.md) — 核心设计理念与决策准则
2. [视觉规范](visual.md) — 色彩、字体、间距、布局（⚠️ **人读视图**；token 唯一真相源已收敛到 [DESIGN.md v2.0](stitch_quantlab_ux_redesign/obsidian_precision_quant/DESIGN.md)，运行时实现是 `web/src/styles/variables.css` + `palette.ts`）
3. [组件库](components.md) — 自定义组件使用规范
4. [交互规范](interaction.md) — 状态、动画、反馈模式
5. [用户流程与场景规划](user-flows.md) — UI 重构的 user flows / scenarios / API 映射 / 后端缺口（2026-10-13）
   - [Stitch 设计稿逐屏标注](stitch_quantlab_ux_redesign/ANNOTATIONS.md) — 12 屏逐控件 → API 端点处置清单（留/改/删/待后端/装饰 + 横切 6 项 + 缺屏 5 项 + 施工优先级），依 [ODR-066](../../../tellurion-docs/docs/archive/odr/odr-066-stitch-design-review-and-boundary-ruling.md)（2026-10-13）
   - [重构任务台账 TASKS](stitch_quantlab_ux_redesign/TASKS.md) — **UI 重构唯一任务台账**：A-01~A-11 可做 / B-01~B-06 延后（ai-service 未就绪）/ G1~G9 后端缺口，每任务 6 条可判定断言 + 取证方式（2026-10-13）
6. [UI 外部依赖盘点](ui-dependency-inventory.md) — 重做 UI 前的依赖清单：端点级 API、可达性、user flow 映射、缺口分诊（2026-12-09）
7. [UI 重做设计（v3）](redesign/README.md) — 范围 / 真相源优先级 / 不可变边界 / 台账状态（2026-12-10）
   - [信息架构与路由](redesign/01-ia.md) · [用户流程与状态机](redesign/02-flows.md) · [横切模式](redesign/03-patterns.md)
   - 页面设计：[控制台](redesign/pages/overview.md) · [研究主线](redesign/pages/research.md) · [回测 / 对比 / 走向](redesign/pages/backtest.md) · [策略库与因子](redesign/pages/strategy.md) · [数据与选股](redesign/pages/data.md) · [纸交易 / 告警 / 合规 / 管理](redesign/pages/ops.md)
   - [任务台账（草案）](redesign/TASKS.md) — 六字段 P0–P3 + 挂起项；**尚未登记进主台账**，上一轮 [stitch TASKS](stitch_quantlab_ux_redesign/TASKS.md) 保持原样
8. [页面设计文档](pages/) — ⚠️ 上一轮页面设计（每篇顶部已标「已被取代」；与 `redesign/pages/` 冲突时以后者为准）
   - [控制台 Dashboard](pages/dashboard.md)
   - [回测引擎 BacktestEngine](pages/backtest-engine.md)
   - [选股器 Screener](pages/screener.md)
   - [策略库 StrategyHub](pages/strategy-lab.md) — B-04 三页合一（策略库 / 编辑器 / Copilot）；原独立页 [copilot.md](pages/copilot.md) 仅存注记
   - [数据管理 DataSync](pages/data-sync.md)

**后端架构设计（子目录）**

9. 模块化内核目标架构（`tellurion:docs/design/kernel/target-architecture-modular-kernel.md`） — 回测/实盘同构 + 双模式策略接口 + 四层表达力（2026-10-08，Draft 已拍板 D1–D5）

---

## 快速开始

### 设计 Token 变量

**真相源 = [`web/src/styles/variables.css`](../../web/src/styles/variables.css)**，上游基准是
[DESIGN.md v2.0](stitch_quantlab_ux_redesign/obsidian_precision_quant/DESIGN.md)。下面是
**2026-11-13 的快照**，仅供速查；与源文件不一致时以源文件为准（CI 的
`scripts/check-design-docs.mjs` 会核对两者）。

```css
/* 快照 2026-11-13，逐字抄自 web/src/styles/variables.css */
:root {
  --q-bg: #090a0c;           /* 页面背景（canvas） */
  --q-surface: #111620;      /* 卡片背景（elevation 1） */
  --q-surface2: #171e2c;     /* 次级背景（elevation 2） */
  --q-text: #e1e2eb;         /* 主文本 */
  --q-text2: #c3c6d7;        /* 次级文本 */
  --q-primary: #b4c5ff;      /* 主色（文字/链接/激活态，不可作填充） */
  --q-success: #10b981;      /* 正收益/成功 */
  --q-danger: #ef4444;       /* 负收益/错误 */
  --q-radius: 8px;           /* 圆角 */
}
```

### 文件组织

```
web/src/
├── styles/
│   ├── variables.css    # 设计 Token
│   └── global.css       # 全局样式
├── components/          # 组件库
│   ├── layout/          # 布局组件
│   ├── dashboard/       # 控制台组件
│   └── backtest/        # 回测组件
└── pages/               # 页面级组件
```

---

## 设计原则速查

| 原则 | 说明 | 示例 |
|------|------|------|
| **数据优先** | 金融数据清晰可读，数字使用等宽字体 | 收益率 `+12.34%` 使用 JetBrains Mono |
| **状态明确** | 正/负收益用颜色区分，但不依赖颜色 alone | 收益同时显示 `+` / `-` 符号 |
| **暗色优先** | 长时间盯盘场景，降低视觉疲劳 | 全局暗色主题，高对比度文字 |
| **响应式** | 从 4K 到笔记本都能良好展示 | 网格布局 + 断点适配 |
| **即时反馈** | 操作后 100ms 内给出视觉反馈 | 按钮 hover、loading 状态 |

---

## 更新记录

| 日期 | 版本 | 变更 |
|------|------|------|
| 2026-05-03 | 1.0 | 初始版本，整合所有页面设计文档 |
