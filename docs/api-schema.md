---
status: active
last-verified: 2026-12-15
verified-by: 2026-12-16 UI-V2-W5-V42-RISK-PARAMS-ENTRY：新增 `riskParams.ts`（`GET/PUT /api/risk/manual-order-params`，core ADR-055 已收录 `openapi.yaml` 的 `ManualOrderRiskParamsSnapshot`；缺值 `null` = 未登记不渲染 0、`governance` 优先同屏、`applicable=false` 禁用编辑、`409 stale_value` 提示后刷新、回滚写 `source=rollback`）。此前：2026-12-15 UI-BACKTEST-LOCK-READONLY：补记 `backtest.ts` 已消费 `GET /api/backtest/cost-caliber`（成本口径单源、只读；请求体里的 `slippage_rate` / `commission_rate` 引擎不消费，UI 成本输入恒只读，`locked_params` 的成本两键自动对齐该读面）。此前：2026-12-01 UI-V2-EXECUTION-RISK-CHAIN 订正：`POST /api/execution/orders` 的 `risk_chain` 已由 core 收录进 `openapi.yaml`（`ba5e94c`：`RiskChainReport` / `GateAssessment` / `CreateOrderResponse`，8 个 required 字段、两组枚举、门序版本与哈希），**契约形状以 openapi 为唯一真相**；本仓 `execution.ts` 逐字段复核一致，无差异；此前「openapi 未收录」的缺口卡 `CORE-XREPO-RISK-CHAIN-OPENAPI` 同日撤销。呈现层：总体结论独立成条、`not_evaluated` 单独一档、`risk_chain` 缺席与 `verdict` 缺失一律「读不到」，不从 `gates` 反推。此前：2026-12-01 UI-V2-P1D-V1-BASELINE-STATE：`champion.ts` 新增 V1 冻结状态只读消费（`GET /api/champion/freeze`；200 的布尔 `frozen` 才是判定，503 三码 = 不可判定，不当「未冻结」）。此前：2026-11-30 UI-V2-P1A-PROVENANCE-DISPLAY：`provenance.ts` 新增血缘读面消费（X0 三 hash / seed / 执行口径 / K9 结论；`data_version` 读面未提供时显示「未登记」，不补 0）。此前：2026-11-12 `UI-COPILOT-GATE-SURFACE` a 腿：`web/src/api/strategy.ts` 新增 promote 调用（登录者本人 JWT + `X-Actor`，不用 service token、不代调），消费面表补齐该端点与拒绝口径。此前：2026-11-12 `UI-FACTOR-CITATION-RETIRED`：删除 `web/src/api/factor.ts`（其唯一端点 `GET /api/factors/:name` 已于 2026-11-11 退役为 410 `factor_http_surface_retired`，ADR-037），消费面表同步划除。此前：代码-文档对齐审计（2026-11-11）：逐模块复核 `web/src/api/*.ts` 的实际 URL；`/api/backtest`、`/api/ohlcv`、`/api/datasource/*`、`/api/sync/*`、`/api/explore`、`/api/copilot` 均在 core `openapi.yaml` 有条目；`/api/runs` 仍无消费代码。此前：功能边界固化（三份契约：db / api / dataflow，2026-10-22）
---

# API Schema — tellurion-ui

> **契约地位**：本仓**只消费** API，不生产契约。

契约权威：core 的 `openapi.yaml`。本文件记录的是**消费面**：哪个前端模块调用哪一族端点、依赖哪些语义。
> 本文件是**本仓对外接口的唯一真相源**。代码与它不一致时，先判断谁错：契约错 → 改本文 + 立 ADR；实现错 → 改代码。
> 跨仓消费方（core / agent / ui / 其他服务）按本文件编码，**不读本仓实现**。

## 1. 接口面

### 消费面（`web/src/api/` 模块 → 后端端点族）

