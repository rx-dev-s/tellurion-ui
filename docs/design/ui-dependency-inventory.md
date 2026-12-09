# UI 外部依赖盘点报告（UI 重构输入）

> **状态**: Draft — 供 UI 重做前的依赖确认
> **日期**: 2026-12-09
> **取证方式**: 逐仓扫路由注册源码（不是只读文档）+ core `openapi.yaml` + 现仓 `web/src/api/` 消费面
> **不改变任何既有契约**：本报告只盘点「UI 能用什么、依赖住在哪、哪些拿不到」，不改 `api-schema.md` 的消费面定义，也不复制 `openapi.yaml`。

---

## 0. 怎么读这份报告

- **§1** 是结论：重做 UI 之前必须先知道的 9 件事。
- **§2** 是依赖分类模型：UI 实现究竟依赖哪几类外部东西。
- **§3** 是可达性地图：浏览器到底能打到哪些服务（这决定哪些后端能力「有也用不了」）。
- **§4** 是逐族依赖清单（端点级，带后端位置与 UI 现状）。
- **§5** 是 User Flow → 依赖映射（F1–F18 的当前真实能力，含已闭合/仍缺）。
- **§6** 是缺口分诊（A 后端没有 / B 有但不可达 / C 可达到未入契约 / D 可达但 UI 未消费）。
- **§7** 是渲染语义硬约束（不是 API 形状，但错了会让 UI 说谎）。
- **§8** 是对重构的依赖分层建议；**§9** 是扫描方法与证据位置。

---

## 1. 结论摘要

1. **浏览器只有一个后端入口：`analysis-service :8085`。** 生产由 nginx 把 `/api/*` 整体反代过去（`tellurion-ui:deploy/nginx-spa.conf:49`），dev 由 Vite 只代理 `localhost:8085`（`tellurion-ui:web/vite.config.ts` 的 `server.proxy`）。**不存在**前端直连 data / ai / risk / strategy / analytics / broker / orchestration 的生产路径。
2. **契约唯一真相是 core 的 `openapi.yaml`（118 个 path，`//go:embed` 后由 `GET /api/openapi.yaml` 直出）**，UI 不复制。`copilot` / `pipeline` 两族在契约里是具体路径；`explore` / `tools` 只有「族根 + 通配」（`/api/explore/{path}`、`/api/tools/{path}`），子路径以 agent 仓注册为准 —— 这是历史缺口 G7 的现状，不是「契约已完备」。
3. **研究主线所需的「四干预」已全部有真实端点**：叫停 / 指方向 / 追问 / 标记（`tellurion-agent:cmd/ai/handlers_explore.go:396-410`），经 core `/api/explore/*` 反代可达。原缺口 G2/G3/G4 已闭合。
4. **拍板/采纳台账（G6）已落地**：`POST /api/pipeline/adoption` + `GET /api/pipeline/calibration`（agent），UI 审阅台已在消费（`web/src/api/pipeline.ts`）。摘要排序（G1）仍为**前端近似**，后端没有排序聚合端点。
5. **五个有 HTTP 面的后端服务对浏览器不可达**：orchestration（run 队列 / 研究协议 / 晋级账本 / 双跑 / 五维监控）、strategy（策略定义 CRUD / 版本 / 构建 / promote）、risk（规则 CRUD / 快照 / 黑名单）、analytics（归因 / 敏感性 / 蒙特卡洛报告）、broker（下单网关）。**它们的能力今天只能通过 core 已暴露的等价面（风控裁决、执行薄壳）或完全不进 UI。**
6. **`POST /api/strategies/{id}/versions/{hash}/promote` 在 core 不存在**（core 策略路由是只读注册表，`tellurion:cmd/analysis/handlers_strategy.go:20-34`）。UI 已写好调用（`web/src/api/strategy.ts`），今天会拿 404 —— 这是「有入口、无路由」的典型缺口，重做时要么补网关反代，要么把入口降级为只读。
7. **实时推送只有两条，且都是 SSE**：`GET /api/sync/jobs/{id}/progress`（UI 已用）与 `GET /api/explore/runs/{id}/stream`（agent 已实现，UI 仍轮询）。行情侧无任何推送，产品边界（日频）不变。
8. **异步回测依赖部署配置**：未设 `ORCHESTRATION_URL` 时 `POST /api/backtest` 的 async 分支直接 503 且点名缺配置（`tellurion:cmd/analysis/handlers_backtest.go:268-272`）。UI 不能假设「提交即异步」。
9. **鉴权是启动期三态裁决**（全闸 / 写面 503 / 显式放开），UI 必须按 `GET /api/auth/status` 的真实形态渲染，不能假设永远有登录。

