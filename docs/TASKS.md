---
status: active
last-verified: 2026-12-16
verified-by: 2026-12-16 `UI-V2-W5-V42-RISK-PARAMS-ENTRY` **实现（B 路线，core ADR-055）**：`web/src/api/riskParams.ts` + `components/system/ManualOrderRiskParamsCard.vue` 挂进 `/system-admin`（不新增路由/页面）；消费 `GET/PUT /api/risk/manual-order-params`，覆盖「生效值/来源（治理面/运行时覆盖/配置种子/未登记）/覆盖值/治理值/种子」同屏、缺值写「未登记」不写 0、`0<x≤1` 本地校验、治理面优先显式提示「已保存但不生效」、`applicable=false` 禁用编辑、`409 stale_value` 提示并刷新、回滚写 `source=rollback`、读面 503 只读态；新增 16 例单测（`riskParams` 7 + 卡片 9）。真栈（core :8085 + admin JWT）写—读—生效未跑 🔶。此前：2026-12-16 核查（只立 ⛔ 阻塞单、零代码）：core 两个手工单风险参数只有启动期配置（yaml + env），`openapi.yaml` 的 `/api/risk/*` 六条里没有读/写面，UI 无法实现编辑面；缺口与最小可行方案见 §一 首条。此前：2026-12-15 `X-QA-AGENTIC-OPS` P3 的 ui 腿收口（浏览器侧 `traceparent` + `X-Request-ID` 传播与可选 OTLP 上报，新增 `utils/tracing.ts` 与 22 例测试；93 文件 / 989 例绿、typecheck 0、lint 0 error、覆盖率过门）；此前：2026-12-15 `UI-BACKTEST-LOCK-READONLY` 收口：成本口径单源只读（展示与 drift 预告一律跟随 `GET /api/backtest/cost-caliber`，定稿删除编辑态死告警与「页面不代填默认值」等过期文案，新增 8 例单测；91 文件 / 965 例绿、typecheck 0、lint 0 error），并补登记 `/research` 页面（修复 main 上 CI 守卫红，见该条施工记录）；此前：2026-12-12 F10 第 6 项：登记「子台账 2」= `docs/design/redesign/TASKS.md`（`UI-REDESIGN-*` P0–P3 共 17 条，2026-12-12 复核全部 ✅、无开放项；主台账只列 ID 不搬正文），并订正 D13 分工条款。此前：2026-12-01 `UI-V2-EXECUTION-RISK-CHAIN` ✅ 收口（把 `POST /api/execution/orders` 的 201 `risk_chain` 接到既有 `/paper-trading` 页：纸面下单 + `RiskChainPanel`；总体结论独立成条、`not_evaluated` 单独一档、`risk_chain` 缺席与 `verdict` 缺失一律「读不到」且不从 `gates` 反推；851 例 / typecheck 0 / lint 0 error）；同日订正：core 已于 `ba5e94c` 把该块收录进 `openapi.yaml`（`RiskChainReport` / `GateAssessment` / `CreateOrderResponse`），**形状以 openapi 为唯一真相**，跨仓缺口卡 `CORE-XREPO-RISK-CHAIN-OPENAPI` 撤卡收口；2026-12-01 `UI-V2-P1D-V1-BASELINE-STATE` ✅ 收口（v2 §4 V1 腿：`GET /api/champion/freeze` 只读面板，已冻结 / 未冻结 / 不可判定三态互不顶替，503 三码不画成「未冻结」，缺字段写「未登记」；10+1 例、破坏验证 3 改 3 红、11 绿；830 例 / typecheck 0 / build 0 / coverage statements 73.32）；2026-12-01 `UI-V2-LOCKED-PARAMS-ENTRY` ✅ 收口（回测同步/异步/快速回测三处请求带 `locked_params`，来源=用户显式口径档案 + 保存时间；缺锁本地拦下并点名三键；drift 显示键与两值；817 例 / typecheck 0 / lint 0 error；e2e 与视觉基线未实跑）；2026-12-01 `UI-V2-WALKFORWARD-LEAKAGE-CONTROL` ✅ 收口（走向验证请求补必填隔离带、`leakage_control` 上屏，`unlocked` 显式写「本次不是有效样本外证据」；786 例 / typecheck 0 / lint 0 error）；2026-12-01 `UI-V2-DATASET-SNAPSHOT-STATE` ✅ 收口（数据集快照读面接通，`fallback_state` 三态互不顶替、502 契约不合法各有说法；上单未覆盖腿 1 随之关闭）；2026-12-01 `UI-V2-P2A-MONITOR-STATE-DISPLAY` ✅ 收口（回测监控读面带出未评估/回退/两窗对照/证据，字样「未评估」不落 0；未覆盖腿两条——data 侧 `fallback`/`fallback_from` 无 UI 读面、P2b 对照未触发——已写重开条件）；此前：2026-11-30 `UI-E2E-SYNC-ISOLATION` ✅ 收口（方案 = 专用库 `tellurion_e2e` = 专用队列；e2e 侧补 `helpers/syncQueue.ts` 的 worker 闸 / 终态诊断 / `afterAll` 清理；取证：专用库 23 passed/28.1s、还原积污共享库 2 failed/50.1s；原文与取舍见归档）；此前：2026-11-30 子台账 `B-03` ✅ 收口（审阅台第三 tab「实验日志」，`?tab=ledger` 深链、不新增路由/导航项；只读 G6 `GET /api/pipeline/calibration.entries`，缺字段如实写「未登记」，聚合按台账现算，导出仅 HTML；单测 6 + 真栈 e2e 4 + `nav-consistency` + 视觉 14/14 全绿）；此前：2026-11-30 `UI-XREPO-MIGRATION-023-COLDSTART` ✅ 已由 core 实现（`tellurion` `8e6bdec`：迁移器账本建表与每条迁移事务取 `pg_advisory_xact_lock(7215002)`；破坏验证去锁复现 `pg_type_typname_nsp_index`）；此前：2026-11-30 立单 `UI-XREPO-MIGRATION-023-COLDSTART`（空库冷启动并发迁移撞 `pg_type`，跨仓归 core）并把隔离栈还原到 `tellurion` 库（10 容器 healthy，`market.ohlcv_daily_qfq` 6,355,816 行）；此前：2026-11-30 v2.0 门禁两条收口（`UI-V2-P1A-PROVENANCE-DISPLAY` / `UI-V2-P1A-ENV-FAILURE-COLUMN`，均 ✅ 并移入归档，含两条口径订正）；此前：2026-11-30 立单（P1a 拆两条：`UI-V2-P1A-PROVENANCE-DISPLAY`（三 hash / 数据集身份 / 数据版本状态）与 `UI-V2-P1A-ENV-FAILURE-COLUMN`（环境失败与策略失败分列），均 ⬜；V1/challenger 对照不立项——P2b 未触发）；此前：2026-11-13 设计细化批开工：`UI-DESIGN-DOC-CONVERGENCE` 收口（活跃层 v1 调色板清零、token 快照与 variables.css 对齐、interaction.md 删虚构 store；新增 `scripts/check-design-docs.mjs` + CI Guard 步 + 5 例夹具测试；双向破坏验证通过）；此前：设计细化批立单（只立单不施工）：主台账新立 `UI-DESIGN-DOC-CONVERGENCE`（档 5，六字段，设计文档 v1 残留收敛）；子台账新立 A-12~A-15（校准驾驶舱 / 导航 IA 15→14 / 候选卡三要素 / 晨间简报，各 6 断言 + 六字段），A-04 断言 2/8 暂缓解除并入 A-13；两处前提订正（15→9 无权威清单改按 §3.2；PathSparkline 无数据归 G1）与一处放置裁决（S2 改审阅台 tab）见子台账更新记录；此前：2026-11-13 主任裁决落地 `UI-THEME-TOGGLE`（A 移除）与 `UI-INDUSTRY-ENTRY`（B 当期仅 API）；两条条目标 ✅ 已裁决并保留原文记录；视觉基线逐张核对后按需重录；此前：2026-11-13 立单 `UI-E2E-SYNC-ISOLATION`（data-sync e2e 与全局同步队列隔离；只立单不实施，六字段含队列实况与 tushare 代理拒连证据；重开条件 = data 侧提供队列隔离或窄 scope 夹具）；2026-11-13 `UI-PAGE-INVENTORY` 收口（ARCHITECTURE §3.1 拆为「3.1.1 页面全集 20 行 + 3.1.2 增量登记」，新增 `scripts/check-page-inventory.mjs` 接入 CI 守卫步；破坏验证：新建未登记页面 → 1，坏文档链接 → 1，恢复后 0）；2026-11-13 `UI-FACTOR-RESEARCH-LABEL` 收口（侧栏/标签页/页面 H1 三处统一为「因子证据（已退役）」，路由 `/factors` 不变；5 张含侧栏的视觉基线逐张确认差异仅在标签像素后重录，重跑 12 passed；导航相关 6 spec 42 passed；643 例单测绿）；2026-11-13 `UI-CI-COVERAGE` 收口（实测基线 lines 66.50 / statements 65.65 / branches 51.60 / functions 61.35，门 = 下浮 2 点；CI 新增 Coverage gate + 报告 artifact；破坏验证删 `api/client.test.ts` → functions 58.48% 红、退出码 1，逐字节还原后绿）；`UI-PLAYWRIGHT-TRIAGE-2026-11-13` 收口（7 条 Playwright 失败逐条分诊：全部为用例陈旧，产品缺陷 0 条；W5-1~W5-5 已修；真栈全量复跑 218 passed / 0 failed / 2 skipped（16:16 首跑；18:20 改造后复跑受 data-service 队列积压影响 7 条 data-sync 红，见 §一 健康度，非 UI 回归））；此前：2026-11-13 五角审查立单（只立单不施工）——档 2（产品设计）新立 `UI-INDUSTRY-ENTRY` ⏸ / `UI-THEME-TOGGLE` ⏸（均待主任裁决）、`UI-FACTOR-RESEARCH-LABEL` ⬜；档 4（测试）新立 `UI-PLAYWRIGHT-TRIAGE-2026-11-13` ⬜ / `UI-CI-COVERAGE` ⬜；档 5（文档与代码一致性）新立 `UI-PAGE-INVENTORY` ⬜；此前：2026-11-12 跨仓伞 `X-LOW-CLEANUP` 的 ui 腿——新增 `scripts/check-no-openapi.mjs` 守卫（ADR-0001：openapi 只住 core），CI 在前端 job 末尾加 Guard 步；破坏验证：复制一份 `openapi.yaml` ⇒ EXIT=1，删除后 ⇒ EXIT=0；2026-11-12 跨仓伞 `X-CI-RACE-STATICCHECK` 的 ui 腿——前端 CI 在 `Test` 之后补 `Build`（`npm run build`）门，本地真跑退出码 0（vite build 6.96s，产物正常）；本仓无 Go 代码，`-race`/`staticcheck` 由 Go 仓各自承担；2026-11-12 W7 收口批次（A4 授权 + 两处裁决）——`UI-COPILOT-GATE-SURFACE` b 腿 + a 腿全部落地并归档（a 腿按「登录者自己的 JWT」裁决施工，含组件测试与破坏验证；端到端成功态的两条跨仓前置写成归档条目的重开条件）；`UI-NPM-AUDIT-FIX`（audit high 清零，13 条 moderate 的不修理由 + 重开条件已写进归档）/`UI-RUNBOOK-GAP`（新增 runbook，`SERVICE.md` 的 `truth.runbook` 已订正）/`UI-SCREEN-CONSUMER`（count 5xx 降级）/`UI-HEALTHCHECK`（镜像 HEALTHCHECK）四单收口并归档；`UI-LEDGER-SELF-CONSISTENCY` 订正 AGENTS.md / ARCHITECTURE.md 与子台账 B-05/G9 并写明主/子台账分工（已归档）；`UI-FACTOR-CITATION-RETIRED` 按裁决改为退役说明页（保留入口、删除 `api/factor.ts`，已归档）；另三条新发现（选股失败冒充空结果、a08 写死总数、dashboard 假定空历史）同批收口。**台账现状（2026-11-12 时点，已被本轮 2026-11-13 立单覆盖，勿引用）：当日 0 张开放单；UX 子台账开放项见 §一 末表（B-03 / B-05 / V-2 / V-3 / A-04 断言 2·8）。** 2026-11-12 UX 收尾批（ui 仓，不改后端）：`A-09` 纸交易观测台（`9ca2a61`，四块齐备；外部信号流 `97e934d` 接 core 新补的 `GET /api/signals`）、`A-10` 三缺屏（5 commit）、`A-11` 自托管 latin 子集（`01b5baa`，ODR-001，91.4 KiB）、`B-01` seq 升序用例（`416d598`）、`B-02` 审阅台（`efc6cef`，近似版显式标注）、`B-04` 三页合一（`08e95f1`）、`B-06` 三干预（`efc6cef`，接真端点）、`A-04` 断言 5（`319004c`+`a540f65`）；**事实订正**：G1/G2/G3/G4/G6 由「无」改为已落地，A-10 断言 3 由 5→4，B-05 归口由 analytics 改为 core（ADR-038）。此前：2026-11-11 全面审查 W7 台账立单（A5 授权）——新立 5 条六字段单，证据坐标引 ODR-068/069/072/073（`tellurion-docs:docs/archive/odr/`）；同轮撤掉与下文两条 ⬜ 自相矛盾的「本仓当前没有未做项」boilerplate（W1-F6），并给既有 `UI-FACTOR-CITATION-RETIRED` 补审查确认指针（W2-F7，dedup 不新立单）。此前：2026-11-10 晚 AUD-61 收口——4 条视觉基线在原生三服务栈上逐张核对后重生成、整份 `visual-regression.spec.ts` 复跑 **12 passed**；破坏验证（隐藏 `.nav-tiles`）→ 2% 红，逐字节还原后复绿；`e2e/tests` 现存 `test.fixme` = **0**。此前：2026-11-10 AUD-63 收口补充——core `/api/market/index` 改为本地供数后「有读数」支真栈跑通。
---