| 模块 | 端点族 | 用途 |
|---|---|---|
| `client.ts` | — | 统一 fetch：baseURL、超时、错误规范化、token 注入 |
| `auth.ts` / `authToken.ts` | `/api/auth` | 登录 / 刷新 / 当前用户 |
| `backtest.ts` | 现状：`/api/backtest`、`/api/backtest/cost-caliber`、`/api/ohlcv`；目标：`/api/runs`（orchestration 契约，尚无消费代码） | 提交回测、查进度、取结果、取 OHLCV 行情、读引擎实际成本口径（只读，成本单源） |
| `provenance.ts` | `/api/backtest/{id}/provenance` | run 血缘（X0 三 hash：`run_spec_hash` / `dataset_snapshot_hash` / `risk_rules_hash` + `seed` + 执行口径 + K9 结论）。字段语义归 core `BacktestProvenance`，可空列显式 `null`；`data_version` 读面尚未提供（ODR-075 D2，core 填进 `dataset_snapshot_hash` 后才有值），UI 显示「数据版本未登记」，不补 0。三态错误码：`409 provenance_not_ready` / `404 provenance_not_found` / `500 provenance_missing` |
| `strategy.ts` | `/api/strategies`；promote：`POST /api/strategies/{id}/versions/{hash}/promote` | 策略列表 / 版本 / 选择；promote 走**登录者本人**的 JWT（`Authorization: Bearer …`），并必带 `X-Actor: <用户名>` 进审计。拒绝口径：无/坏 token `401`、角色不足 `403`、路由未开通 `404`、状态机不符 `409`、缺 `X-Actor` `400 actor_required` |
| `champion.ts` | `GET /api/champion/freeze` | V1 基线冻结状态（**只读**）。`200` 的布尔 `frozen` 才是判定；`503` 三码 `freeze_chain_broken` / `freeze_store_unavailable` / `freeze_state_undecidable` = 不可判定，**不得**画成「未冻结」；字段缺失写「未登记」。冻结 / 解冻是受控写操作，本仓无入口 |
| ~~`factor.ts`~~ | ~~`/api/factors`~~ | **已删除（2026-11-12）**：`GET /api/factors/:name` 于 2026-11-11 退役为 `410 factor_http_surface_retired`（ADR-037），本仓无消费；`/factors` 页保留为退役说明页 |
| `market.ts` | `/api/market` | 行情与标的 |
| `sync.ts` | `/api/sync`、`/api/datasource` | 数据同步任务（jobs / schedules / workers / scheduler/stats）与数据源状态 |
| `evidence.ts` | `/api/evidence` | 证据与引用（citation） |
| `copilot.ts` | `/api/copilot` | 自然语言生成（异步 job） |
| `explore.ts` | `/api/explore` | 实验探索（轮询状态，无 SSE 消费） |
| `execution.ts` | `/api/execution` | 实盘 / paper 状态；`POST /api/execution/orders` 的 201 带 `risk_chain`（闸门链总体结论 + 逐门明细，见下「跨仓语义」） |
| `riskParams.ts` | `/api/risk/manual-order-params` | 两个手工单风险参数的**唯一读写面**（ADR-055，2026-12-16）。GET（已认证）返回 `ManualOrderRiskParamsSnapshot`：逐参数 `effective_value` / `effective_source`（`governance` / `runtime_override` / `config_seed` / `not_registered`）/ `stored_value` / `governance_value` / `seed_value` / `applicable` / `effective_hint` + `history[]`；PUT 仅 admin，`{changes:[{key,value,expected_value?}],reason?,source?}`，`200` 返回同形状快照，非法值 `400`，门未接线 `409 gate_not_applicable`，并发期望过期 `409 stale_value`（带 `current`），存储未装配 `503`。缺值一律 `null` = 未登记，**不得**渲染成 0 / 默认值 |
| `compliance.ts` | `/api/compliance` | 合规检测结果 |
| `alerts.ts` | `/api/alerts` | 告警 |

### 关键的跨仓语义（必须与后端一致）