---

## 2. UI 实现需要的依赖分类

| 类别 | UI 侧需要它做什么 | 后端对应物 | 备注 |
|---|---|---|---|
| **HTTP 读面** | 列表 / 详情 / 报告 / 读数 | 各服务 GET | 契约在 core `openapi.yaml`；部分在反代后面 |
| **HTTP 写面** | 提交回测 / 下单 / 触发同步 / 采纳 / 干预 | 各服务 POST/PUT/DELETE | 至少 `trader` 或 `admin`；服务间另有 `service` 档 |
| **认证与角色** | 登录态、刷新、`/me`、admin 面可见性 | `/api/auth/*` + 启动三态 | 前端只做展示级隐藏，不做授权判定 |
| **异步作业协议** | 提交 → 拿 id → 轮询/订阅 → 终态 | 回测 / copilot / pipeline / 因子计算 / sync job | 禁止假设同步返回；写操作不自动重发 |
| **实时推送** | 进度条 / 观察台增量 | 仅 sync job SSE、explore run SSE | 需抽象成单一 subscription 层 |
| **证据坐标** | 数字旁质问 → 原始记录 | `GET /api/evidence/{content_hash}` | 背靠 data 的 `ingest.raw` |
| **血缘 / 数据版本** | 报告可追溯性面板 | `/api/backtest/{id}/provenance`、`/api/datasets/{hash}` | 缺失时显示「未登记」，不补 0 |
| **静态资源与构建** | SPA 托管、字体、图标 | nginx / Vite | 字体已自托管（`docs/odr/001-font-self-hosting-latin-subset.md`） |
| **契约文件** | 类型对齐、联调 | `GET /api/openapi.yaml` | 只读、不复制、不手改 |
| **探针与可观测** | 健康角标 / 运维页 | `/healthz` `/readyz` `/metrics` | `/metrics` 无鉴权，UI 一般不用 |

---

## 3. 可达性地图（浏览器视角）

| 服务 | 端口 | 浏览器可达？ | 路径 | 依据 |
|---|---|---|---|---|
| **analysis-service（core）** | 8085 | ✅ 唯一入口 | `/api/*`、`/healthz`、`/readyz`、`/metrics` | `tellurion:cmd/analysis/main.go:377-620` |
| data-service | 8081 | ✅ 仅经 core 反代 | `/api/sync/*`（整族反代，含 SSE）、`/api/evidence/{hash}`、`/api/datasets/{hash}`、`/api/ohlcv/{symbol}`、`/api/v1/ohlcv/bulk`、`/api/stocks/count`、`/api/ingest/*` | `tellurion:cmd/analysis/handlers_proxy.go:63-230` |
| ai-service（agent） | 8086 | ✅ 仅经 core 反代 | `/api/{copilot,pipeline,explore,tools}` 及通配 | `tellurion:cmd/analysis/handlers_ai_proxy.go:71-79` |
| **risk-service** | — | ❌ | 规则 CRUD / 快照 / 审计 / 黑名单 / 熔断 / 监控 | `tellurion-risk:internal/httpapi/api.go:90-125`；core 只保留同步裁决与 `/api/risk/*` 计算面 |
| **strategy-service** | — | ❌ | 定义 CRUD / 版本 / 构建 / validate / promote / lifecycle / frozen-state | `tellurion-strategy:internal/httpapi/api.go:139-175` |
| **analytics-service** | — | ❌ | 指标 / 归因 / 敏感性 / 蒙特卡洛 / 各类内容寻址报告 | `tellurion-analytics:internal/httpapi/api.go:62-102` |
| **broker-gateway** | — | ❌ | `/api/broker/*` 下单 / 撤单 / 持仓 / 成交 / 结算 / 紧急平仓 | `tellurion-broker:internal/httpapi/httpapi.go:72-79`；core 执行面走 `pkg/brokerhttp` 客户端 |
| **orchestration-service** | — | ❌ | `/api/runs/*`、`/api/research/*`、`/api/promotions/*`、`/api/dual-runs/*`、`/api/evidence-bundles/*` | `tellurion-orchestration:internal/httpapi/api.go:323-422`；core 仅作为客户端（异步回测提交、champion 证据包读取） |
| PostgreSQL | 5432 | ❌（禁区） | — | UI 禁止任何形态直连（`AGENTS.md` §3） |

**推论**：重做 UI 时，凡是依赖 risk / strategy / analytics / broker / orchestration 原生面的设计，都必须先回答「core 是否补反代」；没有反代就只能是纸面设计。