# TASKS — tellurion-ui 未完成项

> **归档说明（2026-11-11）**：本文件已瘦身为「只装未做的事」。2026-11-10 及以前已收口（✅）的任务原文、施工记录、验收输出与破坏验证，已逐字移入 [`docs/archive/tasks-archive-2026-11.md`](archive/tasks-archive-2026-11.md)；该文件顶部有「检索索引」表（ID / 标题 / 收口日期 / commit / 证据链接）。检索：`grep -n "<任务ID或commit>" docs/archive/tasks-archive-2026-11.md`。
>
> 状态：`⬜ 待做` / `🔶 进行中` / `⛔ 阻塞（有未解除前置）` / `⏸ 挂起（外部依赖或已裁决暂不实施；**不计入开放项**，重开须另立单并满足该条「重开条件」）` / `✅ 完成（附日期，随即移入归档）`

## 一、未做 / 挂起 / 外部依赖

> **本仓当前开放项（2026-12-16 复核，以本表为准）**：**0 条开放** —— 原最后一条 `UI-V2-W5-V42-RISK-PARAMS-ENTRY`（V42 两个手工单风险参数的 UI 配置面）已由 ⛔ 阻塞转实现并 ✅ 收口（PR #5，merge `efa6be5`；六字段与施工记录见本节首条，真栈写—读—生效仍 🔶）。其余活跃层无开放项 —— `UI-BACKTEST-LOCK-READONLY` ✅ 已于 2026-12-15 收口（A 方案：成本口径单源只读，原文与本轮施工记录见下）；`UI-V2-EXECUTION-RISK-CHAIN` ✅ 已于 2026-12-01 收口（纸面下单 + `RiskChainPanel`，原文见归档）；同日原拟跨仓缺口卡 `CORE-XREPO-RISK-CHAIN-OPENAPI` **未保留**：core 在 `ba5e94c` 已把 `risk_chain` 收录进 `openapi.yaml`，该卡当天撤销并写明解法。其余如下：`UI-E2E-SYNC-ISOLATION` ✅ 已于 2026-11-30 收口（方案与取舍见归档；data-sync 四件套此后以专用库 `tellurion_e2e` 为唯一可判据姿势，见 `e2e/README.md`）；`UI-XREPO-MIGRATION-023-COLDSTART` ✅ 已于 2026-11-30 由 core 实现（`tellurion` `8e6bdec`，不再计开放项；本仓只登记与取证、不施工）；`UI-V2-P1A-PROVENANCE-DISPLAY` ✅ 与 `UI-V2-P1A-ENV-FAILURE-COLUMN` ✅ 已于 2026-11-30 收口（含两条口径订正，原文与施工记录见归档）；`UI-DESIGN-DOC-CONVERGENCE` ✅ 已于 2026-11-13 收口（不再计开放项）。**已裁决并落地（保留原文记录、不计开放项）**：`UI-INDUSTRY-ENTRY` ✅ 选 B 当期仅 API、不做界面；`UI-THEME-TOGGLE` ✅ 选 A 移除控件（深色为唯一验收基线）。2026-11-13 五角审查新立的 4 条（`UI-PLAYWRIGHT-TRIAGE-2026-11-13` / `UI-CI-COVERAGE` / `UI-FACTOR-RESEARCH-LABEL` / `UI-PAGE-INVENTORY`）已于当日全部收口并归档。2026-11-12 W7 批次的六字段单（含 `UI-COPILOT-GATE-SURFACE` b 腿 + a 腿、`UI-FACTOR-CITATION-RETIRED`、三条 e2e / 失败态新发现）均已收口并移入 [`docs/archive/tasks-archive-2026-11.md`](archive/tasks-archive-2026-11.md)，检索入口见该文件的「检索索引」表。`UI-COPILOT-GATE-SURFACE` 的端到端成功态有两条跨仓前置（core 反代 promote、strategy policy 打开 admin/trader），已写成该归档条目的「重开条件」，**不计入本仓开放项**。
>
> **e2e 健康度（2026-11-13 实测，勿再写"8/8 spec 全绿、0 open"）**：31 spec / 220 例。**16:16 首跑 218 passed / 0 failed / 2 skipped（5.9m）**；**18:20 改造后复跑 211 passed / 7 failed / 2 skipped（16.7m），7 条全在 data-sync 四件套**，根因是 data-service **单 worker 串行 + 全局队列**：队列里排着前序用例留下的全市场级 `ohlcv_daily` 作业（worker 日志 `fetched=577548 ... in 14m15s`），后续窄范围用例 30s 内等不到终态而红；**与 UI 代码无关**（该轮只改了标签文案/文档/CI/覆盖率配置）。这是 e2e 的**测试隔离缺陷 + 外部依赖**，**已由 `UI-E2E-SYNC-ISOLATION` 于 2026-11-30 收口**（专用库 `tellurion_e2e` = 专用队列 + 套件自清理 + 终态诊断），处置后 data-sync 四件套的判据姿势见 `e2e/README.md`。**排空观测（收口后轮询，未动栈）**：pending 52 条里 7 条是全市场级 `ohlcv_daily`（423~500 标的 × 5 年，单条实测 14m15s / 577,548 行，当前跑的那条已超 1 小时），按速率排空约 8~10 小时，定点复跑须等队列恢复后另做。2 skipped 为 `auth-login-flow.spec.ts` 的开鉴权形态与引导流程（当前栈为 open-access 且未提供 `E2E_AUTH_USER` / `E2E_AUTH_PASSWORD`，跳过理由在用例内显式写明）。`test.fixme` = 0。审查报告里的 7 条失败已由 `UI-PLAYWRIGHT-TRIAGE-2026-11-13` 逐条分诊并归档（首跑复现为绿，分类结论见归档的补记）。
>
> **主/子台账分工（D13，2026-11-12 定；同日修订「互不索引」条款；2026-12-12 增列子台账 2）**：本文件装**跨仓 / 运维 / 一致性**类单，是「本仓现在在做什么」的唯一入口；`docs/design/stitch_quantlab_ux_redesign/TASKS.md` 装 **UX 重构功能项**（A/B 组与 G 缺口）；`docs/design/redesign/TASKS.md` 装 **UI 重做（v3）功能项**（`UI-REDESIGN-*`，2026-12-12 登记为「子台账 2」）。各处**互不收录正文**；某条单只在一处写正文，出现第二处即视为重复立单。**但主台账 §一 末尾必须列出各子台账开放项的 ID（只列 ID，不搬正文）** —— 否则会出现「主账说 0、子账躺 10 条」的自相矛盾。

#### V42 两个手工单风险参数的 UI 配置面（⬜ 实现中：core ADR-055 已定，端点已收录 openapi）

**ID**：`UI-V2-W5-V42-RISK-PARAMS-ENTRY`