- **`/api/backtest/{id}/provenance`（血缘）**：只读展示，前端不做推算。`dataset_snapshot_hash` 已编码票池 / 区间 / 频率 / 复权口径（读面不单列，UI 不反推）；`risk_rules_hash` 空串 = 未配置；`seed` 的 0 是真实种子；`result_status` 非终态为 `null`。5xx / 网络失败显示「暂不可用」并可重试，**不得**把读面失败画成字段全空的血缘表。
- **`/api/backtest/cost-caliber`（成本口径单源）**：只读，载荷 `slippage_rate` / `commission_rate` / `fill_timing`（+ 可选 `source`），来自 core `Engine.EffectiveCostCaliber()`。UI 以它为**唯一**成本口径来源：`locked_params` 的滑点 / 佣金在回测页 `onMounted` 自动对齐到该值（成交口径仍由用户选），成本输入恒只读 —— 引擎不消费请求体里的 `slippage_rate` / `commission_rate`，可编辑即死旋钮，且与锁定值不一致会被 `locked_params_drift` 拒绝。读面不可用时回落契约常量 0.001 / 0.0003（离线 / 本地开发），读面恢复后重新对齐；面板的 drift 预告同样按该读面判断，不拿常量当第二真相源。
- **`/api/champion/freeze`（V1 冻结）**：`frozen` 必须是布尔；`200 + false` = 日志判定未冻结（不是「基线已验收通过」），`503` = 这次没读到（不是「未冻结」）。UI 不推算冻结状态、不从 `docs/v1-champion.md` 补字段；`events` 为空写「未登记」，不补 0。
- **`POST /api/execution/orders` 的 201 `risk_chain`（闸门链结论）**：**形状以 core `openapi.yaml` 为唯一真相** —— `CreateOrderResponse`（`allOf: OrderResult + { risk_chain?: RiskChainReport }`）、`RiskChainReport`（8 个 required：`preset` / `verdict` / `summary` / `gate_order_version` / `gate_order_hash` / `evaluated` / `not_evaluated` / `gates`）、`GateAssessment`（required `gate` / `class` / `position` / `status`，`reason` 可选）。口径见 `tellurion:docs/design/adr-046-amendment-gate-order.md` §5。三条硬约束：
  - `gates[].status` 三态 `pass` / `reject` / `not_evaluated` **互不顶替**：`not_evaluated` 只表示「本次没判过」，既不是通过也不是拒绝（openapi 明写「客户端不得把它渲染成 `pass`」）；
  - `verdict`（`adjudicated` / `rejected` / `not_adjudicated`）与 `summary` 是 core 给的**总体结论**，UI 原样呈现且独立成条，**不得**从 `gates` 反推或折叠进明细；
  - `risk_chain` 在 `CreateOrderResponse` 里不是 required：core 未接闸门链时缺席 ⇒ 写「读不到」（不是「没有闸门」、不是「全部通过」）；`evaluated` / `not_evaluated` 的 `0` 是读数，不改成空。
  - **422 拒绝体**也带 `risk_chain`（openapi 已登记）；本仓目前只呈现 201 的那份 —— 手工单在 `CheckOrder` 层就被拒、链路拒绝今天不可达，属已知偏差（见归档「未覆盖腿」）。
- **同步进度**：`stores/sync.ts` 用带鉴权的轮询 `GET /api/sync/jobs/{id}`（经 api client 自动带 `Authorization`）。**不用 EventSource** —— 原生 EventSource 不能设请求头，JWT 部署下 `/api/sync/jobs/{id}/progress` 只能 401；该 SSE 端点仍由后端提供，但本仓不消费。explore 侧同样走轮询 `GET /api/explore/runs/{id}`。
- **异步 job**：`copilot/generate`、`sensitivity`、`montecarlo` 都是"提交返回 id → 轮询 / 事件"，前端不许假设同步返回。
- **`/api/stocks/count`（票池读数）**：`count` 含已退市且等于 `by_status` 各档之和；要在市数取 `by_status.active`，**不许**在前端拿 `count` 减退市数反推（同一概念两处真相）。
  - `by_status`：按档取读数；**票池为空时后端给 `{}`**（`count` 同时为 0），此时在市 / 退市各 0 条是读数，显示 0 而不是「未读取」。桶对象整个缺席、或 `count ≠ 0` 却缺某一档（与"各档之和 = `count`"矛盾，属契约违约）⇒ 显式空态「未读取」，前端不反推。
  - `latest_date`：**三种形状三句话** —— 有日期 ⇒ 显示日期；显式 `null` ⇒ 后端明确说"库里还没有行情"（显示「库里暂无行情」）；键缺席 / 形状不对 ⇒ 「未读取」（我们没拿到这个读数）。
  - 通用读数口径（与 A-08 / DATA-07 一致）：**`null` 才是没有读数，`0` 就是 0**（见 `web/src/utils/format.ts` 的 `isMissingReading`）。

## 2. 错误码与 fail-closed 语义

| 情况 | UI 行为 |
|---|---|
| 401 | 清 token → 跳登录（不无限重试） |
| 403 | 展示"无权限"，不隐藏入口（可解释性优先） |
| 429 | 退避重试 + 提示；**不许把 429 当成失败**（AUD-61 的教训） |
| 5xx | 展示错误码；不自动重试写操作 |
| 网络断 | 只影响当前请求；进度轮询失败只把连接态置为断开，下一轮回读重新对齐 |

## 3. 幂等性与重试

- 所有 GET 可重试。
- 写操作（提交回测、生成、下单类）必须带客户端生成的幂等键或由后端提供；前端**不许自动重发写请求**（除后端明确声明幂等）。

## 4. 版本与兼容

- 后端字段只增不删（前端可忽略未知字段）。
- 破坏性变更必须 core 先改 openapi + 版本说明，再改前端。
- e2e 是兼容性的兜底：契约变更后 `npx playwright test` 应能发现。

## 5. 不提供什么（边界）

- 不提供 API 契约（在 core）
- 不做数据聚合计算（后端做）
- 不做权限模型（只消费 `/api/auth` 的结果）
- 不做 BFF 生产部署