> **口径提醒**：core 的 `cmd/paperday`（paper 日更 / 再验证源）默认也监听 `:8086`，与 ai-service 默认端口冲突（`tellurion:cmd/paperday/main.go:26-56`，靠 `-addr` / `PAPERDAY_ADDR` 错开）。它同样不在 :8085 网关后面，浏览器不可达。

---

## 4. 依赖清单（按功能族）

> 列含义：`方法 路径` / 鉴权档 / 后端注册位置 / UI 现状。鉴权档取 `tellurion:cmd/analysis/route_policy.go`：Public / Admin / ReadOnlyPOST / ReadOnlyGET / Service / Trader（其余已认证读面）。

### 4.1 认证与用户

| 端点 | 鉴权 | 后端位置 | UI 现状 |
|---|---|---|---|
| `POST /api/auth/login` | Public | `cmd/analysis/handlers_auth.go:19` | ✅ `api/auth.ts` |
| `POST /api/auth/refresh` | Public | `handlers_auth.go:20` | ✅ `api/authToken.ts` |
| `POST /api/auth/bootstrap` | Public | `handlers_auth.go:25` | ✅ 首次引导 |
| `GET /api/auth/status` | 公开（无凭据可调） | `handlers_auth.go:24` | ✅ 决定 open-access / 登录形态 |
| `GET /api/auth/me` | 已认证 | `handlers_auth.go:31` | ✅ |
| `POST/GET /api/auth/admin/users` | Admin | `handlers_auth.go:39-40` | ✅ 系统管理页 |
| `GET /api/auth/admin/audit` | Admin | `handlers_auth.go:41` | ✅ |

### 4.2 健康 / 契约 / 可观测

| 端点 | 说明 | 位置 |
|---|---|---|
| `GET /healthz`、`GET /health`（deprecated 别名）、`GET /api/health`（deprecated） | 存活探针 | `cmd/analysis/main.go:404-408` |
| `GET /readyz`、`GET /api/readyz` | 就绪（库可连 + 建表到位） | `cmd/analysis/readyz.go:64-65` |
| `GET /metrics` | Prometheus（无鉴权，设计如此） | `main.go:418` |
| `GET /api/v1` | 路由自描述索引（请求时按 `router.Routes()` 生成） | `main.go:424` |
| `GET /api/openapi.yaml`、`GET /api/docs` | 契约 + Swagger UI | `cmd/analysis/handlers_openapi.go:51-52` |

UI 依赖：`api/market.ts` 用到 `/api/health`（**注意它是 deprecated 别名**，重做时建议迁到 `/healthz`）。

### 4.3 回测与运行

| 端点 | 鉴权 | 后端位置 | UI 现状 |
|---|---|---|---|
| `POST /api/backtest`（`mode=sync/async`） | Service（trader/admin 亦可） | `handlers_backtest.go:224` | ✅ 同步 5min 超时；异步需编排 |
| `GET /api/backtest`（列表，`limit`） | 已认证 | `handlers_backtest.go:211` | ✅ |
| `GET /api/backtest/{id}` | 已认证 | `handlers_backtest.go:554` | ✅ 状态三值 |
| `GET /api/backtest/{id}/monitor` | 已认证 | `handlers_backtest.go:569` | ✅ `api/monitor.ts` |
| `GET /api/backtest/{id}/report` | 已认证 | `handlers_backtest.go:571` | ✅ |
| `GET /api/backtest/{id}/trades` | 已认证 | `handlers_backtest.go:609` | ✅ |
| `GET /api/backtest/{id}/equity` | 已认证 | `handlers_backtest.go:647` | ✅ |
| `GET /api/backtest/{id}/export/{format}` | 已认证 | `handlers_backtest.go:683` | ✅（html） |
| `GET /api/backtest/{id}/provenance` | ReadOnlyGET | `handlers_backtest_provenance.go:70` | ✅ 血缘面板 |
| `GET /api/backtest/compare?ids=` | 已认证 | `handlers_backtest.go:723` | ✅ 对比页 |
| `GET /api/runs/{id}/portfolio-snapshot`、`/factor-exposures` | ReadOnlyGET | `handlers_analysis_artifacts.go:42-44` | ❌ UI 未消费（analytics 服务间读面） |
| legacy `/backtest*`、`/orders*` 根路径 | 同 `/api/*` 口径 | `handlers_backtest.go:839-859`、`handlers_execution.go:348-353` | 不建议新 UI 使用 |

### 4.4 Walk-forward 与批量