**状态**：✅ 2026-12-16 实现并合并（PR [#5](https://github.com/rx-dev-s/tellurion-ui/pull/5)，merge commit `efa6be5`；前置 core `CORE-V2-W5-V42-RISK-PARAMS-EDITABLE` / ADR-055 已落地 `GET/PUT /api/risk/manual-order-params`）。真栈（core :8085 + admin JWT）写—读—生效未跑 🔶；CI `Frontend (lint / typecheck / test)` 与 `Playwright e2e (smoke)` 双绿。

**来源**：core `CORE-V2-W5-V42-MANUAL-ORDER-SOURCES` 后端腿（`rx-dev-s/tellurion#38`，2026-12-16 merge）；core 裁决见 `tellurion:docs/design/adr-055-manual-order-risk-params.md`（2026-12-16，B 路线）。

**已核实（2026-12-16，core `main` = `8f55f9a`；源码 sparse checkout 只读核对，未改动 core）**：

- **参数是启动期配置，不是运行期状态**：`tellurion:config/analysis-service.yaml` 的 `risk.turnover.daily_fraction: 0.2` / `risk.liquidity.participation_cap: 0.1`，由 `tellurion:cmd/analysis/manual_order_params.go` 的 `resolveManualOrderRiskParams` 在装配期读取并校验 `(0,1]`（`≤0` / `>1` / `NaN` / `±Inf` ⇒ `Fatal` 拒绝启动，不静默回落默认值）。env 覆盖 = Viper `AutomaticEnv`（`.` → `_`）：`RISK_TURNOVER_DAILY_FRACTION` / `RISK_LIQUIDITY_PARTICIPATION_CAP`。
- **没有任何 HTTP 读写面**：`tellurion:docs/openapi.yaml`（8079 行）全部路径里 `/api/risk/*` 只有六条 —— `POST calculate_position` / `POST detect_regime` / `POST router_decision` / `POST check_stoploss` / `GET metrics` / `GET breaker`；`GET /api/risk/metrics` 的 `RiskMetricsResponse` 只有组合波动与权重上下限，不含这两键。core 无 `risk/config`、`risk/params` 一类路由；`/api/v1` 索引由真实路由表生成，可反证「没有未登记的隐藏端点」。生效值只出现在**启动日志**（`turnover_status` / `account_from_config` / `source=backend_config_default`），不进 HTTP。
- **生效时机 = 重启**：两键只在装配期解析，无热刷新（core 的 risk 快照热刷新 `#33` 是规则快照，不含这两键）。core 原文：「改配置或同名 env 后重启即可生效」。
- **UI 必须如实表达的语义**（否则就是死旋钮）：① **缺键 = 本部署未登记该口径**，对应门**不在适用集**（`未登记 ≠ 无约束`），不是「0」也不是「默认值」；② `daily_fraction` 同时控制**研究/回测侧成交记账**（`wiring.AttachTurnoverRecorder`，run 作用域 `backtest:<run_id>`，记账失败会让该 run 失败），改它不只影响手工单；③ `participation_cap` 有**治理面优先**：`parameter_bounds.participation_cap` 已登记时后端默认值不生效（启动 Info 日志点名两值）；④ 换手账户取 `risk.turnover.account_id`，未配置时取 `BROKER_ACCOUNT_ID`，两者都空 ⇒ 换手门不接线。

**缺口（已由 core ADR-055 补齐）**：本条原 ⛔ 的理由是 core 无任何 `GET`/`PUT` 端点。2026-12-16 core 已按 B 路线落地 `GET/PUT /api/risk/manual-order-params`（`tellurion:cmd/analysis/handlers_manual_order_risk_params.go`，收录进 `openapi.yaml` 与 `ManualOrderRiskParamsSnapshot`），本仓可以只消费 HTTP，不做本地兜底。

- **① 目标**：在既有 `/system-admin` 内新增「手工单风险参数」卡片：展示两参数的**生效值 + 来源 + 运行时覆盖 + 治理面登记值 + 是否适用**，admin 可编辑（范围校验与 core 同口径），保存后按 ADR-055 提示生效时机，并展示最近审计（支持一键回滚到上一值）。
- **② 上下文**：core 契约形状以 `GET /api/risk/manual-order-params` 的 `ManualOrderRiskParamsSnapshot` 为唯一真相（`effective_value / effective_source ∈ governance|runtime_override|config_seed|not_registered / stored_value / governance_value / seed_value / applicable / applicable_reason / range{min_exclusive,max_inclusive} / effective_hint` + `history[]`）。写面 `PUT` 入参 `{changes:[{key,value,expected_value?}],reason?,source?}`，`409 stale_value` 时响应带 `current`。既有页面：`web/src/pages/SystemAdmin.vue`（卡片式，已有鉴权/用户/审计/插件四块）；API 客户端范式见 `web/src/api/auth.ts` + `client.ts`（`ApiError.status`）。
- **③ 要求**：
  1. 新增 `web/src/api/riskParams.ts`（类型 + `getManualOrderRiskParams` + `putManualOrderRiskParams`），并在 `SystemAdmin.vue` 挂卡片（不新增路由、不改导航）。
  2. 每行展示：生效值（缺值为 `null` ⇒ 写「未登记」，**不得**显示 0/默认值）、来源中文标签（治理面 / 运行时覆盖 / 配置种子 / 未登记）、运行时覆盖、治理面登记值。
  3. 编辑：两个输入框，本地校验 `0 < x ≤ 1`（空串 / 非数 / `0` / `1.0001` 一律拦下并点名键），提交带 `expected_value`=当前覆盖值（并发写 409 时提示「已被他人修改」并刷新）。
  4. 生效提示：`effective_hint` 原样上屏（参与率即时；换手比例当日未开账立即、已开账次日起）；`daily_fraction` 额外写明「研究/回测侧记账仍取启动期口径，改变需重启」。
  5. 治理面优先：`effective_source=governance` 时显式写「已保存但当前不生效（治理面登记值 0.15 优先）」，并把治理值并列展示。
  6. `applicable=false` 时输入框禁用并显示 `applicable_reason`（写面会 409，不能假装可改）。
  7. 审计：显示最近变更（who / when / old → new / source / reason），提供「回滚到上一值」按钮（`source=rollback`，写回该行 `old_value`）。
  8. 读面 503（存储未装配）时写「读不到」并禁用编辑，不回落种子值。
- **④ 约束与非目标**：不复制 `openapi.yaml`（ADR-0001）；不本地持久化参数（禁止 localStorage / 假配置）；不新增页面与路由（卡片挂在 `/system-admin`）；不改 core 端点或治理面语义；不做定时轮询（沿用页面刷新与 `R` 刷新键）。
- **⑤ 验收**：新增组件测试与 `riskParams` 单测覆盖：来源四态渲染、缺值写「未登记」、本地范围校验四类非法输入、治理面优先提示、`applicable=false` 禁用、409 stale 提示与刷新、回滚写 `source=rollback`、503 只读态；`npm run typecheck` / `npm run lint` / `npm test` 通过；`npm run build` 成功；破坏验证 = 把治理面优先分支删掉 / 把 `null` 渲染成 0 ⇒ 对应用例红。真栈（core :8085 + admin JWT）写—读—生效未跑要如实标 🔶。
- **⑥ 边界**：`web/src/api/riskParams.ts` + `web/src/components/system/ManualOrderRiskParamsCard.vue`（+ 测试）+ `SystemAdmin.vue` 挂载；core 改动归 `CORE-V2-W5-V42-RISK-PARAMS-EDITABLE`。
- **依赖顺序**：core ADR-055 ✅ → core 端点（`CORE-V2-W5-V42-RISK-PARAMS-EDITABLE`）→ 本条。开放项计数：本条由 ⛔ 转为 ⬜ 可施工。

**历史（保留原文记录）**：原三方案 A（只读）/ B（可编辑，需 ADR）/ C（撤销归运维）；本条最终按 **B** 落地（core ADR-055），A 只读态作为「`applicable=false` / 503 / 读失败」的降级形态保留。

#### 2026-12-14 回测锁定口径 UX 修复（ODR-079 F5，已收口）

**ID**：`UI-BACKTEST-LOCK-DRIFT-UX`

**问题**（QA 系统级 E2E / ODR-079 F5 + Playwright 复现）：锁定档案保存后进入**只读摘要**；若保存的 `slippage_rate`（如 0.0001）≠ 引擎实际生效值（0.001），运行必被 core `locked_params_drift` 拒绝。用户改**主表单**「滑点率」无效（`locked_params` 只取锁定档案），只读态又没有任何告警，表现为「怎么改都不行」。

**根因**：`runBacktest` 只在「无锁」时本地拦截（`missingLockView`）；有锁时直接把 `profile.params` 发出去。只读摘要只写「滑点 x」，未对「≠ 引擎默认」告警；drift 横幅只给键/两值，不给「怎么改」。

**修复**：① `ParamLockPanel` 只读态新增 `lock-slippage-warning-saved` / `lock-commission-warning-saved`，明确「点『修改』改成 0.001 / 『清除锁定』重填；主表单『滑点率』不改变锁定值」；② `paramLock.parseLockErrorMessage` 的 drift 视图新增 `hint`（把键改成实际值的可执行修法）；③ 回测错误横幅渲染 `lock-error-hint`。

**验收**：`paramLock.test.ts` 断言 drift 视图 `hint` 含「参数锁定」「0.001」；`vue-tsc` 0；Playwright 实跑：锁 0.0001 → 400 drift（横幅带修法），点「修改」改 0.001 → 202 受理（请求体 `locked_params.slippage_rate=0.001`）。

**证据**：`tellurion:.trae/qa-e2e/bt_lock_result.png`；ODR-079 F5。

#### 2026-12-14 成本口径单源（ODR-079 F5 续，A 方案）✅ 收口（2026-12-15）

**ID**：`UI-BACKTEST-LOCK-READONLY`

**问题**（用户实测反馈）：锁定存在后主表单「滑点率 / 手续费率」仍可编辑，改了与锁定不一致即 `locked_params_drift`；且这两个框本身是**死旋钮**（引擎不消费请求里的 `slippage_rate/commission_rate`，实际取引擎常量 0.001/0.0003）。「可改但没用 + 硬门槛」两相矛盾。

**根因**：成本口径存在两个概念——请求字段（可改、未接线）vs 引擎实际口径（`EffectiveCostCaliber()`，常量）；锁定闸门比的是后者。

**决策（A·单源）**：引擎常量是唯一真相源；UI 不再提供成本可编辑能力。

**修复**：① `BacktestForm` 滑点/手续费恒 `:disabled` 只读展示；② `ParamLockPanel` 滑点/佣金输入只读、取引擎常量，用户只需选 `fill_timing`；③ `BacktestEngine.onMounted` 调 `ensureCostCaliber()`，把锁定档案的滑点/佣金**自动对齐**到引擎常量（保留 fill_timing）——`locked_params` 恒等于实际口径，**drift 从结构上不可能发生**，也无需再手填三键。

**验收**：`vue-tsc` 0；`vitest run` 仅既有 3 条 CI 红（palette×2 / runStatus×1）、其余 952 绿；单测断言「成本输入只读且取引擎常量」「不填 fill_timing 只缺 fill_timing」「无档案时自动对齐并可直接运行」；Playwright（部署后）：无锁自动生成 `next_open/0.001/0.0003`、成本输入 disabled、运行 200/202。

**边界**：真·运行时单源已落地——core `GET /api/backtest/cost-caliber`（`beb77f9`，读 `Engine.EffectiveCostCaliber()`）+ UI 读取（`d50ca57`，`ParamLockPanel` 经 `caliber` prop 跟随）：成本口径唯一真相源在引擎，UI 不再有第二份常量。

**施工记录（2026-12-15，分支 `fix/ui-backtest-lock-readonly`，代码 commit `0f23c97`，PR #2 `https://github.com/rx-dev-s/tellurion-ui/pull/2`）**：

- **复核（先读代码再动手）**：①②③ 三处改动已于 `main`（`c720f80` 那批）落地 —— `BacktestForm` 成本两输入 `:disabled`、`ParamLockPanel` 成本两输入只读且经 `caliber` 跟随、`BacktestEngine.onMounted` → `loadCostCaliber()` + `ensureCostCaliber()` 自动对齐并保留 `fill_timing`。真被后端消费的是 `locked_params` 三键（core 拿它与 `EffectiveCostCaliber()` 逐项比对）；请求体里的 `slippage_rate` / `commission_rate` 引擎**不读**，即本单要拆的「可改但没用」。
- **本轮补齐最后一段「单源」**：`ParamLockPanel` 的展示值虽已跟随 `caliber`，但**告警仍拿 UI 侧的 `ENGINE_DEFAULT_*` 当基准**。部署把 `backtest.slippage_rate` 改过之后（如 0.002），面板会虚构一条「当前草稿 0.002 ≠ 引擎实际生效值 0.001，提交会被 `locked_params_drift` 拒绝」—— 实际两边都是 0.002，根本不会拒。现改为展示、草稿、已存档案告警一律以 `caliber`（= `GET /api/backtest/cost-caliber`）为基准，契约常量只在读面不可用时兜底。
- 同一改动：删掉编辑态的草稿级告警（成本只读且恒跟随口径 ⇒ 该分支不可达，留着只会说谎）；订正三处过期文案 —— 面板提示原文写「三键必须填齐且由你显式给出 —— 页面不代填默认值」（与 A 方案的自动对齐相反）、`utils/paramLock.ts` 头注释与 `missingLockView` 的本地拦截文案（成本两键不再由用户填）。
- **测试**：新增 `web/src/components/backtest/BacktestForm.test.ts` 3 例（成本两输入 `disabled` / 显示页面传入的引擎口径而非表单默认 / 只读原因上屏）；`ParamLockPanel.test.ts` +3 例（caliber 非默认值时不谎报 drift、已存档案与口径不一致时告警点名**口径值**、一致时无告警）；`BacktestEngine.test.ts` +2 例（读到部署口径 0.002/0.0005 时锁定随之对齐并进请求、已存档案保留 `fill_timing` 只对齐成本两键）。**破坏验证**：改前先跑，`ParamLockPanel` 3 例红（`expected … not to contain 'locked_params_drift'` / `expected '已锁定的滑点 0.0001 ≠ 引擎实际生效值 0.001…' to contain '0.002'`），改后全绿。
- **验收实测（2026-12-15，本地）**：`npm test` **91 文件 / 965 例全绿**（改前 90 / 956；原文记的 3 条 palette×2 + runStatus×1 已由 `c720f80` 修掉，本轮复跑 0 红）；`npm run typecheck` 0 error；`npm run lint` 0 error（仅既有 warning）；`npm run test:coverage` 过门（statements 74.15 / branches 66.98 / functions 73.76 / lines 75.15，门槛 63 / 49 / 59 / 64）；`npm run build` 成功；三个守卫脚本全绿。**未跑**：Playwright 端到端（本机无 core :8085 / data :8081 栈），故「无锁自动生成 `next_open/0.001/0.0003`、运行 200/202」这条留作真栈复验，不在本轮声称通过。
- **顺带修 CI 红色前置**：`main` 的 CI（run `49374195297`）失败步是「Guard（页面全集与路由一致）」——`pages/ResearchOverview.vue`（路由 `/research`，F8 研究总览）早已在仓内但 `docs/ARCHITECTURE.md` §3.1.1 漏登记。本 PR 补登记（21 页 / 18 路由 / 3 内嵌），否则本单无法过 required checks；与成本口径无关，如实单列在此。

#### 2026-12-15 浏览器侧 trace 传播 / 上报（`X-QA-AGENTIC-OPS` P3 的 ui 腿）✅ 收口（2026-12-15）

**来源**：`tellurion:docs/TASKS.md` 的 `X-QA-AGENTIC-OPS` P3 验收「一次 UI → analysis → data 请求在 Tempo 是完整一条 trace，错误 span 带 `request_id`」，以及「未接：`tellurion-ui`（Vue；浏览器侧 traceparent 需 Web SDK + collector CORS，另立单）」。本单只做**本仓可验证**的两段：传播（`traceparent` + `X-Request-ID`）与可选 OTLP/HTTP 上报；collector 侧 CORS 与 8 仓升 pin 不在本仓。

**改动**：
- 新增 `web/src/utils/tracing.ts`：W3C traceparent 生成 / 解析（**未采样也注入合法 traceparent**，flags=00）、采样（`VITE_OTEL_TRACES_SAMPLER_ARG`，缺省 0.15、非法值回落、越界夹取）、OTLP/HTTP JSON 上报（`VITE_OTEL_EXPORTER_OTLP_ENDPOINT`，base URL 自动补 `/v1/traces`，与 kit 同口径）、`tracedFetch` 统一注入 `traceparent` + `X-Request-ID` 并上报 CLIENT span（属性含 `http.request_id`，5xx / 网络失败置 ERROR）。
- `web/src/api/client.ts` 三个 fetch 出口（`request` / `download` / `refreshSession`）改走 `tracedFetch`；`web/src/env.d.ts` 登记两个新 `VITE_OTEL_*`。
- 文档：`docs/dataflow.md` §2 增「链路追踪（trace）」+ 不变量 5；`SERVICE.md` §4 写构建期注入与 CORS 边界。

**验收（本地实测，2026-12-15）**：`npm test` **93 文件 / 989 例全绿**（新增 2 文件 / 22 例）；`npm run typecheck` 0 error；`npm run lint` 0 error（仅既有 warning）；`npm run test:coverage` 过门（statements 75.03 / branches 67.84 / functions 74.78 / lines 76.08，门槛 63 / 49 / 59 / 64）；`npm run build` 成功；`node scripts/check-no-openapi.mjs` / `check-page-inventory.mjs` / `check-design-docs.mjs` 全绿。
**施工记录**：分支 `feat/ui-browser-trace-propagation`，代码 commit `3e22030`，PR #3 `https://github.com/rx-dev-s/tellurion-ui/pull/3`；配套 kit 修复 `rx-dev-s/tellurion-kit#3`（base URL 自动补 `/v1/traces`）。
**破坏验证**（临时副本）：去掉 traceparent 注入 + 去掉 base URL 补默认路径 ⇒ **8 例红**（`toMatch() expects to receive a string, but got undefined` / `无路径 / 只有根斜杠 ⇒ /v1/traces`），还原复绿。
**未做 / 不可达**：Playwright 真栈（本机无 core :8085 / data :8081）；Tempo 端到端「一条完整 trace」还需部署面把 collector 的 CORS 暴露给浏览器 origin（k8s-gitops，不属本仓）；8 仓升 pin 不属本仓。

### 子台账开放项（只列 ID，正文见 [`design/stitch_quantlab_ux_redesign/TASKS.md`](design/stitch_quantlab_ux_redesign/TASKS.md)，截至 2026-11-13）

| ID | 状态 | 一句话 |
|---|---|---|
| A-12 | ✅ 完成（2026-11-13） | 校准驾驶舱 = 审阅台第二 tab（G6 消费面，2026-11-13 设计细化批新立） |
| A-13 | ✅ 完成（2026-11-13） | 导航 IA 15→14 按 §3.2（已解除 A-04 断言 2/8 暂缓，2026-11-13 新立） |
| A-14 | ✅ 完成（2026-11-13） | 候选卡三要素：六维微条 + 质疑分级 + EvidenceProbe（PathSparkline 归 G1，2026-11-13 新立） |
| A-15 | ✅ 完成（2026-11-13） | 晨间简报（前置 A-12/A-13/A-14 均已收口，2026-11-13 立单） |
| B-03 | ✅ 完成（2026-11-30） | 实验日志与采纳台账 = 审阅台第三 tab（`?tab=ledger`；只读 G6 `calibration.entries`，缺字段「未登记」，聚合按台账现算，导出仅 HTML） |
| B-05 | ✅ 完成（2026-11-30） | 因子研究页只读腿（UI-B05-FACTOR-HISTORY-READONLY）：`/factors` 保留「已退役」入口，改读 core `GET /api/factor-analytics/*` 展示列表 / 分位收益 / IC；不暴露 `POST /compute`（启用走退役状态机另立单）。**口径订正**：原「core 读面不存在」已过期 —— 读面 2026-11-11 已生产装配（`a45a11e`） |
| V-2 / V-3 | ✅ 已解除（2026-11-30） | 2 条 responsive 视觉基线（`dashboard-mobile` / `backtest-tablet`）：先把盲等（`.catch(()=>{})` + `waitForTimeout(500)`）换成终态断言（简报 `n=42` / 待审阅 2 / 3 条最近候选；回测 `.bt-page` + 「2 条记录」+ 2 个「查看报告」），再连跑 5 次取证：移动端 5/5 逐字节一致，平板仅 13 个圆角抗锯齿像素差（通道差 1/255，低于 pixelmatch 阈值）。渲染完整（非空白/半渲染）⇒ 主因是**内容过期**（旧基线停在 11-12，A-15 改版只补了桌面帧），按张刷新这两张；全量视觉 **14 passed**。AUD-61 登记随之关闭 |
| ~~A-04 断言 2/8~~ | ✅ 已解除（2026-11-13） | 前置 F11/A-06 均已 ✅，主任 2026-11-13 派工 = 批准解除；实施载体 = A-13（14 项 5 组，非旧提案 9 项），断言 2/8 要求已由 §3.2 一致性守卫与三处同源守卫覆盖 |

### 子台账 2（UX 重做，2026-12-12 登记）

`docs/design/redesign/TASKS.md` 的 `UI-REDESIGN-*` P0–P3 共 **17 条全部 ✅、无开放项**（API-LAYER / READING-SEMANTICS / GAP-SURFACES / DOC-ALIGN / RESEARCH-EXPLORE / RESEARCH-REVIEW / BACKTEST / BACKTEST-COMPARE-WF / STRATEGY / FACTORS / DATA / SCREENER / OPS / DASHBOARD / EVIDENCE-PROBE / A11Y-KEYBOARD / E2E-VISUAL）。正文与验收证据见子台账，本表不搬。

#### 2026-11-13 测试基建（已收口）

> `UI-E2E-SYNC-ISOLATION` 已 ✅（2026-11-30，方案 = 专用库 `tellurion_e2e` = 专用队列 + 套件自清理 + 终态诊断），原文、取舍表与取证见归档「2026-11-30 收口」节，索引见归档顶部检索表。

#### 2026-12-01 v2.0 门禁增量（已收口，移入归档）

> `UI-V2-EXECUTION-RISK-CHAIN`（纸面下单呈现 `risk_chain`）已于 2026-12-01 收口：原问题、契约实测、三条底线、破坏验证与取证见 [`docs/archive/tasks-archive-2026-12.md`](archive/tasks-archive-2026-12.md)。要点：`POST /api/execution/orders` 的 201 带 `risk_chain`（总体结论 + 逐门明细）；`not_evaluated` 单独一档（琥珀虚线，非绿非红非中性灰）、总体结论独立成条排在明细之前、`risk_chain` 缺席与 `verdict` 缺失一律「读不到」且不从 `gates` 反推；下单前就提示「这条路径当前没有风控在判」。**收口同日 core `ba5e94c` 已把该块收录进 openapi，形状以 openapi 为唯一真相**（原拟缺口卡撤销，见 §一「契约一致性」）。

`UI-V2-P1D-V1-BASELINE-STATE`（V1 基线冻结状态只读面板）已于 2026-12-01 收口：原文、§4 逐条判定（证据 / 未评估 / 环境失败 / 回退 / V1 与 challenger 两腿）、challenger 跨仓缺口与破坏验证见 [`docs/archive/tasks-archive-2026-12.md`](archive/tasks-archive-2026-12.md)。判定结论：§4 前四项与 V1 腿均「能落且已落」；**challenger 对照腿缺读面**——缺 `GET /api/champion/challengers` / `GET /api/champion/compare` 及同口径指标、样本外状态、对照结论与证据字段，不造占位 UI，重开条件已写在该归档。

#### 2026-11-30 v2.0 门禁任务单（两条已于 2026-11-30 收口，移入归档）

> 来源：`tellurion-docs:docs/design/v2-0-target-architecture.md` §4/§6。两条单（`UI-V2-P1A-PROVENANCE-DISPLAY` / `UI-V2-P1A-ENV-FAILURE-COLUMN`）的原文、验收与施工记录见 [`docs/archive/tasks-archive-2026-11.md`](archive/tasks-archive-2026-11.md)。**口径订正两条**（按实际读面执行，不硬套立单时的假设）：① 读面第三 hash 是 `risk_rules_hash`，账本写的 `result_hash` 不存在；② verdict 载荷**没有** `failed_trials`，UI 按同一语义从 attempts 现算「本次运行」口径，并在归档写明跨仓缺口与切换条件。

> **补验（2026-11-30 真栈）**：
> - **data-sync 两条红 = 环境积污，不是代码缺陷**：在隔离 pg 新建专用库 `tellurion_e2e`（仓内 compose 零改动，用仓外临时覆盖换 8 个有库服务的库名/DSN；先单独起 analysis-service 让 core 迁移跑完，再起其余 —— 与 worker 同时起会并发跑 migration 023 的 `CREATE TYPE`，撞 `pg_type` 唯一键）。同一镜像、同一用例在干净库上 **2 passed**。原红的后端证据：`store: row exists with different content for the same primary key: point[0] 600000.SH ohlcv_daily`（共享库里有 11-12 遗留的同步行）。做法见 `e2e/README.md`「在隔离栈 + 专用库上跑」。
> - **两张 responsive 视觉红 = 过期基线 + 盲等，已分步收口**：先证渲染正确（连跑 5 次；移动端逐字节一致，平板仅 13 个圆角抗锯齿像素、通道差 1/255），把盲等换成终态断言；再逐张刷新 `dashboard-mobile`（旧基线是改版前「市场概览」，实际是 A-15「晨间简报」）与 `backtest-tablet`（旧基线仍带主题切换月亮图标与已删导航项）。全量 visual **14 passed**。与上一轮「整页空白属盲等 race」的判断合并为：那次是盲等放大的半渲染，这次内容层已确定性渲染，**过期基线**才是 diff 主因。
> - 栈现状（2026-11-30 收尾）：已还原到共享库 `tellurion`（10 容器 healthy，`market.ohlcv_daily_qfq` 6,355,816 行 / `market.stocks` 5,925 / 交易日历 1,827）；`tellurion_e2e` 仅在需要排除数据积污时按 `e2e/README.md` 临时切换，用完切回。

#### 2026-11-30 v2.0 B-05（只读历史腿）

### UI-B05-FACTOR-HISTORY-READONLY · 因子研究页只读历史（保留「已退役」入口）[P2] ✅ 2026-11-30

> 档 5（v2 门禁）· 来源：`tellurion-docs:docs/archive/odr/odr-076-p1b-block-and-p1d-p2a-split.md` D5 · 依赖：core `GET /api/factor-analytics/*`（已存在，`a45a11e`）

- **① 目标**：把 `/factors` 从「纯退役说明页」升级为**只读历史页**：能查已有因子分析结果（列表 / 分位收益 / IC），仍不提供新建或启用。
- **② 上下文（实测）**：core 的 `GET /api/factor-analytics/factors|:factor/returns|:factor/ic` 自 2026-11-11 起已生产装配（`cmd/analysis/handlers_factor_analytics.go`；`main.go:456-459` 注入 computer + store）；本仓主台账与子台账原写「core 读面不存在」是**过期陈述**。`/api/factors/:name` 仍 410（ADR-037/041），与新面不冲突（新面只暴露横截面聚合，不含单票因子值）。
- **③ 要求**：① 新增只读 API 客户端（3 条方法，**不导出** compute）；② `/factors` 页保留原退役说明组件，下接只读历史区（因子摘要列表 + 选中因子的分位收益 / IC 表）；③ 空态「未登记」、失败显式错误 + 重试、切换因子失败时清空旧数据；④ 不出现 `VERIFIED` 徽标、不出现 Polars / Parquet / Barra 等未实现能力词。
- **④ 约束与非目标**：**不接写面**（`POST /api/factor-analytics/compute`）—— 启用属退役状态机，另立单；不新增路由、不改侧栏标签（`UI-FACTOR-RESEARCH-LABEL` 的三处同名约束继续成立）；不做单因子裁决评分（无证据口径不凭空造分）。
- **⑤ 验收**（可机械执行）：`src/pages/FactorCitation.test.ts`（4 例）与 `src/api/factorAnalytics.test.ts`（4 例）通过；全量 `npx vitest run` 62 文件 / 733 例全绿；`npm run typecheck` 0 error；`npm run lint` 0 error；覆盖率门（lines 64 / statements 63）实测 68.7 / 67.79；破坏验证：`showEmpty` 改恒 false ⇒ 空态与失败重试两例红，逐字节还原后复绿。
- **⑥ 边界**：只读消费面在 UI；读面与聚合口径归 core；启用/新建的写面不在本单。
- **施工记录（2026-11-30）**：新增 `web/src/api/factorAnalytics.ts`；重写 `web/src/pages/FactorCitation.vue`（保留 `components/factor/FactorCitation.vue` 退役说明不动，其 6 条测试未改全绿）。**未覆盖**：页面无显式窗口（`start`/`end`）入口，固定用 core 默认 90 天窗口；参数拼接由 api 用例覆盖。

#### 2026-12-01 V2.0 W6（前端横向支撑：未评估 / 回退 / 对照 / 证据）

### UI-V2-P2A-MONITOR-STATE-DISPLAY · 回测监控读面带出未评估 / 回退 / 两窗对照 / 证据 [P2] ✅ 2026-12-01

> 档 5（v2 门禁）· 来源：`tellurion-docs:docs/design/v2-0-target-architecture.md` §4「ui 增量：展示证据、未评估项、环境失败及 V1 / challenger 对照与回退状态」· 依赖：core `GET /api/backtest/{id}/monitor`（**已存在**，`openapi.yaml:440` 登记，`CORE-V2-P2A-A`）

- **① 目标**：把「没算出来」与「算了没问题」在屏幕上分开 —— 监控结论为 `monitor_unavailable` 时显式写「未评估」并列出原因码（不落 0、不画空表）；`regime.fallbacks` 的回退态可见；两窗对照 `drift.available=false` 写「没测」而不是「没漂移」；监控结论有可点的证据入口。
- **② 上下文（实测 2026-12-01）**：core 的 `GET /api/backtest/:id/monitor` 自 `CORE-V2-P2A-A` 起已生产装配（`cmd/analysis/handlers_backtest.go:355` 注册；载荷 `pkg/backtest/state/monitor_report.go`），三态 `ok` / `degraded` / `monitor_unavailable` 与原因码 `monitor_report_missing` / `persisted_run_has_no_monitor_evidence` 都在契约里；本仓此前**零消费**（`web/src` 检索 `monitor` 无命中）。另两条 W6 腿已有覆盖，不重复施工：`undefined_metrics` 由 `1dc9ca2`（walkforward 未定义指标显示「未定义」并列出原因）覆盖；六维「未评估」否决权与证据探针已分别在 `VerdictBars.vue` / `EvidenceProbe.vue` 落地。
- **③ 要求**：① 新增只读客户端 `web/src/api/monitor.ts`（对齐 openapi，**不新造接口**）；② 新增 `components/backtest/MonitorPanel.vue`：`monitor_unavailable` ⇒ 只渲染「未评估」+ 原因（未知码原样显示）且不出现任何数值格；有结论时 `fallbacks` 写成 `N / 观测天数 天` 并在 `>0` 时标「回退 N 天（退回默认值）」；`drift.available=false` ⇒ 「未评估（两窗对照没跑成）」；`observations=0` / 字段缺席 ⇒ 「未登记」；③ 面板挂 `EvidenceProbe` 证据入口（无 `content_hash` 坐标时如实写「无法回溯」并给出原因）；④ 只在有持久化 run id 时挂载（无 id 无可查运行）。
- **④ 约束与非目标**：只读消费 core 已有读面，不改 `tellurion` 仓、不新增反向代理、不复制 openapi；不把监控结论混进 `BacktestResponse`（那是冻结契约，core 已裁决独立读面）；不做 V1 / challenger 对照与数据集快照回退（见下「未覆盖腿」）；不改既有视觉基线（面板只在结果区、有 run id 时出现）。
- **⑤ 验收**（可机械执行）：`npm test` 66 文件 / 756 例全绿（新增 `MonitorPanel.test.ts` 12 例 + `monitor.test.ts` 1 例）；`npm run typecheck` 0 error；`npm run lint` 0 error；`npm run test:coverage` 下 `monitor.ts` 100% / `MonitorPanel.vue` 92.14% stmts、94.01% lines、81.48% branch（全量 70.56% stmts 过 63 门）；破坏验证三条并逐字节还原：未评估判断失效 ⇒ 3 红、回退标记阈值失效 ⇒ 1 红、`drift.available` 判断去掉（把「没测」当「没漂移」）⇒ 1 红，还原后 12 绿（SHA256 `54EB7CA2…2FB833` 与改前一致）。
- **⑥ 边界**：UI 只做展示；监控口径（status 阈值、drift 统计量）归 core `pkg/backtest`；快照回退归 data `internal/serving`；V1 / challenger 对照归 P2b。
- **施工记录（2026-12-01）**：commit `496ea9e`（`web/src/api/monitor.ts`、`MonitorPanel.vue` 及两条用例、`BacktestEngine.vue` 挂载、`e2e/tests/visual-regression.spec.ts` 固定 monitor 读面并在血缘帧用例里断言「未评估」形态）；`git push` 后远端 `refs/heads/main` = 本地 SHA。
- **未覆盖腿（如实登记，均不新造接口）**：
  1. **数据集快照回退 `fallback` / `fallback_from`**：data 仓 `internal/serving/dataset.go:203-205` 已有这两个 JSON 键，但 core 没有把 `/datasets/{hash}` 反代给 UI（`cmd/analysis/handlers_proxy.go` 无该路由，openapi 也无 `/api/datasets/*`），UI 无读面可消费。**重开条件** = core 暴露只读 datasets 反代并在 `openapi.yaml` 登记；届时另立六字段单，不得用占位符先把「回退」画出来。→ **2026-12-01 已重开并收口**：core 补齐反代与 `DatasetSnapshot` 契约，单号 `UI-V2-DATASET-SNAPSHOT-STATE`（见下）。
  2. **V1 / challenger 对照**：P2b 未触发，无对照读面（沿 2026-11-30 既有裁决「对照不立项」）。**重开条件** = P2b 触发且对照读面进 openapi。
  3. **口径边界**：本单的「回退态」是 **regime 检测失败退回默认值**（`regime.fallbacks`），与 data 侧「快照回退」不是同一件事，两者不得互相顶替。

### UI-V2-DATASET-SNAPSHOT-STATE · 数据集快照读面与 `fallback_state` 三态 [P2] ✅ 2026-12-01

> 档 5（v2 门禁）· 来源：上单 `UI-V2-P2A-MONITOR-STATE-DISPLAY` 未覆盖腿 1、`v2-0-target-architecture.md` §4「回退状态」· 依赖：core `GET /api/datasets/{hash}`（`openapi.yaml` `DatasetSnapshot`，`CORE-V2-DATASET-SNAPSHOT-READ`，反代 data `GET /datasets/{hash}`）

- **① 目标**：把数据集快照的**显式回退状态**接进 UI：`fallback_state` 三态 `none` / `previous` / `source_uncovered` 必须是三种不同显示，互不顶替；上游 `502 dataset_snapshot_contract_invalid` 显示「快照契约不合法」而不是空数据或正常无回退。
- **② 上下文（实测 2026-12-01）**：core 已把 `GET /datasets/{hash}` 反代到 `GET /api/datasets/{hash}`，契约登记 `DatasetSnapshot`（含 `fallback` / `fallback_from` / `fallback_state`）；`fallback_state` 由 core 派生显式三态，`source_uncovered` 表示「确实回退了但上游没给 `fallback_from`」——它不是 `none`。错误码 `snapshot_not_found`(404) / `snapshot_frozen`(500) / `dataset_snapshot_contract_invalid`(502) 均在契约内。本仓此前零消费。
- **③ 要求**：① `web/src/api/datasets.ts` 只读客户端（不新造接口）；② `components/backtest/DatasetSnapshotPanel.vue`：三态各自独立渲染（`none` 成功态「没有回退」；`previous` 警示态「已回退到上一快照」+ `fallback_from`；`source_uncovered` 独立描边 + 「回退了，但来源未覆盖」且**不编来源 hash**）；③ 502 契约不合法 ⇒ 「快照契约不合法」并说明这是读面失败、不是没有回退；404 / 500 / 503 / 4xx / 网络错误各有说法，可重试性按是否可自愈区分；④ 元数据缺省写「未登记」，不落 0/空白。
- **④ 约束与非目标**：只读消费 core 已有读面，不改 `tellurion` / `tellurion-data`；不把三态折成布尔；快照载荷含完整 bars（可能很大），**不做自动读取**，用户显式点击才发请求；不新增页面与路由。
- **⑤ 验收**（可机械执行）：`npm test` 68 文件 / 776 例全绿（新增 15 例面板 + 1 例 api URL 形状 + 2 例血缘事件）；`npm run typecheck` 0 error；`npm run lint` 0 error；`npm run test:coverage` 下 `datasets.ts` 100%、`DatasetSnapshotPanel.vue` 100% stmts / 97.97% branch / 100% lines、`ProvenancePanel.vue` 升至 93.81%/88.61%/94.56%（全量 71.92% stmts 过 63 门）；破坏验证三条并逐字节还原：`source_uncovered` 借用 `none` 渲染 ⇒ 1 红、502 契约分支去掉 ⇒ 1 红、换 hash 不重置 ⇒ 1 红，还原后 15 绿（SHA256 `53B6DC03…3AAAE` 与改前一致）。
- **⑥ 边界**：三态与 `fallback_from` 的语义归 data + core；UI 只呈现，不推断（缺失不补来源、不把 `source_uncovered` 读成 `none`）。与上一单的 `regime.fallbacks` 是两件事，禁止互相顶替。
- **施工记录（2026-12-01）**：commit `d4a2784`（`web/src/api/datasets.ts`、`DatasetSnapshotPanel.vue` 及用例、`ProvenancePanel.vue` 以 `dataset-hash` 事件交出 hash、`BacktestEngine.vue` 在拿到 hash 后挂载、`ProvenancePanel.test.ts` 补 2 例事件断言）；无视觉基线变更（面板只在结果区出现，既有视觉帧为初始页与元素帧）。

### UI-V2-WALKFORWARD-LEAKAGE-CONTROL · 请求补隔离带参数并上屏 `leakage_control` 自证块 [P1] ✅ 2026-12-01

> 档 5（v2 门禁）· 来源：core 的 V-27 泄漏控制改口（`purge_embargo` 必填、响应新增自证块）· 依赖：core `POST /api/walkforward`（`tellurion:cmd/analysis/handlers_walkforward.go:130-217`、`walkforward_leakage.go`）与 `POST /api/batch`（`tellurion:pkg/backtest/batch/leakage.go`），契约见 `tellurion:docs/openapi.yaml` 的 `LeakageControl` / `PurgeEmbargoSpec`

- **① 目标**：core 把隔离带改成 fail-closed（缺字段、两项皆 0、任一为负 ⇒ 400 且不产出报告）后，页面不再把请求打成 400；同时把 `leakage_control` 自证块摆上屏幕 —— `oos_valid=false` / `oos_status=unlocked` 时必须显式写「本次不是有效样本外证据」，不能只显示成功。
- **② 上下文（实测）**：本仓 `web/src/api/walkforward.ts` 原先没有 `purge_embargo`，`WalkForwardRequest` 也就无法表达必填；`WalkForwardBatch.vue` 的走向验证表单只给 train/test/step，部署后每次提交都会命中 core 的 400 分支。批量侧同理：`run_walk_forward=true` 时 `wf_purge_days + wf_embargo_days` 必须 ≥1，且批量引擎不签发测试窗锁 ⇒ 其结果恒为 `oos_valid=false` / `oos_status=unlocked`。
- **③ 要求**：① 走向验证表单新增 Purge / Embargo 两个输入，**初始为空**（不设静默默认值），缺项 / 非整数 / 负数 / 两项皆 0 一律在本地拦下并写明原因；② 批量 tab 在「同时跑 walk-forward」打开时同样要求并随 `config` 发出 `wf_purge_days` / `wf_embargo_days`；③ 报告区先给「能否当样本外证据」的结论：已锁定（`oos_valid=true` 且 `oos_status=locked`）才显示成功态，否则显式「本次不是有效样本外证据」并列出 `warnings`；同时展示隔离带数值 / `gap` / 来源与锁的 digest、折数、签发方、签发时间；④ 响应缺 `leakage_control` 时写「没有自证块 / 不得作为样本外证据」，不当成成功；⑤ 批量结果逐条列出未锁定原因，并新增「样本外」列（`有效（已锁定）` / `不是样本外证据` / `未自证` / `—`）。
- **④ 约束与非目标**：只改本仓消费面，不改 `tellurion` / `tellurion-contracts`；**不代填默认值**（不写「默认 5 天」这类猜测——隔离带多宽取决于标签跨度，只有调用方知道）；不把 `unlocked` 折成布尔或静默成功；不新增接口、不改既有视觉基线（新内容只在结果区出现）；`unknown` 的 `oos_status` 按「非锁定」处理，不猜语义。
- **⑤ 验收**（可机械执行）：`npm test` **68 文件 / 786 例全绿**（页面用例 2 → 11、api 用例 4 → 5）；`npm run typecheck` 0 error；`npm run lint` 0 error；`npm run test:coverage` 全量 71.92% stmts（门 63）、`walkforward.ts` 100/100/100/100；破坏验证在 `web/mut` 临时副本（源码副本 + 上级 `node_modules`）里做三处并逐处见红：① 去掉缺省拦截改成 `?? 0` 静默代填 ⇒ 2 红；② `isLockedEvidence` 恒 `true` ⇒ 2 红；③ 批量 `config` 去掉 `wf_purge_days` / `wf_embargo_days` ⇒ 1 红；删副本后共享树仍为 786 例全绿（副本外文件零改动，`git status` 只列本次 5 个文件）。
- **⑥ 边界**：隔离带取值是否足以覆盖策略标签跨度、`oos_status` 的判定口径归 core（`pkg/backtest/walkforward` + 入口层锁记录）；UI 只负责必填、透传与呈现，不推断也不补救。
- **施工记录（2026-12-01）**：commit `10a15a4`（`web/src/api/walkforward.ts`、`web/src/pages/WalkForwardBatch.vue` 及两条用例、`e2e/tests/walkforward-batch.spec.ts` 补「缺隔离带拦下」与 200 响应自证块断言）；e2e 为真栈用例，本机未起栈，未实跑（不记为通过）。

### UI-V2-LOCKED-PARAMS-ENTRY · 回测请求带 `locked_params`（来源=用户显式口径档案）并分读三种锁定拒绝 [P1] ✅ 2026-12-01

> 档 5（v2 门禁）· 来源：core `CORE-V2-V40-LOCKED-PARAMS-ENTRY` 的消费方腿 · 依赖：`tellurion:cmd/analysis/handlers_backtest.go:246-259`（异步腿，提交前）/`:338-350`（同步腿，执行前）、`cmd/analysis/backtest_locked_params.go`（闸门本体，三 wire code + 1e-12 容差）、`docs/openapi.yaml` 的 `LockedParams`（三键必填、`additionalProperties: false`）

- **① 目标**：core 的回测入口改成 fail-closed（缺块 `params_unlocked` / 与本次实际值不等 `locked_params_drift` / 块本身不合规 `locked_params_invalid`，三条都是 400 且零执行零落库）之后，UI 三个发起点（同步、异步、控制台快速回测）不再打成 400；锁定值来源必须可解释，三种拒绝码各自可读，展示层能看出「这次是锁定的、锁的是哪一版口径」。
- **② 上下文（实测）**：本仓 `BacktestRequest` / `CreateJobRequest` 都没有 `locked_params`；`pages/BacktestEngine.vue` 的同步与异步腿、`pages/Dashboard.vue` 的快速回测各有一份写死费率，部署后三处全会命中 400。core 的拒绝体是 `httpserver.FailCode` 形状 `{"error": 文案, "code": code}`，drift 的键与两个值**只在文案里**（`locked_params.<key> = <locked> does not match this run's actual parameter <actual> — …`），没有结构化字段。
- **③ 要求**：① 锁定块只从「口径档案」取：`components/backtest/ParamLockPanel.vue` 由用户显式填三键并保存（`utils/paramLock.ts` 持久化 + `savedAt` = 版本），**代码里不出现任何默认三键**；② 没档案时同步/异步/快速回测都在本地拦下并点名缺的键（打印「未发请求」），不等后端 400 兜底；③ `readLockError` 读 `ApiError.body.code` 分支：三码各有标题，drift 额外解析出键/锁定值/实际值单独显示，解析不到就只显示原话（不隐藏）；④ 结果区给 `参数已锁定` 徽标 + 三键口径 + 档案保存时间（`runLock` 是提交时的快照，事后改档案不影响对那次运行的说明）；`useAsyncBacktest.state` 补 `errorCode`，异步拒绝也走同一套读法；快速回测卡片显式写「未设置参数锁定会被本地拦下」。
- **④ 约束与非目标**：只改本仓消费面，不改 `tellurion` / `tellurion-contracts`；不把锁定值塞进请求的费率旋钮去「凑一致」（锁声明的是测量口径，与实际值对不对由 core 判）；不把 drift 折成布尔或只弹 toast；不新增接口、不改后端契约；锁定值可信性（谁能签发）归 agent `SkillSpec`（I-V40.P1），执行期复验归 I-V40.P3，落库归 I-V40.P6。
- **⑤ 验收**（可机械执行）：`npm test` **71 文件 / 817 例全绿**（新增 `utils/paramLock.test.ts` 15 例、`composables/useParamLock.test.ts` 2 例、`components/backtest/ParamLockPanel.test.ts` 3 例，`BacktestEngine.test.ts` +5 例、`useAsyncBacktest.test.ts` +1 例、`QuickBacktest.test.ts` +2 例）；`npm run typecheck` 0 error；`npm run lint` 0 error；`npm run test:coverage` 全量 73.31 stmts / 63.61 branch / 69.94 funcs / 74.15 lines（门 63/49/59/64），`utils/paramLock.ts` 98.27 / 92.5 / 100 / 100、`composables/useParamLock.ts` 100；破坏验证在 `web/mut` 临时副本做三处：① `ParamLockPanel.save` 去掉缺键校验 ⇒ 红；② `paramLock` 去掉 drift 文案解析 ⇒ 2 红；③ `BacktestEngine.runBacktest` 去掉本地拦截 ⇒ 红；删副本后共享树 817 例全绿、`git status` 只列本次改动。
- **⑥ 边界**：锁定值是否「真等于引擎实际口径」由 core 裁定（UI 只声明与呈现，不自行推算滑点/佣金实际值）；口径档案是**本地**档案，跨设备不共享 —— 换机后显示「未锁定」并拦下，属预期；e2e（真栈）与视觉基线未实跑/未重录，见施工记录。
- **施工记录（2026-12-01）**：commit `4086967`（新增 `web/src/utils/paramLock.ts` + `composables/useParamLock.ts` + `components/backtest/ParamLockPanel.vue` 及三条用例；`types/api.ts` / `api/backtest.ts` 的 `locked_params` 改为必填；`BacktestEngine.vue` 三件事——面板挂载、缺锁本地拦下、同步/异步带锁并把三码分开呈现；`Dashboard.vue` + `QuickBacktest.vue` 快速回测共用同一档案并显示锁定口径）；`e2e/helpers/isolation.ts` 在隔离时播种一版固定口径档案（`addInitScript`，因为 beforeEach 还停在 about:blank），`backtest-engine.spec.ts` 补「参数锁定面板显示已锁定与口径值」一条；**e2e 未实跑（无栈），不计通过**；`/backtest` 与 `/` 的视觉基线因新增参数锁定卡/提示行预计变化，**未重录**，待栈起来逐张核对后按需重录。

#### 2026-12-01 契约一致性（缺口已由 core 收口，**无剩余开放项**）

> **原卡撤销（2026-12-01）**：`CORE-XREPO-RISK-CHAIN-OPENAPI` 原登记「`POST /api/execution/orders` 的 `risk_chain` 未进 openapi」。核对 core 当前 HEAD（`cdc76ef`，含 `ba5e94c`）确认**已收录**：`openapi.yaml` 的 `CreateOrderResponse`（`allOf: OrderResult + { risk_chain?: RiskChainReport }`，201 已改指它）、`RiskChainReport`（8 个 required 字段 + 两组枚举 + 门序版本/哈希）、`GateAssessment`（required `gate`/`class`/`position`/`status`，`reason` 可选），422 拒绝体也登记了该块。本仓逐字段复核 `web/src/api/execution.ts` 与之**无差异**，故不另立差异单；本条不再计开放项，形状以 openapi 为唯一真相（见 `api-schema.md` §1「关键的跨仓语义」）。

#### 2026-11-30 部署 / 迁移（跨仓登记）

### UI-XREPO-MIGRATION-023-COLDSTART · 空库冷启动时 analysis 与 worker 并发跑迁移撞 `pg_type` 唯一键 [P1] ✅ 2026-11-30 **已由 core 实现**（`tellurion` `8e6bdec`）

> 档 5（部署/迁移）· 来源：2026-11-30 e2e 专用库冷启动实测 · **归属：`tellurion`（core）迁移层**；本仓只登记跨仓依赖并保留复现配方，不施工

- **① 目标**：全新库冷启动**不依赖任何人工启动顺序**一次成功，不再出现 `migration 023 failed（事务已回滚）: ERROR: duplicate key value violates unique constraint "pg_type_typname_nsp_index"`。
- **② 上下文（实测）**：空库上 `docker compose --profile full --profile orchestration-worker up -d --wait` 时，`analysis-service` 与 `worker` 同时执行 core 迁移，migration 023 失败、analysis exit 1、`--wait` 连带 ai-service 起不来；先单独 `up -d --no-deps analysis-service` 等迁移跑完再起其余即恢复。**归因订正**：023 文件（`migrations/023_add_gene_pool_tables.sql`）里没有裸 `CREATE TYPE`，失败的是其中的 `CREATE TABLE IF NOT EXISTS` —— `IF NOT EXISTS` 不是并发安全的：两个事务都通过存在性检查，随后都往 `pg_type` 写表行类型，撞唯一键。core 迁移器当前**不取 advisory lock**（仓内已有先例可抄：`pkg/auth/auth.go:353` 的 `pg_advisory_xact_lock`）。
- **③ 要求**：① 迁移器在**同一个事务**里先 `SELECT pg_advisory_xact_lock(<固定 key>)` 再跑该批迁移，事务结束自动释放，覆盖多进程并发；② 或把 023 收敛成幂等 DDL（`DO $$ BEGIN ... EXCEPTION WHEN duplicate_object THEN NULL; END $$`）；③ compose 侧可补 `worker depends_on analysis-service: service_healthy` 作兜底，但**不得作为唯一防线**（k8s / 裸机没有 compose 依赖）。
- **④ 约束与非目标**：不改迁移语义、不改已应用库的账本；不靠「重试 `up`」或人工顺序兜底；不动已发布镜像；不在 UI 仓改 core 代码。
- **⑤ 验收**（可机械执行）：从空库冷启动、**不指定启动顺序**、并发起 analysis + worker（一条 `up -d --wait`）⇒ 10 容器 healthy、迁移账本只有一份 023 记录、`readyz=200`；破坏验证：把 advisory lock 去掉后同一实验必须复现 `pg_type_typname_nsp_index` 唯一键冲突。
- **⑥ 边界**：迁移锁/幂等归 `tellurion`（core `pkg/storage` 迁移器 + `migrations/`）；本仓负责登记、复现配方（`e2e/README.md`「在隔离栈 + 专用库上跑」）与回归取证。core 接单后应把本单迁入 `tellurion/docs/TASKS.md`。
- **施工记录（2026-11-30，core 侧已收口）**：本单已迁入 `tellurion/docs/TASKS.md` 的 `CORE-XREPO-MIGRATION-023-COLDSTART`（✅）。core 迁移器现在**账本建表与每条迁移事务开头都取** `pg_advisory_xact_lock(7215002)`（7215001 属 `pkg/auth` bootstrap，锁键已在注释里登记），拿锁后重读账本、已应用则跳过 DDL 只核指纹。core 提交 `8e6bdec`。
  - **core 侧证据**（`go test -tags integration ./pkg/storage -run TestIntegration_MigrateColdStart`，临时空库、8 个迁移器并发）：账本无重复版本、023 恰好一份、023 的表确实建出；破坏验证去掉锁后稳定复现 `migration 001 failed（事务已回滚）: ERROR: duplicate key value violates unique constraint "pg_type_typname_nsp_index" (SQLSTATE 23505)`，还原后绿。
  - **本仓后续**：容器腿（一条 `up -d --wait` 10 容器 healthy）由 core 台账如实标注为「未覆盖」（需为第二套栈单配宿主端口），本仓 `e2e/README.md` 的复现配方保留；如需补容器腿由 core 另跑一次性 override。

#### 2026-11-13 五角审查 · 档 2（产品设计）

### UI-INDUSTRY-ENTRY · 产业链/宏观产品入口（补 UI 或明确仅 API）[P2] ✅ 已裁决（2026-11-13）

> 档 2（产品设计）· 来源：01-product-design P2-1 · 顺序 2-3 · 依赖：主任裁决 A/B；若选 A，排在 `CORE-S1-EXIT-EVIDENCE` 之后

> **裁决（2026-11-13，主任）：选 B —— 当期仅 API，不做界面。** 理由：S1 出口前资源优先核心链路，产业链页不服务"观察窗"当期目标；但口径必须说准——UI 侧不得在任何页面或导航暗示"产业链有界面"。**落地**：`docs/design/user-flows.md` F18 与附录 B 已写明「仅 API，UI 无入口，界面待 S2 出口后再评估」；代码侧原本就零入口（`web/src` 检索 `industry|macro|产业链` 无命中），无需改动。**升级条件**：S2 出口验收后，若产业链图谱仍被列为重点场景，另立六字段单实施本条目原「A 补只读页」方案。

- **① 目标**：消除"`PRODUCT.md` L2 承诺产业链查询、UI 无任何入口"的产品面缺口。
- **② 上下文**：core 已实现并装配 4 条行业端点（`cmd/analysis/handlers_industry.go:74-77`：tree / edges / vitality / ETF 成分）与 `GET /api/macro/series`（`handlers_macro.go`；`main.go:487/493`），契约已在 `docs/openapi.yaml`；UI `web/src` 检索 `industry|macro|产业链` 零命中，`REPO-MAP.md` 也未登记。性质 = **能力已具备但未暴露**，不是缺后端，也不是"不该做"。
- **③ 要求**：建议 **A 补只读页**：在"选股与市场"下加"产业链"页，读 5 条端点，展示行业树 / 供应链边 / 行业活力 / ETF 成分 / 宏观序列；不新增后端、不做写操作。备选 **B 明确仅 API**：PRODUCT/REPO-MAP 改口径为"后端可用、暂无 UI"，UI 不加入口。
- **④ 约束与非目标**：不新增 core 端点；不把产业链做成投研结论或买卖建议；若资源优先 S1 出口，可先按 B 落文案，S2 再升级 A（升级条件写进本条）。
- **⑤ 验收**：A——页面渲染两组以上真实数据，空/错态明确，断 core ⇒ 明确错误态，组件测试 + 破坏验证；B——PRODUCT/REPO-MAP 不再让读者以为"用户可查"。
- **⑥ 边界**：UI 消费面；core 契约与数据分别归 core/data。
- **重开条件**：**已于 2026-11-13 裁决 B（当期仅 API）**，本条目不再按「待裁决」处理；界面升级须待 S2 出口验收后另立六字段单（见上方裁决块）。

### UI-THEME-TOGGLE · 主题切换死控件处置 [P3] ✅ 已裁决（2026-11-13）

> 档 2（产品设计）· 来源：01-product-design P2-3 · 顺序 2-6 · 依赖：主任裁决 A/B

> **裁决（2026-11-13，主任）：选 A —— 移除控件。** 理由：深色是唯一验收过的视觉基线，原按钮 `toggleTheme()` 只弹「开发中」，是可见死控件；半成品比没有更伤体验，主题切换也不服务"观察窗"核心价值。**落地**：`AppHeader.vue` 删除按钮、`toggleTheme()`、`MoonOutline` 与 `useMessage` 依赖；`docs/design/components.md` / `principles.md` 同步移除「主题切换」表述；视觉基线逐张核对 diff 后仅重录受控件消失影响的条目（见下「落地验证」）。
>
> **落地验证（2026-11-13）**：`npm run typecheck` 退出码 0；`npm test` **52 文件 / 643 例全绿**；页头相关 e2e（`dashboard.spec.ts` / `command-palette.spec.ts` / `rbac-open-access.spec.ts`）**19 passed**；`visual-regression.spec.ts` 12 张逐张看 diff——受影响 4 张（`dashboard` / `backtest` / `stock-screener` / `data-sync`）的差异区域全部落在页头右侧原按钮簇（逐像素核算：3 张差异 bbox 仅 y=17–40，正文 0 差异；`data-sync` 页头外仅 16 px 按钮边缘抗锯齿、低于 Playwright 阈值），**只单独重录这 4 张**；重跑 12 张 = **10 passed / 2 failed**，两条红为 `dashboard-mobile` / `backtest-tablet`（实跑截图为整页空白，属子台账 **V-2** 记录的 blind-wait race 测试债，与本次改动无关，**未重录**）。

- **① 目标**：消除"点击只弹主题切换开发中"的可见死控件。
- **② 上下文**：`AppHeader.vue:148` 的 `toggleTheme()` 仅 `message.info('主题切换功能开发中')`；工程内无主题系统或暗色切换实现。
- **③ 要求**：建议 **A 移除控件**：删按钮与函数，保留当前深色主题；备选 **B 实现**：引入完整主题切换（持久化 + 对比度校验）。建议 A——主题切换不服务"观察窗"核心价值，半成品比没有更伤体验。
- **④ 约束与非目标**：不引入新 UI 框架/主题库；不做只有开关、没有主题的中间态。
- **⑤ 验收**：A——Header 无主题按钮、无 console 报错、视觉基线按需复核；B——主题持久化 + 对比度检查通过。
- **⑥ 边界**：UI Header。
- **重开条件**：**已于 2026-11-13 裁决 A（移除）并落地**；若将来要做主题切换，须按完整主题系统（持久化 + 对比度校验）另立六字段单，不得恢复半成品开关。

#### 2026-11-13 五角审查 · 档 5（文档与代码一致性）

> 本档唯一一条 `UI-PAGE-INVENTORY` 已收口并移入归档；档 2 的 `UI-INDUSTRY-ENTRY` / `UI-THEME-TOGGLE` 已于 2026-11-13 裁决并落地（见上）。

#### 2026-11-13 设计细化批（本轮新立）

### UI-DESIGN-DOC-CONVERGENCE · 活跃设计文档收敛到 v2 真相源 [P2] ✅ 已收口（2026-11-13）

> 档 5（文档与代码一致性）· 来源：2026-11-13 UI/UX 改进报告 S1（设计系统漂移审计）· 顺序：可立即开工，与子台账 A-12~A-15 无依赖 · 依赖：无

- **① 目标**：`docs/design/` 活跃层文档不再含 v1 调色板残留与虚构代码示例，token 块与 `variables.css` 逐字一致，导航链接与现行标签一致 —— 设计文档作为「唯一真相源」可信（AGENTS.md §6：docs/design/ 是唯一基准）。
- **② 上下文与背景证据（2026-11-13 当场 grep 实测，逐条带行号）**：
  - **v1 token 块**：`docs/design/index.md:47–54` 仍写 v1 八值（`#0d1117/#161b22/#1c2333/#e6edf3/#8b949e/#58a6ff/#3fb950/#f85149`）；现行真相 `web/src/styles/variables.css:12–39` = `#090a0c/#111620/#171e2c/#e1e2eb/#c3c6d7/#b4c5ff/#10b981/#ef4444`（v2「Obsidian Precision Quant」，DESIGN.md 为基准）。
  - **v1 hex 散落**（活跃层，共 15 处）：`components.md:140,143,144,212`（含已合并的 `/copilot` 磁贴行）；`principles.md:16,31,32,88`；`pages/backtest-engine.md:170,258,259,261`；`pages/strategy-lab.md:128,130,132`。
  - **虚构代码示例**：`interaction.md:15–24` 的 `useAppStore`（含 `currentTheme: ref<'dark'|'light'>`）—— `web/src/stores/` 实测只有 auth/backtest/sync 三个 store，**app store 不存在**；主题切换已按 `UI-THEME-TOGGLE` 裁决 A 移除（2026-11-13），该示例双重失效。
  - **失效导航链接**：`index.md:30` 链向 `pages/copilot.md`（文件存在，但「策略 Copilot」是漂移别名 —— 现行入口是「策略库」`/strategy-lab`，copilot 只是路由别名）；`index.md:31`「数据同步 DataSync」是漂移别名（现行标签「数据管理」）。
  - **豁免边界**：`stitch_quantlab_ux_redesign/**` 是历史设计档案 + 台账，其旧 hex 是**刻意保留的扫页证据**（A-01/A-02 断言基线、DESIGN.md:98 候选值记录），**不在本单收敛范围**，守卫必须排除该目录。
- **③ 要求**：
  1. `index.md:47–54` token 块改为指向 `variables.css` 的指针 + 现行八值逐字抄录（或明写「真相源 = variables.css，此处仅为快照」并附核对日期）；
  2. 15 处 v1 hex 按语义替换为 v2 对应值（成功/失败/主色/背景/文字），**不机械全局替换** —— `principles.md:16` 的「正收益绿/负收益红」语义保留，只换值；
  3. `interaction.md` 删除虚构 `useAppStore` 示例，改为指向真实 store 清单（auth/backtest/sync）与「主题切换已移除（UI-THEME-TOGGLE 裁决 A）」的事实句；
  4. `index.md:30–31` 链接标签改为现行导航词（策略库 / 数据管理），`pages/copilot.md` 文件保留但顶部加「已并入策略库」注记；
  5. 新增守卫脚本 `scripts/check-design-docs.mjs`（接入 CI Guard 步，同 `check-no-openapi.mjs` 模式）：活跃层 grep v1 八值 = 0、token 块与 variables.css 一致、`interaction.md` 不出现 `useAppStore`；**排除 `stitch_quantlab_ux_redesign/**`**。
- **④ 约束与非目标**：不改 `web/src` 任何代码（本单纯文档 + 守卫）；不动 `stitch_quantlab_ux_redesign/**`（历史证据）；不改 DESIGN.md（它是 v2 基准，本单是让其他文档对齐它）；不新增跨仓相对链接（跨仓引用写 `repo:path`）；守卫不得用「放宽 grep」变绿。
- **⑤ 验收**：`node scripts/check-design-docs.mjs` 退出码 0；破坏验证双向 —— 注入一个 `#58a6ff` 到 `principles.md` → 退出码 1，还原 → 0；把 token 块改回 v1 值 → 退出码 1，还原 → 0；`npm run lint` / `typecheck` 不受影响（纯 .md + .mjs）；守卫脚本自身有夹具测试（同 `check-page-inventory.mjs` 先例）。
- **⑥ 边界**：`tellurion-ui/docs/design/`（活跃层）+ `scripts/check-design-docs.mjs` + CI Guard 步；子台账 A-12~A-15 是 UX 功能项，不在本单；DESIGN.md 与 variables.css 只读不改。

**落地（2026-11-13）**
- **改了什么**：
  - `docs/design/index.md`：token 块改为「真相源 = `variables.css`」指针 + 2026-11-13 快照（现行八值 + `--q-radius: 8px`）；目录链接 `策略 Copilot → 策略库 StrategyHub`（B-04 三页合一）、`数据同步 DataSync → 数据管理 DataSync`。
  - 15 处 v1 hex 按语义替换：`components.md:140,143,144,212`、`principles.md:16,31,32,88`、`pages/backtest-engine.md:170,258,259,261`、`pages/strategy-lab.md:128,130,132` → `#b4c5ff / #10b981 / #ef4444 / #090a0c / #e1e2eb`（`principles.md:16` 的「正收益绿 / 负收益红」语义保留，只换值）；`components.md` 的 `/copilot` 行补「已并入策略库，路由别名」。
  - `interaction.md` 1.1 删除虚构 `useAppStore`，改为真实 store 表（auth / backtest / sync）+「主题切换已移除（UI-THEME-TOGGLE 裁决 A）」事实句。
  - `pages/copilot.md` 顶部加「已并入策略库」注记（文件保留）。
  - 新增 `scripts/check-design-docs.mjs`（零依赖，Node ESM；可接 `root` 参数供夹具测试）：活跃层 v1 八值 = 0（带行号）、`index.md` token 快照与 `variables.css` 逐值一致且核心八值不得缺行、`interaction.md` 不含 `useAppStore`；递归时跳过 `stitch_quantlab_ux_redesign/**`。CI `frontend` job 末尾新增 `Guard（设计文档收敛）` 步。
  - 夹具测试 `web/src/design-docs-guard.test.ts`（5 例：干净仓绿 / 注入 v1 hex 红 / token 漂移红 / 删核心行红 / useAppStore 红，全部用真实脚本跑临时假仓）。
- **破坏验证（真做真还原）**：`node scripts/check-design-docs.mjs` → EXIT=0；向 `principles.md` 注入 `#58a6ff` ⇒ EXIT=1（报 `principles.md:90`），逐字还原 ⇒ EXIT=0；把 `index.md` 的 `--q-bg` 改回 `#0d1117` ⇒ EXIT=1（同时报调色板残留与 token 不一致两条），还原 ⇒ EXIT=0。
- **验证**：`npx vitest run src/design-docs-guard.test.ts` → 5 passed（EXIT=0）；纯 `.md` + `.mjs` 改动，`lint` / `typecheck` 不涉及新增构建产物。

## 二、跨仓指针（不在本仓，勿双写）

| 事项 | 去哪 |
|---|---|
| 后端契约与接口形状 | `tellurion-contracts:docs/TASKS.md` |
| core 侧消费面 | `tellurion:docs/TASKS.md` |

## 三、已判定不重录（记录在案，不计开放项）

### UI-VISUAL-BASELINE-2026-11-12 · 视觉基线 12 条中 2 条红属非真实漂移，**不重录** ✅

- **① 判定依据（比例）**：`visual-regression.spec.ts` 全量 12 条 = **10 passed / 2 failed**，失败两条的像素差异分别为
  - `desktop`：2593 / 921600 px = **0.281%**
  - `tablet`：6704 / 786432 px = **0.852%**
  均 < 1%，且不是结构性差异。
- **② 红区位置**：差异像素集中在①时钟/时间戳文本、②回测记录条数数字、③页面副标题时间戳、④字体抗锯齿边缘——都是「跑的时刻不同 / 数据条数不同 / 宿主字体渲染」导致，不是布局、颜色、间距或组件形状变化（画布 `#090a0c`、表面阶梯、三档文字、`#2563eb` 填充按钮、4-8px 圆角均无差异）。
- **③ 结论**：判定为**非真实视觉漂移**，**不 `--update-snapshots` 重录**（重录会把时钟/数据条数这类随运行时刻变化的文本固化成"正确答案"，反而掩盖真实回归）。若将来红区出现在布局/颜色/组件形状上，或单条差异 > 1%，按真实回归处理并重录。
- **④ 复跑口径**：同一原生三服务栈（真 PG + data `:8081` + analysis `:8085` + vite `:5173`），`npx playwright test e2e/tests/visual-regression.spec.ts`；判定先看 `test-results/` 的 `diff.png` 红区位置，再看比例，最后才决定是否重录。
