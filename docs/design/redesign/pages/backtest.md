# 页面 · 回测引擎 / 多策略对比 / 走向与批量

> 路由 `/backtest` · `/backtest/compare` · `/walkforward` · 文件 `pages/BacktestEngine.vue` · `pages/BacktestCompare.vue` · `pages/WalkForwardBatch.vue` · 依赖族 4.3 / 4.4

---

## 1 目标与用户故事

- **跑一次回测并看懂它**：从提交到报告，全程状态可辨、血缘可查、读数不撒谎。
- **对比多个结果**：差异一眼可见，`invalid` 的结果不许混进来冒充结论。
- **走向与批量**：批量跑、逐折看；未定义的指标写「未定义」而不是 0。

## 2 路由与深链

| 路由 | 深链 | 说明 |
|---|---|---|
| `/backtest` | `?id=<job_id>`；预填 `strategy` / `stock` / `start` / `end` | 直达报告 / 预填表单（已有） |
| `/backtest/compare` | `?ids=<id1>,<id2>` | 对比集可分享（已有） |
| `/walkforward` | 无 | 表单 + 结果；结果落库后按 id 取 |

## 3 区块布局

**回测引擎**

```
┌───────────────────────┬──────────────────────────────────────────────┐
│ 表单（策略/标的/窗口）  │ 作业条（进行中 / 终态 / 主动作）               │
│ + 提交                 ├──────────────────────────────────────────────┤
│                       │ 报告：指标卡 · 权益曲线 · 成交表 · 明细指标      │
│ 历史（最近 N 条）       ├──────────────────────────────────────────────┤
│                       │ 侧滑/折叠：血缘 · 数据快照 · 监控 · 参数锁定     │
└───────────────────────┴──────────────────────────────────────────────┘
```

**对比**：选集条（`?ids=`）→ 差异表（指标逐行、差值带符号）→ 权益叠加图 → `invalid` 排除说明。

**走向与批量**：批量表单 → 作业条 → 结果表（逐折）→ 未定义指标说明。

## 4 组件与状态

| 区块 | 复用 | 关键语义 |
|---|---|---|
| 表单 | `backtest/BacktestForm.vue` | 参数合法性由后端校验，前端不猜 |
| 作业条 | `backtest/BacktestProgress.vue` | 提交 ≠ 完成（P1）；取消/重试后**回读**最新状态 |
| 指标 / 图表 / 成交 | `MetricsCards.vue`、`EquityChart.vue`、`TradeTable.vue`、`DetailMetrics.vue` | 数字等宽、右对齐、正负带符号；多序列取 `--q-series-1..6` |
| 状态徽标 | 复用统一状态组件 | `completed` / `invalid`（**必须列 `invalid_reasons`**）/ `failed`；禁止以 `result.id` 存在判成功 |
| 血缘 | `backtest/ProvenancePanel.vue` | 字段以 `GET /api/backtest/{id}/provenance` **实际载荷**为准（曾有账本写 `result_hash` 但读面没有 → 不得凭空造字段） |
| 数据快照 | `backtest/DatasetSnapshotPanel.vue` | `GET /api/datasets/{hash}`；读不到写「未登记」 |
| 监控 | `backtest/MonitorPanel.vue` | 三态 `ok` / `degraded` / `monitor_unavailable`；`monitor_unavailable` ⇒ 只渲染「未评估」+ 原因码（未知码原样显示）、**不出现任何数值格**；`fallbacks` 写 `N / 观测天数 天`，`>0` 标「回退 N 天（退回默认值）」；`drift.available=false` ⇒ 「未评估（两窗对照没跑成）」；`observations=0`/字段缺席 ⇒ 「未登记」；挂 `EvidenceProbe`（无坐标写「无法回溯」） |
| 参数锁定 | `backtest/ParamLockPanel.vue` | 已收口能力保持（锁定参数入口 / 泄漏控制） |

## 5 交互

- 提交：`mode=sync/async` 由后端与配置决定；**async 未配 `ORCHESTRATION_URL` → 503 且点名配置**，UI 原样展示，不假设「提交即异步」。
- 报告导出：`/export/{format}` **只支持 `html`**（其他格式后端回 400），页面只画 html 导出；批量导出 `csv` 后端 501（`json` 可用），页面不画 csv。
- 对比：`invalid` 结果显式标注并排除出差异计算，页面写明排除了哪几条、为什么。
- 走向/批量：未定义指标显示「未定义」+ 原因（已收口能力，保持）；批量结果按 `GET /api/batch/{batch_id}` 取。

## 6 依赖端点

| 端点 | 用途 | 读不到 / 失败时 |
|---|---|---|
| `POST /api/backtest` | 提交 | 4xx/5xx 原样；async 503 点名配置 |
| `GET /api/backtest?limit=` | 历史 | 空态 / 错误态 |
| `GET /api/backtest/{id}` | 状态三值 | 404 → 「没有这条记录」 |
| `GET /api/backtest/{id}/report\|trades\|equity` | 报告主体 | 分区错误态，不整页崩 |
| `GET /api/backtest/{id}/monitor` | 监控 | `monitor_unavailable` ⇒ 「未评估」+ 原因码 |
| `GET /api/backtest/{id}/provenance` | 血缘 | 「未登记」 |
| `GET /api/backtest/{id}/export/{format}` | 导出 | 非 `html` → 400；页面只提供 html |
| `GET /api/backtest/compare?ids=` | 对比 | 错误态；空集提示选集 |
| `POST /api/walkforward` · `POST /api/batch` | 走向 / 批量 | 4xx/5xx 原样 |
| `GET /api/batch/{batch_id}` · `/export/{format}` | 批量结果 | `csv` → 501（不画）；其他非 `json` → 400 |
| `GET /api/datasets/{hash}` | 数据快照 | 「未登记」 |

> `POST /api/walkforward/window-lock`、`POST /api/walkforward/metrics`、`GET /api/runs/{id}/portfolio-snapshot|factor-exposures` 本轮**不接**（服务间/编排侧读面）。

## 7 验收判据（可机械执行）

1. 用例：三值状态各一条；`invalid` 必须能展开 `invalid_reasons`；破坏验证（`invalid` 归入成功）⇒ 红。
2. 用例：async 503 时页面出现「缺少编排配置」类原文，且不重发。
3. 用例：`monitor_unavailable` 时页面**零数值格**；`drift.available=false` 时出现「未评估」而非「没漂移」。
4. 用例：`null` / 缺键读数显示「未读取」/「未登记」，不补 0。
5. 用例：对比页对 `invalid` 条目给出排除说明，且差值计算不含它们。
6. 用例：导出入口只出现后端支持的格式（回测报告只有 html；批量只有 json，csv 不出现）。
7. grep 判据：页面无「实盘」「分钟线」「L2」「逐笔」类能力词。

## 8 非目标

- 不做参数寻优 / 网格搜索 UI；不做实时进度推送（仅轮询）；不做归因 / 敏感性 / 蒙特卡洛（analytics 服务不可达）。