| 端点 | 鉴权 | 位置 | UI 现状 |
|---|---|---|---|
| `POST /api/walkforward` | Service | `handlers_walkforward.go:37` | ✅ |
| `POST /api/walkforward/window-lock` | Service | `handlers_walkforward.go:41` | ❌ UI 未消费（编排侧签发口） |
| `POST /api/walkforward/metrics` | ReadOnlyPOST | `handlers_walkforward.go:46` | ❌ UI 未消费 |
| `POST /api/batch` | Trader | `handlers_batch.go:31` | ✅ |
| `GET /api/batch/{batch_id}`、`/export/{format}` | 已认证 | `handlers_batch.go:32-33` | ✅（csv 导出后端 501，页面不画） |

### 4.5 策略 / 基线 / 晋级

| 端点 | 鉴权 | 位置 | UI 现状 |
|---|---|---|---|
| `GET /api/strategies`、`GET /api/strategies/{id}` | 已认证 | `handlers_strategy.go:20-34` | ✅（**只读**运行时注册表） |
| `GET /api/champion/freeze` | 已认证 | `handlers_champion.go:103` | ✅（503 三码 = 不可判定，不当「未冻结」） |
| `GET /api/champion/strategies/{strategy}/stage`、`/transitions/{to}` | 已认证 | `handlers_champion.go:104-105` | ❌ UI 未消费 |
| `POST /api/strategies`（定义写入） | — | **core 无此路由** | ⚠️ UI `api/strategy.ts` 有调用，实际会 404 |
| `POST /api/strategies/{id}/versions/{hash}/promote` | — | **core 无此路由**（在 strategy 服务 `api.go:148`） | ⚠️ UI 有调用、路由未开通 |
| 定义 / 版本 / 构建 / lifecycle / frozen-state | — | strategy 服务 `api.go:139-175` | ❌ 浏览器不可达 |

### 4.6 因子

| 端点 | 鉴权 | 位置 | UI 现状 |
|---|---|---|---|
| `GET /api/factor-analytics/factors` | 已认证 | `handlers_factor_analytics.go:67` | ✅ |
| `GET /api/factor-analytics/factors/{factor}/returns` | 已认证 | `:68` | ✅ |
| `GET /api/factor-analytics/factors/{factor}/ic` | 已认证 | `:69` | ✅ |
| `POST /api/factor-analytics/compute` | Admin | `:70` | ❌ UI 未消费 |
| `GET/POST /api/factor/registrations` | GET 已认证 / POST Admin | `handlers_factor_ledger.go:49`、`handlers_factor_registration.go:70` | ❌ UI 未消费 |
| `GET /api/factors/{factor_name}` | — | 退役 410 `factor_http_surface_retired`（`handlers_proxy.go:277`） | `/factors` 已降级为说明页 |

### 4.7 AI 研究主线（agent，经 core 反代）

| 端点 | 方法 | UI 现状 |
|---|---|---|
| `/api/copilot/generate`、`/generate/{job_id}`、`/stats` | POST/GET | ✅ 策略库 Copilot tab |
| `/api/pipeline/run`、`/jobs`、`/jobs/{id}`、`/experiments/count` | POST/GET | ⚠️ UI 只消费 `adoption` / `calibration` |
| `/api/pipeline/adoption` | POST | ✅ 采纳台账（G6） |
| `/api/pipeline/calibration` | GET | ✅ 校准驾驶舱 |
| `POST /api/explore/runs` | POST | ✅ 给方向 |
| `GET /api/explore/runs/{runID}` | GET | ✅ 轮询 |
| `GET /api/explore/runs/{runID}/stream` | GET(SSE) | ❌ UI 未用（仍轮询） |
| `GET /api/explore/runs/{runID}/research-contexts` | GET | ❌ UI 未用 |
| `POST /api/explore/runs/{runID}/stop` | POST | ✅ 叫停 |
| `POST /api/explore/runs/{runID}/steer` | POST | ✅ 指方向（G2 已闭） |
| `POST /api/explore/runs/{runID}/attempts/{seq}/ask` | POST | ✅ 追问（G3 已闭） |
| `POST /api/explore/runs/{runID}/attempts/{seq}/mark` | POST | ✅ 标记（G4 已闭） |
| `GET /api/explore/review/pending` | GET | 供 core 聚合读面调用 |
| `GET /api/review/pending`（core 聚合） | GET | ✅ 顶栏待审数（`handlers_review_pending.go:150`） |
| `/api/tools`、`/api/tools/{name}` | GET/POST | ❌ UI 未消费（工具注册表） |

