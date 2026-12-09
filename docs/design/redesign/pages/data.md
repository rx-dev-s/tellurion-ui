# 页面 · 数据管理 / 选股与市场

> 路由 `/data-sync` · `/screener` · 文件 `pages/DataSync.vue` · `pages/Screener.vue` · 依赖族 4.8 / 4.9

---

## 1 目标与用户故事

- **数据管理 = 作业控制台**：一条可筛可续的队列、一块排程管理、一组真实 worker/scheduler 读数；屏幕上每个数都能指到一条端点或明写「未摄取」。
- **选股与市场**：按条件筛标的、看行情与指数；票池读数不许把「没读到」画成 0。

## 2 路由与深链

| 路由 | 深链 | 说明 |
|---|---|---|
| `/data-sync` | `?job=<job_id>`（**本轮新增**） | 作业详情可直链 |
| `/screener` | 无 | 筛选条件不落 URL（本轮不加，避免 e2e 锚点变动） |

## 3 区块布局

**数据管理**

```
┌──────────────────────────────────────────────────────────────┐
│ 作业队列（筛选：状态/类型）· 行内：详情 / 取消 / 重试            │
├───────────────────────────────┬──────────────────────────────┤
│ 排程管理（CRUD / toggle / run）│ 读数区：workers · scheduler    │
├───────────────────────────────┴──────────────────────────────┤
│ 数据源状态与健康 · 导入表单 · 数据质量 · 数据快照（按 hash）     │
└──────────────────────────────────────────────────────────────┘
```

**选股与市场**

```
┌───────────────────────┬──────────────────────────────────────┐
│ 筛选表单               │ 结果表（行内：看行情 / 去回测预填）      │
├───────────────────────┴──────────────────────────────────────┤
│ 行情（K 线/日线）· 指数读数 · 票池读数（count，null≠0）          │
└──────────────────────────────────────────────────────────────┘
```

## 4 组件与状态

| 区块 | 复用 | 关键语义 |
|---|---|---|
| 作业队列 | `sync/JobQueuePanel.vue` | 取消 / 重试后**回读**该作业最新状态，不乐观更新；详情走侧滑 |
| 排程 | `sync/SchedulePanel.vue` | cron 表达式**原样透传后端校验**（`ErrInvalidCron` → 400 原文展示）；`is_active=false` 不显示 `next_run_at`；run-now 后跳到队列看那条新作业 |
| 读数 | `sync/SyncReadoutPanel.vue` | `num_workers` / `registered_types` / `active_schedules` / `total_entries` 走读数四态（P4）；`0/0` 不编诊断文案 |
| 数据源 | `sync/DataSourcePanel.vue` | 状态与健康分开展示 |
| 导入 | `sync/DataImportForm.vue` | 机器写面，UI 只做触发与回执 |
| 质量 / 快照 | `sync/DataQualityPanel.vue`、`backtest/DatasetSnapshotPanel.vue` | 读不到写「未摄取」/「未登记」，不造行 |
| 行情 / 指数 / 票池 | 页面内 | `stocks/count` 的 `null` ≠ `0`；指数读不到写「未读取」 |

## 5 交互

- **全站唯一 SSE**：`GET /api/sync/jobs/{id}/progress`；只挂在单作业进度上（P2）；新增 SSE 使用点必须登记白名单。
- 队列筛选不改变后端语义（筛选参数透传）；分页带 `limit`。
- 取消 / 重试 / run-now / toggle 全部「动作后回读」；失败不自动重发。
- 选股提交 `POST /api/screen`；结果行可跳 `/backtest?strategy=…&stock=…` 预填。

## 6 依赖端点

| 端点 | 用途 | 读不到 / 失败时 |
|---|---|---|
| `POST /api/sync/jobs` · `GET /api/sync/jobs` · `GET /jobs/{id}` | 作业提交 / 列表 / 详情 | 错误态；空队列走空态 |
| `GET /api/sync/jobs/{id}/progress`（SSE） | 单作业进度 | 断流 → 保留上次进度 + 离线标记，恢复后重拉读 |
| `POST /api/sync/jobs/{id}/cancel` · `/retry` | 取消 / 重试 | 4xx/5xx 原样；动作后回读 |
| `GET /api/sync/workers` · `GET /api/sync/scheduler/stats` | 读数 | 四态渲染 |
| `POST/GET /api/sync/schedules` · `PUT/DELETE /{id}` · `POST /{id}/toggle` · `POST /{id}/run` | 排程 | 400 原文展示 |
| `GET /api/datasource/status` · `/health` | 数据源 | 各自独立错误态 |
| `GET /api/datasets/{hash}` | 数据快照 | 「未登记」 |
| `POST /api/screen` | 选股 | 4xx/5xx 原样 |
| `GET /api/ohlcv/{symbol}` | 行情 | 「未读取」 |
| `GET /api/market/index` | 指数 | 「未读取」 |
| `GET /api/stocks/count` | 票池规模 | `null` ⇒ 「未读取」，**不画 0** |
| `GET /api/fundamental/{symbol}` | 基本面（P2，可选） | 未接则不画入口 |

> data 侧 `/api/v1/trading/calendar`、`/api/v1/stocks/listing-windows`、`/datasets/resolve` 等**无 core 反代**，浏览器不可达；本轮不接。

## 7 验收判据（可机械执行）

1. `web/src/a08-boundaries.test.ts` 绿：`new EventSource(` 只出现在 `stores/sync.ts`（唯一 SSE 腿）。
2. 用例：cancel / retry / toggle / run-now 各一条「动作后回读」断言（断请求序列）。
3. 用例：cron 非法时展示后端 400 原文，不前端拦截。
4. 用例：`stocks/count = null` 渲染「未读取」；破坏验证（`null`→0）⇒ 红。
5. 用例：`scheduler/stats` 为 `0/0` 时不出现「调度运行中」「下次执行」类文案。
6. 用例：SSE 断流时保留上次进度并标离线，恢复后只重拉读。
7. 用例：`?job=` 深链能打开对应作业详情。

## 8 非目标

- 不做湖仓 / 集群 / L2 / Parquet / Iceberg / DuckDB / GPU / SLA 类能力；不做实时行情流；不接分钟线；不做交易日历与上市窗口 UI（无反代）。