> 反代位置：`cmd/analysis/handlers_ai_proxy.go:71-79`；agent 注册位置：`tellurion-agent:cmd/ai/handlers_explore.go:396-410`、`handlers_pipeline.go:165-170`、`handlers_copilot.go:49-121`、`handlers_tools.go:107-110`。
> **契约缺口**：`copilot` / `pipeline` 的具体路径已进 `openapi.yaml`；`explore`（stop/steer/ask/mark/stream/research-contexts/review-pending）与 `tools` 只有族根 + 通配 —— G7 仍在。

### 4.8 行情 / 选股 / 数据集 / 证据

| 端点 | 鉴权 | 后端 | UI 现状 |
|---|---|---|---|
| `GET /api/ohlcv/{symbol}` | 已认证 | core 反代 data `handlers_proxy.go:128` | ✅ |
| `POST /api/v1/ohlcv/bulk` | ReadOnlyPOST | `handlers_proxy.go:146` | ❌ UI 未消费（agent 行情查询用） |
| `GET /api/market/index` | 已认证 | core 本地 `handlers_market_index.go:86` | ✅ |
| `POST /api/screen` | Trader | core 本地 `handlers_screen.go:59` | ✅ |
| `GET /api/stocks/count` | 已认证 | `handlers_proxy.go:222` | ✅（`null` ≠ 0 口径） |
| `GET /api/fundamental/{symbol}` | ReadOnlyGET | `handlers_fundamental.go:42` | ❌ UI 未消费 |
| `GET /api/datasets/{hash}` | 已认证 | `handlers_proxy.go:124` | ✅ 数据快照面板 |
| `GET /api/evidence/{content_hash}` | 已认证 | `handlers_proxy.go:113` | ✅ 证据质问 |
| `POST /api/ingest/points` | Trader | `handlers_proxy.go:193` | 机器写面，UI 不应出现 |
| `POST /api/ingest/raw` | Trader（410 退役壳） | `handlers_proxy.go:188` | 不出现 |

data 服务侧另有浏览器不可达的读面：`/datasets/resolve`、`/datasets/{hash}/export`、`/datasets/{hash}/identity`、`/declared/{data_type}`、`/stocks`、`/index/{code}/constituents`、`/api/v1/trading/calendar`、`/api/v1/stocks/{symbol}`、`/api/v1/stocks/listing-windows`（`tellurion-data:internal/httpapi/server.go:134-211`）。其中日历与上市窗口是**被 UI 间接需要但没有反代**的典型：`/api/v1/trading/calendar` 目前只有 agent 走。

### 4.9 数据面作业（sync / datasource）

经 core `Any /api/sync/*path` 整族反代（含 SSE，`handlers_proxy.go:63-74`），data 侧注册见 `tellurion-data:internal/httpapi/server.go:184-211`：

- 作业：`POST/GET /api/sync/jobs`、`GET /api/sync/jobs/{id}`、`GET /api/sync/jobs/{id}/progress`（**SSE**）、`POST /api/sync/jobs/{id}/cancel`、`POST /api/sync/jobs/{id}/retry`
- 自省：`GET /api/sync/workers`、`GET /api/sync/scheduler/stats`
- 排程：`POST/GET /api/sync/schedules`、`PUT/DELETE /api/sync/schedules/{id}`、`POST /api/sync/schedules/{id}/toggle`、`POST /api/sync/schedules/{id}/run`
- 数据源状态（core 本地读）：`GET /api/datasource/status`、`/health`（`handlers_datasource.go:21-38`）

UI 现状：全部已消费（`api/sync.ts`、`stores/sync.ts`）。**唯一 SSE 真实用例**就在这里。

### 4.10 风控 / 执行 / 信号 / 告警

| 端点 | 鉴权 | 位置 | UI 现状 |
|---|---|---|---|
| `POST /api/risk/calculate_position`、`/detect_regime`、`/check_stoploss`、`/router_decision` | ReadOnlyPOST | `handlers_risk.go:112-120` | ❌ 全未消费 |
| `GET /api/risk/metrics`、`GET /api/risk/breaker` | 已认证 | `handlers_risk.go:115-117` | ❌ 未消费 |
| `GET/POST /api/execution/orders`、`GET /orders/{id}`、`POST /orders/{id}/cancel` | 读已认证 / 写 Trader | `handlers_execution.go:330-337` | ✅ |
| `GET /api/execution/positions`、`/account` | 已认证 | `handlers_execution.go:336-337` | ✅ |
| `POST /api/execution/emergency-flatten` | Trader（另需 bearer token，空则 503） | `handlers_execution.go:343` | ✅ 二次确认 |
| `GET/POST /api/signals` | 读已认证 / 写 Trader | `handlers_signals.go:82-83` | ✅ 只读观测 |
| `GET /api/alerts/history`、`/stats`、`POST /api/alerts/force-check` | 读已认证 / 写 Trader | `handlers_alert.go:139-141` | ✅ |

**下单返回的 `risk_chain`**：201/422 都带，形状以 core `openapi.yaml` 为唯一真相；`not_evaluated` 不得渲染成 `pass`。

### 4.11 合规

`/api/compliance/check`、`/requirements`、`/boards`、`/abnormal/run`、`/report/daily`、`/divestment/check`、`/divestment/{holder-types,methods,rules}`（`handlers_compliance.go:97-108`）。UI 9 条全部已消费（`api/compliance.ts`）。

### 4.12 行业 / 宏观

`GET /api/industry/tree`、`/edges`、`/vitality`、`/industry/etf/{etf_code}/constituents`、`GET /api/macro/series`（`handlers_industry.go:74-77`、`handlers_macro.go:77`）。**按 2026-11-13 裁决：仅 API，UI 不设页面/入口**。今天 UI 零消费。

### 4.13 运维与系统面

| 端点 | 位置 | UI 现状 |
|---|---|---|
| `GET /api/plugins`、`/active`、`/{name}`、`/watch-dir`；`POST /load`、`/{name}/unload`、`/{name}/reload`、`/reload`、`/load-all`、`/watch-dir`（Admin） | `handlers_plugin.go:38-203` | ✅ 系统管理页 |
| `GET /api/reconciliation/{latest,history,config}`、`POST /run` | `handlers_reconciliation.go:49-52` | ❌ 未消费 |
| `GET /api/listing-windows/status` | `handlers_listing_status.go:35` | ❌ 未消费 |
| `POST /api/paper/revalidation-sources` | openapi `:3620`（⚠️ 由 `cmd/paperday` 提供，**不在** analysis :8085 网关） | ❌ UI 不可达 |
| `POST /api/expression/validate`、`GET /api/expression/catalog` | `handlers_expression.go:58-59` | ❌ 未消费（表达式编辑器可用） |

---

## 5. User Flow → 依赖映射（2026-12-09 现状）

> 基线是 `docs/design/user-flows.md`（v1.1）；下表只写「今天真实可达的能力」与差异，不重复原文档的 UX 论述。

| Flow | 节点 | 依赖端点 | 状态 |
|---|---|---|---|
| **F1 给方向** | 启动一轮探索 | `POST /api/explore/runs` | ✅ |
| **F2 看摘要** | run 列表 / 详情 / 待审数 | `GET /api/explore/runs/{id}`、`GET /api/review/pending` | ⚠️ 排序仍前端近似（G1 未闭） |
| **F3 四干预** | 叫停/指方向/追问/标记 | `stop` / `steer` / `attempts/{seq}/ask` / `attempts/{seq}/mark` | ✅ 四条全有 |
| **F4 深挖回放** | attempts 序列 | `GET /api/explore/runs/{id}`（attempts） | ⚠️ 深查询端点仍无（G5） |
| **F5 裁决阅读** | verdict 六维 | run status 载荷 | ✅ 渲染契约不变（`unassessed` 显式） |
| **F6 证据质问** | 数字 → 原始记录 | `GET /api/evidence/{content_hash}` | ✅ |
| **F7 拍板采纳** | 采纳/搁置/否决 + 理由 + 概率快照 | `POST /api/pipeline/adoption` | ✅ G6 已闭；**入策略资产库不可达**（strategy 服务） |
| **F8 状态机** | completed/invalid/failed | `/api/backtest/{id}` 三值 | ✅ |
| **F9 手动回测** | 表单 → job → 报告 | `/api/backtest*` | ✅（async 需编排配置） |
| **F10 对比** | 多结果对比 | `/api/backtest/compare` | ✅ |
| **F11 策略库** | 列表 / 编辑 / 生成 / 入库 | `GET /api/strategies`、`/api/copilot/*`；写/版本/promote **不可达** | ⚠️ 只能做「只读库 + 生成」，不能真入库 |
| **F12 因子研究** | 列表 / 分位收益 / IC | `/api/factor-analytics/*` | ✅；计算触发（Admin）未接 UI |
| **F13 数据管理** | 作业/排程/质量/数据源 | `/api/sync/*`、`/api/datasource/*` | ✅ |
| **F14 选股与市场** | 筛选 / 行情 / 指数 / 票池读数 | `/api/screen`、`/api/ohlcv/{symbol}`、`/api/market/index`、`/api/stocks/count` | ✅ |
| **F15 告警与健康** | 告警历史/统计/强制检查 | `/api/alerts/*` | ✅；策略健康（regime/drift 周报）**未建** |
| **F16 执行与账户** | 订单/持仓/账户/紧急平仓 | `/api/execution/*`、`/api/signals` | ✅ 纸面；不得暗示实盘 |
| **F17 合规** | 适当性/异常交易/日报/减持 | `/api/compliance/*` | ✅ |
| **F18 系统管理** | 鉴权/用户/审计/插件 | `/api/auth/*`、`/api/plugins/*` | ✅；行业/宏观仅 API，无 UI 入口 |

---

## 6. 缺口分诊

### A. 后端确实没有（要新能力）

| ID | 缺口 | 阻塞 |
|---|---|---|
| G1 | 摘要聚合/排序端点（高原面积 × 因果强度） | 审阅台只能前端近似排序 |
| G5 | 实验日志深查询 | 回放只能吃 run 详情里的 attempts |
| — | 策略健康（regime / drift / 周报） | F15 健康页无法建 |
| — | 采纳 → 策略资产落库的可用链路 | F7 的终点断在 strategy 服务 |

### B. 后端有、但浏览器不可达（要么补 core 反代，要么裁决「不出 UI」）

| 能力 | 原生服务 | 影响 |
|---|---|---|
| run 队列列表/详情/取消、父作业、研究协议、晋级账本、双跑、五维监控、再验证 | orchestration | 「运行中心 / 研究协议 / 晋级」类页面全部做不了 |
| 策略定义 CRUD / 版本 / 构建 / validate / promote / lifecycle / frozen-state | strategy | 策略库只能只读 + 404 的 promote |
| 风控规则 CRUD / 快照 / 审计 / 黑名单 / 熔断指令 | risk | 风控治理页做不了（core 只有计算型 `/api/risk/*`） |
| 归因 / 敏感性 / 蒙特卡洛 / 各类报告 | analytics | 分析报告只能看回测报告内嵌指标 |
| 券商网关账本（成交/结算/资金） | broker | 账户页只能看 core 执行薄壳 |

### C. 可达但未入契约

- `explore` / `tools` 两族的具体子路径未入 openapi（契约里只有 `/api/explore/{path}`、`/api/tools/{path}` 通配）——G7。
- `POST /api/strategies`、`POST /api/strategies/{id}/versions/{hash}/promote` **既不在 openapi 也不在 core 路由表**，而 UI 已有调用 —— 「UI 先写了、后端没开」。

### D. 可达但 UI 未消费（重做时的增量机会）

`/api/risk/*`（5 条）、`/api/industry/*`（4 条）、`/api/macro/series`、`/api/expression/catalog`、`/api/expression/validate`、`/api/factor/registrations`（读）、`/api/factor-analytics/compute`、`/api/champion/strategies/{s}/stage|transitions/{to}`、`/api/walkforward/window-lock|metrics`、`/api/runs/{id}/portfolio-snapshot|factor-exposures`、`/api/fundamental/{symbol}`、`/api/v1/ohlcv/bulk`、`/api/reconciliation/*`、`/api/listing-windows/status`、`/api/explore/runs/{id}/stream`（SSE）、`/api/explore/runs/{id}/research-contexts`、`/api/tools*`、`/api/pipeline/{run,jobs,jobs/{id},experiments/count}`。

---

## 7. 渲染语义硬约束（重做 UI 时必须继承）

1. **三值状态**：`completed` / `invalid`（警示 + `invalid_reasons`）/ `failed`；**禁止以 `result.id` 存在判成功**。
2. **`null` 与 `0` 不同义**：`null` = 没有读数；`0` = 读数为 0。缺失键 = 「未读取」，不补 0（`web/src/utils/format.ts` 的 `isMissingReading`）。
3. **`not_evaluated` 不是 `pass`**：闸门链、五维监控、代理指标一律单独一档；`verdict`/`summary` 独立成条，不从明细反推。
4. **`503` 不等于「否」**：`/api/champion/freeze` 的 503 三码 = 不可判定；`/api/risk/breaker` 读失败 = `unknown`；数据版本缺失 = 「未登记」。三者都不得画成默认值。
5. **写操作不自动重发**；异步 job 必须「提交 → id → 轮询/订阅 → 终态」，404/409 原样展示。
6. **403 不隐藏入口**（可解释性优先）；401 清 token 跳登录，不无限重试。
7. **证据坐标缺失要显式说「无法回溯」**，不做无坐标的假质问入口。
8. **AI 产出是提案**：视觉与确定性数据分离，不用「推荐/建议买入」类措辞。
9. **不出现**：分钟线 / 盘中时点 / L2 / 逐笔 / 实盘执行网关 / 实时行情流（产品边界，见 `docs/design/user-flows.md` §1.5）。

---

## 8. 对重构的依赖分层建议

```
pages/  ──只用──►  composables（页面编排、轮询/订阅生命周期）
                        │
                        ▼
                   stores/（缓存、状态机）
                        │
                        ▼
   api/（唯一出网点）──┬─ client.ts        统一 baseURL / token / 错误规范化 / 401 刷新
                      ├─ subscription.ts  轮询与 SSE 共用接口（现为 stores/sync.ts 内联）
                      ├─ auth / backtest / market / sync / explore / pipeline / ...
                      └─ types/           形状对齐 openapi（不手改契约）
```

- **单一出网点**必须保留：重做时最容易犯的错是页面里直接 `fetch`，会把 token/错误口径打散。
- **订阅层收口**：把 sync 的 EventSource 与 explore 的轮询抽成同一 subscription 接口；explore 的 `stream` 端点已可用，未来切换不需要改页面。
- **类型来源**：只从 `GET /api/openapi.yaml` 派生；四族 AI 反代子路径在契约补齐前，类型以 agent 的 `docs/api-schema.md` 为跨仓参照（纯文本引用 `tellurion-agent:docs/api-schema.md`）。
- **能力探测**：页面不要假设 champion / 风控 / 编排一定接线；503 与 `not_evaluated` 是常态分支。

---

## 9. 扫描方法与证据位置

| 对象 | 方法 | 位置 |
|---|---|---|
| core 路由 | 扫 `router.GET/POST/...` 注册 | `tellurion:cmd/analysis/main.go:377-620` 及各 `handlers_*.go` |
| 鉴权档 | 逐条策略表 | `tellurion:cmd/analysis/route_policy.go:21-216` |
| 契约 | `openapi.yaml` 的 `paths:`（118 个） | `tellurion:docs/openapi.yaml` |
| 反代 | AI 四族 + data 族 | `tellurion:cmd/analysis/handlers_ai_proxy.go:48-82`、`handlers_proxy.go:35-240` |
| agent | 路由注册 | `tellurion-agent:cmd/ai/handlers_{explore,pipeline,copilot,tools}.go` |
| data | 路由表 | `tellurion-data:internal/httpapi/server.go:134-211` |
| orchestration | 路由注册 | `tellurion-orchestration:internal/httpapi/api.go:323-422`、`dualrun.go:40-44` |
| strategy | 路由注册 | `tellurion-strategy:internal/httpapi/api.go:139-175` |
| risk | 路由表 | `tellurion-risk:internal/httpapi/api.go:90-125` |
| analytics | 路由表 | `tellurion-analytics:internal/httpapi/api.go:62-102` |
| broker | 路由注册 | `tellurion-broker:internal/httpapi/httpapi.go:72-79` |
| UI 现状 | 页面 / 路由 / 消费面 | `c:\Users\ruoxi\Workspace\tellurion-ui\web\src\router\index.ts`、`web/src/api/*.ts`、`docs/ARCHITECTURE.md` §3.1 |
| 部署形态 | nginx 反代 / 探针 | `c:\Users\ruoxi\Workspace\tellurion-ui\deploy\nginx-spa.conf` |

### 已知不确定项（不混入结论）

- 未逐一核对所有部署形态（compose profile / k8s）是否都设置 `ORCHESTRATION_URL`、`AI_SERVICE_URL`、`data_service.url`；本报告只确认「代码在缺失时 503 且点名」的行为。
- `tellurion-data` 路由实测 35 条（含 3 条 `/internal/research/*`），与其 `AGENTS.md` 记的「31 条」存在口径差；本报告以源码为准，未追溯口径变更原因。
- `tellurion-agent` 的 `GET /api/explore/runs/{runID}/stream` 是否在全部部署模式（含鉴权三态）下都放开 SSE，未做真栈验证；UI 今天也未消费。
- 各服务实际监听端口（risk / strategy / analytics / broker / orchestration）未从 `deploy/compose` 逐项核对，本报告只关心「浏览器是否可达」，结论不依赖具体端口号。

---

## 更新记录

| 日期 | 变更 |
|---|---|
| 2026-12-09 | 初版：逐仓源码扫路由 + openapi + UI 消费面，产出 UI 重构的外部依赖盘点与缺口分诊 |
