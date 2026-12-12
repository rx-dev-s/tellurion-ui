# UI 重做任务台账（TASKS · 已收口）

> **状态**: **已收口（2026-12-12 登记）** — 17 条任务全部 ✅、无开放项；已按 D13 主/子台账分工在主台账 [`../../TASKS.md`](../../TASKS.md) §一末尾登记为「子台账 2」（只登记 ID 范围、不搬正文）。本仓规则「没有单号别开工」。
> **格式**: 六字段（① 目标 ② 上下文 ③ 要求 ④ 约束与非目标 ⑤ 验收 ⑥ 边界），沿用 `AGENTS.md` §8.5 与 `../stitch_quantlab_ux_redesign/TASKS.md` 的断言化写法。
> **ID**: `UI-REDESIGN-*`（沿用主台账 `UI-<主题>-<细节>` 习惯，避开已归档的 A-/B-/G-/V- 与 `UI-V2-*`）。
> **不双写**: 本文件不复制进 core / agent / data 仓台账；后端缺口（G1/G5、策略资产读面、orchestration 反代）在对应仓立单。

## 图例

| 标记 | 含义 |
|---|---|
| ⬜ 待做 / 🔶 进行中 / ⛔ 阻塞 / ⏸ 挂起 / ✅ 完成 | 与主台账一致 |
| 🟢 依赖齐备 | 所需端点全部存在且浏览器可达 |
| 🟡 部分 | 主体可做，个别能力未接线 → 该处画「能力未接线」空态 |
| 🔴 缺前置 | 依赖后端补能力或补反代 → 挂起 |

## 本轮执行进度（2026-12-10 施工；2026-12-12 复核）

| 任务 | 状态 | 证据 |
|---|---|---|
| `API-LAYER` | ✅ | `api/subscription.ts`（13 例）+ `/healthz` 迁移 + dev/nginx 反代；破坏验证：去终态停轮询 ⇒ 2 例红、失败清空上次数据 ⇒ 2 例红 |
| `READING-SEMANTICS` | ✅ | `format.ts:readingState` + `components/common/{ReadingValue,StatusBadge,NotEvaluated}.vue`（16 例）；破坏验证：`null` 当 0 ⇒ 3 例红、`not_evaluated` 画成通过 ⇒ 3 例红 |
| `GAP-SURFACES` | ✅ | 组件 + 文案矩阵落 `constants/notWired.ts` 与 `03-patterns.md §P10.1`（5 例，含承诺性措辞 grep）；**消费点已挂并核实**：core 只注册 `GET /api/strategies` 与 `GET /api/strategies/{id}`，`POST /api/strategies` 与 promote 无路由 ⇒ 策略保存（`builder-save-not-wired`）、放行（`promote-not-wired`）、采纳入库（`adopt-not-wired`）三处均为「未接线」空态、0 个可点提交按钮 |
| `DOC-ALIGN` | ✅ | `docs/design/pages/*.md` 六篇加「已被取代」提示；`docs/design/index.md` 目录同步；两个文档守卫通过 |
| `RESEARCH-EXPLORE` | ✅ | 观察循环改走订阅层（页面不再自管 `setInterval`）；新增 `?run=` 深链 + `localStorage.ql.lastRunId` 回退（`utils/exploreRunLink.ts`，5 例）；三栏布局与四干预为既有实现，本轮复核未改。2026-12-12 复核：`web/src/pages/Explore.vue` 只经 `api/subscription.ts` 拉数、无自管计时器 |
| `RESEARCH-REVIEW` | ✅ | 候选三要素 / 前端近似标注 / 409 语义化 / 400 原文为既有实现；新增拍板三态（搁置不写台账、否决二次确认后才写 `adopted=false`）与入库终点 `NotWired`（4 例）；破坏验证：去掉否决二次确认 ⇒ 1 例红、`null` 当 false ⇒ 1 例红 |
| `BACKTEST` | ✅ | 两栏布局（左参数+历史 / 右作业条+报告）；DB 作业缺指标不再 `?? 0`（store 保持 `null`，历史/控制台/详细指标写「未读取」）；异步 503 从 body 取回 `ORCHESTRATION_URL` 原文；导出只有 HTML、能力词守卫（8 例）；破坏验证：store 回填 0 ⇒ 红、去掉 503 原文 ⇒ 红、缺失也画成数值徽标 ⇒ 红、`invalid` 当成功 ⇒ 2 例红 |
| `BACKTEST-COMPARE-WF` | ✅ | 对比表逐行给出相对第一列（基准）的带符号差值（百分比类用 pp）；`invalid` 排除说明明确「不进入差异表、不参与差值」并置于表后；走向/批量的「未定义 + 原因」与隔离带必填为既有实现复检；新增对比 3 例；破坏验证：差值去负号 ⇒ 红、隐藏排除说明 ⇒ 红 |
| `STRATEGY` | ✅ | 保存面与放行面改 `NotWired`（保留坐标 / 事实 / 前置，0 个可点提交按钮）；删除列表里「本地删除即报成功」的假操作与无效周期筛选；Copilot 轮询终态即停 + 超时点名（新增 3 例）；`champion/freeze` 503 不可判定为既有实现；破坏验证：加回保存/放行按钮 ⇒ 2 例红、轮询不停 ⇒ 2 例红 |
| `FACTORS` | ✅ | 只读历史 / 空态「未登记」/ 切换失败清空 / 无写面入口为既有实现；新增切换失败清空与禁用词（compute / VERIFIED / Polars / Parquet / Barra）两例；破坏验证：失败保留旧曲线 ⇒ 1 例红 |
| `DATA` | ✅ | `?job=` 深链（页面 own router、面板 router-free，深链可打开不在前 50 条的作业）；取消/重试/toggle/run-now 回读、cron 400 原文、读数四态与 SSE 单腿为既有实现（原有 15 例）；新增深链/开关详情 4 例；破坏验证：忽略深链 ⇒ 红、不写 query ⇒ 红 |
| `SCREENER` | ✅ | 市场读数（票池 `count=null` → 未读取、`0` 仍是 0；指数涨跌幅缺失写「涨跌幅未读取」）+ 行内「看行情」OHLCV 回读与「去回测」`?stock=` 预填（4 例）；破坏验证：`null→0` ⇒ 红、回测不带 stock ⇒ 红 |
| `OPS` | ✅ | 订单行内取消动作后回读四块；`503 auth_unavailable` 全站翻成「写面未开放」（不重试、不当无权限）；告警强制评估后回读历史与统计；无「一键平仓」/紧急平仓二次确认为既有实现；新增 8 例；破坏验证：去掉 503 特判 / 去掉回读 / 去掉强制回读 ⇒ 各红 |
| `DASHBOARD` | ✅ | 既有实现已满足（`MorningBriefing` 待审 `null` → 「—」有 5 条用例；`ConsoleHistory` 走三值徽标），本轮仅复核 |
| `EVIDENCE-PROBE` | ✅ | 既有实现已满足（无坐标时可见「无法回溯」，`ReviewDesk.test.ts:274`、`MonitorPanel.test.ts:90`），本轮仅复核 |
| `A11Y-KEYBOARD` | ✅ | ⌘K 面板关闭后焦点还给触发点、Esc 关浮层（`CommandPalette.test.ts` 4 例）；`EvidenceProbe` 关闭回焦（+1 例）；`R` 只重拉 GET（`composables/useRefreshKey.ts` + 3 例，已接入 Dashboard / Alerts / Screener / PaperTrading / Explore / ReviewDesk / FactorCitation / BacktestCompare / Compliance / SystemAdmin 共 10 页）；收益方向带符号（`fmtPercent` 自带 `+`/`-`）；reduced-motion 下 `--q-transition` 降 `0.01ms`（`styles/variables.test.ts` 2 例）；破坏验证：去掉「输入中不抢键」⇒ 1 例红、`BacktestCompare` 摘掉 `useRefreshKey` ⇒ 「按 R 重拉」红（均在 `%TEMP%` 副本完成并还原） |

| `E2E-VISUAL` | ✅ | 真栈（`tellurion-next` 隔离栈 + 专用库）复跑全部 **31 spec / 240 例**：**238 passed + 2 skipped（= 历史遗留的 2 条 conditional skip，未新增）**；视觉基线 14 张按重做后渲染重录，连跑 **5 次一致**；spec 修复 6 处（见该任务施工记录），其中 3 条恒真断言改成真断言 |

**全部任务收口**（P0–P3 共 17 条）；代码与台账均已提交（代码 `852f3c3` / `be63640` / `3e4620a` / `42ff27d`，台账 `23e6f80`）。本行状态于 2026-12-12 复核订正。

---



- `npx vitest run` 全绿，**不得新增 skip**；`npm run typecheck` 0 error；`npm run lint` 0 error；覆盖率不低于现行阈值（以 `package.json` / CI 为准）。
- `node scripts/check-design-docs.mjs`、`node scripts/check-page-inventory.mjs` 通过；改导航则 `nav-labels.test.ts` 通过。
- **破坏验证**：每条新增判据都要「改坏 → 变红 → 逐字节还原 → 复绿」，并区分「护栏错」与「脚手架错」。
- 一 task 一 commit；`git commit -o -- <paths>` 显式列路径（共享工作树纪律）。

---

## P0 · 地基（不改视觉，先把语义与出网点收口）

### UI-REDESIGN-API-LAYER · 出网点与订阅层收口 ✅ 🟢

- **① 目标**：全站只有一个出网点与一个订阅抽象，页面不再直接 `fetch` / `setInterval` / `EventSource`。
- **② 上下文**：`web/src/api/client.ts` 已是唯一 axios 实例；21 个 api 模块各自封装；`stores/sync.ts` 内联了全站唯一 SSE（`watchJob/unwatchJob`）；探索 run 轮询写在 `pages/Explore.vue`。inventory §4 给出各族的端点与鉴权档。
- **③ 要求**：① 新增 `api/subscription.ts`：`subscribe(key, {poll, stream?}) → {stop}`，轮询按终态收敛、失败退避并保留上次数据；② 既有 api 函数签名**保持不变**（避免 733+ 用例全红）；③ SSE 仍只有 sync job 一条腿，且 `new EventSource(` **不得移出 `stores/sync.ts`**（守卫 `web/src/a08-boundaries.test.ts` 是 fail-closed 登记集）；④ 类型集中 `types/api.ts`；⑤ 把 `api/market.ts` 里对 deprecated 别名 `/api/health` 的调用迁到 `/healthz`。
- **④ 约束与非目标**：不改后端、不新增端点、不引入依赖；不把 `explore` 的 stream 接进来（挂起）；不在 api 层做业务聚合（除显式标注的「本页现算」）。
- **⑤ 验收**：subscription 单测（终态停轮询 / 失败保留上次数据 / 退避）；`a08-boundaries.test.ts` 绿；全量测试与两个文档守卫绿；破坏验证：把「终态停轮询」去掉 ⇒ 红。
- **⑥ 边界**：`web/src/api/**`、`web/src/types/api.ts`、`web/src/stores/sync.ts`（只做抽取，不改行为）。

### UI-REDESIGN-READING-SEMANTICS · 读数四态 / 状态徽标 / 未评估统一组件 ✅ 🟢

- **① 目标**：屏幕上再没有「把没读到画成 0」「把未评估画成通过」的地方。
- **② 上下文**：口径散落在 `utils/format.ts`（`isMissingReading`）、`utils/runStatus.ts`（三值）、`paper/RiskChainPanel.vue`（`not_evaluated`）、`backtest/MonitorPanel.vue`（`monitor_unavailable`）、`review/VerdictBars.vue`（`unassessed`）。
- **③ 要求**：① 抽出 `ReadingValue`（值 / `0` / 未读取 / 不可判定四态）、`StatusBadge`（回测三值）、`NotEvaluated`（独立档）三个基础组件；② 既有组件改为复用，不改各自语义；③ 四态判定只在 `utils/format.ts` 一处实现。
- **④ 约束与非目标**：不新造配色（只用 token）；不改后端字段；不把 `not_evaluated` 与「不可判定」合并成一档。
- **⑤ 验收**：每态一条用例；破坏验证两条（`null`→`0`、`not_evaluated`→`pass`）各红至少一例；还原后复绿。
- **⑥ 边界**：`web/src/components/common/**`（新增）、`web/src/utils/format.ts`、各消费组件的引用点。

### UI-REDESIGN-GAP-SURFACES · 「能力未接线」空态与文案矩阵 ✅ 🟢

- **① 目标**：后端有但浏览器拿不到的能力，在 UI 上有一处统一、诚实、可复用的表达。
- **② 上下文**：inventory §3 / §6：orchestration / strategy / risk / analytics / broker 不可达；`POST /api/strategies` 与 promote 无路由；G1/G5 缺端点；explore SSE 未接。
- **③ 要求**：① 一个 `NotWired` 空态组件（标题 + 事实句 + 前置条件 + 可选替代动作）；② 一张文案矩阵（能力 / 事实 / 前置 / 替代路径），落在 `docs/design/redesign/pages/*.md` 与组件常量同源；③ 禁用「敬请期待」以外的承诺、禁用假按钮。
- **④ 约束与非目标**：不为缺口发明 UI；不写后端路线图；不把「未接线」渲染成错误 toast。
- **⑤ 验收**：用例断「无提交按钮 + 事实句存在」；grep 判据：承诺性措辞命中 0；破坏验证：渲染成失败态 ⇒ 红。
- **⑥ 边界**：`web/src/components/common/NotWired.vue` + 策略库 / 研究主线 / 纸交易三处消费点。

### UI-REDESIGN-DOC-ALIGN · 旧页面设计文档标注与索引对齐 ✅ 🟢

- **① 目标**：设计真相只有一份，旧的标注清楚。
- **② 上下文**：`../pages/*.md` 是上一轮页面设计；本目录 `pages/*.md` 是重做基准；`../index.md` 已登记本目录与依赖盘点。
- **③ 要求**：① 在 `../pages/*.md` 顶部加「已被 `docs/design/redesign/pages/*.md` 取代」提示（不改其正文结论）；② `../index.md` 目录同步；③ 不动 `../user-flows.md` §3.2（守卫解析源）。
- **④ 约束与非目标**：不删旧文档、不改历史判断、不动 stitch 目录。
- **⑤ 验收**：`node scripts/check-design-docs.mjs` 通过；grep 判据：每篇旧页面文档含取代提示。
- **⑥ 边界**：仅 `docs/design/pages/*.md` 与 `docs/design/index.md`。

---

## P1 · 研究主线与控制台

### UI-REDESIGN-RESEARCH-EXPLORE · 探索观察重画 ✅ 🟢

- **① 目标**：给方向 30 秒、深挖回放按需，四干预处处可达。
- **② 上下文**：设计见 [`pages/research.md`](pages/research.md)；`api/explore.ts` 已有 start/status/stop/steer/ask/mark；`orderAttemptsBySeq`、`assessedProbability`、`weakestDimension` 口径已定。
- **③ 要求**：① 三栏布局（表单+最近 run / 尝试时间线 / 裁决面板）+ 干预条；② 新增 `?run=` 深链，保留 `localStorage.ql.lastRunId` 回退；③ 四干预全部「动作后回读」；④ 失败尝试无裁决面板；⑤ 研究上下文折叠区（P2，可选）。
- **④ 约束与非目标**：不接 explore SSE；不新增后端字段；不做摘要排序；不在本页做策略资产入库。
- **⑤ 验收**：`pages/research.md` §7 的 9 条判据；破坏验证：steer 409 改为重试 ⇒ 红。
- **⑥ 边界**：`pages/Explore.vue`、`components/review/InterventionBar.vue`、`components/validation/VerdictPanel.vue`、`api/explore.ts`（仅补类型，不改语义）。

### UI-REDESIGN-RESEARCH-REVIEW · 审阅台重画（候选 / 校准 / 实验日志） ✅ 🟢

- **① 目标**：5 分钟内不点进详情就能判断值不值得深挖，并能拍板。
- **② 上下文**：`pages/ReviewDesk.vue` 已有三 tab（`review` / `calibration` / `ledger`）与 `?tab=` / `?run=`；`api/pipeline.ts` 的 adoption（幂等键、必填 `claimed_confidence`）与 calibration 形状已定。
- **③ 要求**：① 候选卡三要素（六维微条 + 质疑分级 + 证据探针）；② 排序标注「前端近似」；③ 拍板面板（采纳/搁置/否决 + 理由必填 + 自报把握）；④ 409 语义化（已记录过，不可改）；⑤ 入库未接线说明（复用 `NotWired`）。
- **④ 约束与非目标**：不造聚合排序端点；不改 `proposal_id` 幂等语义；不把 `outcome_hit: null` 画成 false。
- **⑤ 验收**：用例覆盖 400 / 409 / pending 三态；`null` 与 false 区分一条；破坏验证：把 `null` 当 false ⇒ 红。
- **⑥ 边界**：`pages/ReviewDesk.vue`、`components/review/{AdoptionLedger,CalibrationPanel,VerdictBars}.vue`。

### UI-REDESIGN-EVIDENCE-PROBE · 证据质问横切 ✅ 🟢

- **① 目标**：任何数字 ≤2 次点击拿到原始记录，拿不到就明说「无法回溯」。
- **② 上下文**：`components/evidence/EvidenceProbe.vue` 已存在并在多处挂载；`GET /api/evidence/{content_hash}` 形状见 openapi。
- **③ 要求**：① 统一侧滑形态与「在证据页打开」；② 无坐标时显式「无法回溯」+ 原因且无假入口；③ 侧滑焦点管理与返回焦点。
- **④ 约束与非目标**：不做无坐标的推断入口；不缓存跨 run 的证据（避免陈旧）。
- **⑤ 验收**：用例断「无坐标无入口」；可达性用例断焦点返回；破坏验证：去掉无坐标分支 ⇒ 红。
- **⑥ 边界**：`components/evidence/**`、`pages/Evidence.vue`。

### UI-REDESIGN-DASHBOARD · 控制台重画 ✅ 🟢

- **① 目标**：第一屏回答「今天有没有待我裁决 / 市场什么状态 / 最近跑出什么」。
- **② 上下文**：设计见 [`pages/overview.md`](pages/overview.md)；`MorningBriefing` / `MarketMetrics` / `NavTiles` / `QuickBacktest` / `ConsoleHistory` 已存在。
- **③ 要求**：五块区域按 `pages/overview.md` §3 排布；待审 `null` 画「—」；磁贴与 `NAV_ITEMS` 同源；历史带三值徽标。
- **④ 约束与非目标**：不做自定义看板；不做实时刷新；不加策略健康格。
- **⑤ 验收**：`pages/overview.md` §7 五条；破坏验证：`null`→0 ⇒ 红。
- **⑥ 边界**：`pages/Dashboard.vue`、`components/dashboard/**`。

---

## P2 · 仪器房与系统面

### UI-REDESIGN-BACKTEST · 回测引擎与报告区 ✅ 🟢

- **① 目标**：从提交到报告全程状态可辨、血缘可查、读数不撒谎。
- **② 上下文**：设计见 [`pages/backtest.md`](pages/backtest.md)；已有 `BacktestForm/Progress/History`、`MetricsCards`、`EquityChart`、`TradeTable`、`DetailMetrics`、`ProvenancePanel`、`DatasetSnapshotPanel`、`MonitorPanel`、`ParamLockPanel`。
- **③ 要求**：① 表单 / 作业条 / 报告 / 四个侧滑面板按设计重排；② 三值状态与 `invalid_reasons`；③ async 503 点名配置原文；④ 导出只画后端支持的格式；⑤ 监控三态与「未评估」文案。
- **④ 约束与非目标**：不改 `BacktestResponse` 契约；不接 `/api/runs/{id}/*`；不做参数寻优；导出只画后端支持的格式（回测报告 html、批量 json）。
- **⑤ 验收**：`pages/backtest.md` §7 七条；破坏验证：`invalid` 归入成功 ⇒ 红。
- **⑥ 边界**：`pages/BacktestEngine.vue`、`components/backtest/**`。

### UI-REDESIGN-BACKTEST-COMPARE-WF · 对比与走向批量 ✅ 🟢

- **① 目标**：差异一眼可见；`invalid` 不冒充结论；未定义指标写「未定义」。
- **② 上下文**：`pages/BacktestCompare.vue`（`?ids=`）、`pages/WalkForwardBatch.vue`；未定义指标与泄漏控制/锁定参数能力已收口。
- **③ 要求**：① 差异表逐行带符号差值；② `invalid` 显式排除并说明；③ 权益叠加按 `--q-series-1..6`；④ 批量结果按 `GET /api/batch/{batch_id}`；⑤ 保持既有「未定义 + 原因」与锁定参数入口。
- **④ 约束与非目标**：不接 `POST /api/walkforward/window-lock|metrics`；不画 csv 导出。
- **⑤ 验收**：用例断排除说明与差值不含 `invalid`；用例断「未定义」不被 0 替代。
- **⑥ 边界**：`pages/BacktestCompare.vue`、`pages/WalkForwardBatch.vue`。

### UI-REDESIGN-STRATEGY · 策略库三视图 ✅ 🟡

- **① 目标**：只读库可读、编辑器可用、AI 提案可看；写不进去就直说。
- **② 上下文**：设计见 [`pages/strategy.md`](pages/strategy.md)；core 策略路由只读（`handlers_strategy.go:20-34`）；`POST /api/strategies` 与 promote 无路由；`PromoteGate.vue`、`ChampionBaselinePanel.vue` 已存在。
- **③ 要求**：① 三 tab 重画；② 保存 / promote 用 `NotWired`（无提交按钮）；③ Copilot 作业条 + 失败原文 + AI 通道视觉与「提案」标注；④ `champion/freeze` 503 三码 ⇒ 「不可判定」；⑤ 编辑器校验（`POST /api/expression/validate`）可选接入。
- **④ 约束与非目标**：不造策略资产写面；不接 challenger 对照；不复活因子写面；不做策略健康。
- **⑤ 验收**：`pages/strategy.md` §7 六条；破坏验证：未接线渲染成失败 toast ⇒ 红。
- **⑥ 边界**：`pages/StrategyHub.vue`、`StrategyLab.vue`、`StrategyBuilder.vue`、`Copilot.vue`、`components/copilot/PromoteGate.vue`、`components/strategy/ChampionBaselinePanel.vue`。

### UI-REDESIGN-FACTORS · 因子证据只读历史 ✅ 🟢

- **① 目标**：退役说明 + 只读历史，不复活写面。
- **② 上下文**：`UI-B05-FACTOR-HISTORY-READONLY` 已收口（`pages/FactorCitation.vue` + `api/factorAnalytics.ts`）。
- **③ 要求**：按 `pages/strategy.md` 的 `/factors` 区块重排；切换因子失败清空旧数据；空态「未登记」。
- **④ 约束与非目标**：不暴露 `POST /compute`；不改侧栏标签（三处同名约束继续成立）；不出现 `VERIFIED` 徽标与未实现能力词。
- **⑤ 验收**：现有 `FactorCitation.test.ts` / `factorAnalytics.test.ts` 全绿 + 新增布局用例。
- **⑥ 边界**：`pages/FactorCitation.vue`、`api/factorAnalytics.ts`。

### UI-REDESIGN-DATA · 数据管理作业控制台 ✅ 🟢

- **① 目标**：可筛可续的队列 + 排程管理 + 真实读数。
- **② 上下文**：设计见 [`pages/data.md`](pages/data.md)；`JobQueuePanel` / `SchedulePanel` / `SyncReadoutPanel` / `DataSourcePanel` / `DataImportForm` / `DataQualityPanel` 已存在；SSE 为全站唯一腿。
- **③ 要求**：① 新增 `?job=` 深链；② 动作后回读（cancel/retry/toggle/run-now）；③ cron 原文透传；④ 读数四态；⑤ `0/0` 不编诊断文案。
- **④ 约束与非目标**：不新增 SSE；不接 data 侧无反代端点（日历 / 上市窗口 / resolve）；不做湖仓类能力。
- **⑤ 验收**：`pages/data.md` §7 七条；破坏验证：把 `null` 当 0 ⇒ 红。
- **⑥ 边界**：`pages/DataSync.vue`、`components/sync/**`、`stores/sync.ts`。

### UI-REDESIGN-SCREENER · 选股与市场 ✅ 🟢

- **① 目标**：筛选 → 看行情 → 跳回测；票池读数不撒谎。
- **② 上下文**：`pages/Screener.vue` 已消费 `/api/screen`、`/api/ohlcv/{symbol}`、`/api/market/index`、`/api/stocks/count`。
- **③ 要求**：① 筛选结果表 + 行内跳 `/backtest?…` 预填；② 行情与指数独立错误态；③ `stocks/count` 的 `null` ⇒ 「未读取」；④ 基本面（`/api/fundamental/{symbol}`）可选接入。
- **④ 约束与非目标**：不接分钟线 / L2 / 逐笔；不做实时行情；筛选条件不落 URL。
- **⑤ 验收**：用例断 `null` 不画 0；用例断预填跳转参数正确。
- **⑥ 边界**：`pages/Screener.vue`、`api/market.ts`。

### UI-REDESIGN-OPS · 纸交易 / 告警 / 合规 / 系统管理 / 登录 ✅ 🟢

- **① 目标**：四个系统面各自可用且诚实；登录按鉴权三态引导。
- **② 上下文**：设计见 [`pages/ops.md`](pages/ops.md)；`ManualOrderPanel` / `RiskChainPanel` / `EmergencyFlatten` 已存在；`risk_chain` 口径由 `UI-V2-EXECUTION-RISK-CHAIN` 收口。
- **③ 要求**：① 闸门链三态与「读不到」；② 紧急平仓二次确认与无实盘暗示；③ 告警三件事；④ 合规四区独立错误态；⑤ 系统管理 403 原样；⑥ 登录三态（需登录 / open-access / bootstrap）。
- **④ 约束与非目标**：不接 risk 服务规则面与 broker 账本；不开放信号写面；不做策略健康。
- **⑤ 验收**：`pages/ops.md` §7 七条；破坏验证：`not_evaluated` 画成 pass ⇒ 红。
- **⑥ 边界**：`pages/{PaperTrading,Alerts,Compliance,SystemAdmin,Login,NotFound}.vue`、`components/paper/**`。

---

## P3 · 收口

### UI-REDESIGN-E2E-VISUAL · e2e 与视觉基线重对齐 ✅ 🟢

- **① 目标**：重做后 e2e 与视觉基线重新可信，不靠放宽断言。
- **② 上下文**：现有 31 spec / 220 例、14 张视觉基线；历史教训：盲等（`.catch(()=>{})` + `waitForTimeout`）与过期基线是假红主因；data-sync 需专用库 `tellurion_e2e`（见 `e2e/README.md`）。
- **③ 要求**：① 逐 spec 复跑并分诊「真失败 / 环境积污 / 过期基线」；② 盲等换成终态断言；③ 基线刷新前先证渲染正确（连跑多次比对）；④ 不得新增 skip / `test.fixme`。
- **④ 约束与非目标**：不为了绿改断言；不把环境问题登记成代码缺陷。
- **⑤ 验收**：e2e 全绿且 skip 数不增加；视觉基线连跑 5 次一致（或差异低于 pixelmatch 阈值并写明）；分诊记录写进本任务的施工记录。
- **⑥ 边界**：`e2e/**`、`web/tests/**`（或现行视觉基线目录）、`e2e/README.md`。

**施工记录（2026-12-10）**

- **栈与库（环境姿势，非代码缺陷）**：`docker compose -p tellurion-next -f docker-compose.yml -f deploy/compose/isolated-test.override.yml -f <仓外 %TEMP% 覆盖>` 起 `--profile full --profile orchestration-worker`，`RATE_LIMIT_PER_MINUTE=100000`、`ORCHESTRATION_URL=http://orchestration:8088`，前端 `npm run dev`（:5173）。**两个库分工**：回测/UI 走 `tellurion_fixture`（`market.ohlcv_daily_qfq` 三只票 + `stocks` + 由行情日期生成的 `market.trading_calendar`，`visible_at` 补齐成 PIT 知识时刻）；`data-sync` 三 spec 走**全空**的 `tellurion_sync`（否则 qfq 复权基漂移会撞 `row exists with different content`，即 README 记的「专用库」姿势）。
- **首轮 35 红的分诊**：① 25 条**环境陈旧**（旧库 `backtest_adjustment_anchors` 冻结摘要与现序列漂移 ⇒ `adjustment snapshot drifted`；`RISK_SERVICE_RESOLVE_ENABLED=false` ⇒ `risk_rules_unavailable`；`market.*` 无数据 ⇒ `datasets/resolve` 500）——换新夹具库 + 打开 risk resolve 后全绿，**不改一行断言**；② 6 条**过期基线**（重做后视觉必然变）——核对渲染无误后重录；③ 4 条**用例陈旧**（见下）。
- **用例修复（对齐产品，不是放宽）**：
  1. `api-backtest.spec.ts`：core 现要求 `locked_params` 三键且必须与引擎实际口径一致（费率是**部署口径**，请求体覆盖不了）⇒ 补锁定块、池子换三只票半年（单票单月 `zero_trades` 会被标 `invalid`，与 `completed` 是两件事）；原「提高佣金 ⇒ 收益下降」已不可能成立，改成钉住当前契约：不一致的锁定值拿 400 `locked_params_drift`。
  2. `copilot.spec.ts` / `copilot-e2e.spec.ts`：B-04 后 `/copilot` 是 strategy-lab 别名、页面第一张 `.n-card` 是 V1 基线卡 ⇒ 锚点改成 `.copilot-page`，不靠「第几张卡」排位。
  3. `evidence-probe.spec.ts`：质问他口计数原写死 5，同页监控/数据集面板也会带入口（取决于读面可用性）⇒ 改成「指标卡数 == 卡内入口数」。
  4. `backtest-engine.spec.ts`：`prov-risk-rules-hash` 原断言写死「未配置」（依赖 risk resolve 关闭）⇒ 按契约判「要么未配置，要么 32~64 位 hex」，两种装配姿势都成立、且都不许前端编值。
  5. `critical-e2e.spec.ts`：三条**恒真断言**改成真断言 —— 断网用例从「`body.isVisible()` + sleep 3s」改成等可见失败原因；空池用例从 `expect(hasValidation || true)` 改成「有可见提示且**没发 POST**」；倒置区间用例从 `typeof bool === 'boolean'` 改成「若发请求则 start<=end，否则必须有可见拦截提示」。
- **验收证据**：pass A（夹具库，11 spec）`127 passed`；pass B（夹具库，其余 17 spec）`88 passed + 2 skipped`；pass C（`tellurion_sync`，3 个 data-sync spec）`23 passed`；合计 **238 passed / 2 skipped / 240 例**，skip 数与改动前一致。视觉基线 `--update-snapshots` 重录后连跑 5 次 `14 passed`（1.1m/次）。

### UI-REDESIGN-A11Y-KEYBOARD · 键盘 / 焦点 / 减少动效 ✅ 🟢

- **① 目标**：键盘可完成主线操作，动效不承载必要信息。
- **② 上下文**：`CommandPalette.vue`（⌘K，同源 `NAV_ITEMS`）；`--q-focus` 为可达性承重件；`prefers-reduced-motion` 下 `--q-transition` 降为 `0.01ms`。
- **③ 要求**：① 抽屉 / 浮层焦点管理与返回焦点；② `Esc` 关浮层、`R` 只重拉 GET；③ 收益方向不只靠颜色（配符号）；④ 减少动效下信息不丢。
- **④ 约束与非目标**：不移除焦点环；不引入新动画库；四干预不进命令面板。
- **⑤ 验收**：可达性用例（焦点返回、Esc、reduced-motion）；grep 判据：命令面板无四干预项。
- **⑥ 边界**：`components/layout/**`、各抽屉/浮层组件。

**施工记录（2026-12-10）**

- 焦点：`CommandPalette.vue` 打开时记住 `previouslyFocused`，关闭（Esc / 选中 / 点遮罩）后 `focus()` 还回去；`EvidenceProbe.vue` 的证据浮层同样回焦到触发按钮。
- 快捷键：`R` 统一走 `composables/useRefreshKey.ts`（只接收 GET 重拉函数；输入中 / 带修饰键不抢）；已接入 10 个页面：Dashboard、Alerts、Screener、PaperTrading、Explore、ReviewDesk、FactorCitation、BacktestCompare、Compliance、SystemAdmin。写动作（下单 / 取消 / 强制评估 / 采纳 / 保存 / 装插件）一律不挂 `R`。
- 方向不只靠颜色：`utils/format.ts` 的 `fmtPercent` 恒带 `+`/`-`；缺失值写「未读取」而非染色 0。
- 减少动效：`styles/variables.css` 在 `prefers-reduced-motion` 下把 `--q-transition` 降为 `0.01ms`，`--q-focus` 保留（`styles/variables.test.ts` 钉住两条）。
- 破坏验证（`%TEMP%` 副本，已删）：去掉 `isTypingTarget` 守卫 ⇒ `useRefreshKey.test.ts`「输入框里打 r 不触发」红；`BacktestCompare.vue` 摘掉 `useRefreshKey(...)` ⇒ 「按 R 重拉一次对比报告」红（1≠2）。

---

## 挂起（需主任裁决或前置未满足，不替主任拍板）

| ID | 目标 | 前置 / 重开条件 | 非目标 |
|---|---|---|---|
| UI-REDESIGN-EXPLORE-SSE ⏸ 🔴 | 探索 run 用 `GET /api/explore/runs/{id}/stream` 替代轮询 | ① 改 `web/src/a08-boundaries.test.ts` 登记集（把 explore 的 stream 使用点登记进去）；② 真栈验证三态鉴权下 SSE 是否放开；③ 断流回退轮询策略定案 | 不改后端；不新增第二条 SSE |
| UI-REDESIGN-ORCHESTRATION-UI ⏸ 🔴 | 运行中心 / 研究协议 / 晋级账本 / 双跑 / 五维监控页面 | core 补 `/api/runs/*`、`/api/research/*`、`/api/promotions/*`、`/api/dual-runs/*` 的反代或等价读面 | 不直连 orchestration；不造占位页 |
| UI-REDESIGN-STRATEGY-ASSET-UI ⏸ 🔴 | 策略定义 CRUD / 版本 / 构建 / promote / lifecycle | core 反代 strategy 服务，或策略资产读面在 core 落地 | 不在前端模拟入库 |
| UI-REDESIGN-RISK-ANALYTICS-UI ⏸ 🔴 | 风控规则治理 / 归因 · 敏感性 · 蒙特卡洛报告 | core 反代 risk / analytics 服务 | 不重算指标（口径唯一归 analytics） |
| UI-REDESIGN-INDUSTRY-MACRO-UI ⏸ 🔴 | 行业与宏观页面 | 主任新裁决（2026-11-13 选 B：仅 API、无 UI） | 不擅自加导航项 |
| UI-REDESIGN-CHALLENGER-COMPARE ⏸ 🔴 | V1 / challenger 对照与回退状态 | core 补 `GET /api/champion/challengers`、`/compare` 及同口径指标 / 样本外状态 / 证据字段 | 不造占位对照 UI |
| UI-REDESIGN-REVIEW-RANKING ⏸ 🔴 | 摘要聚合排序（缺口 G1） | 后端提供聚合排序读面 | 不把前端近似排序包装成后端结论 |
| UI-REDESIGN-EXPERIMENT-DEEPQUERY ⏸ 🔴 | 实验日志深查询（缺口 G5） | 后端提供深查询读面 | 不用 run 详情硬凑 |

---

## 更新记录

| 日期 | 变更 |
|---|---|
| 2026-12-10 | 初版：P0–P3 共 17 条六字段任务 + 8 条挂起项；未登记进主台账 |
| 2026-12-10 | P0–P3 全部收口：`A11Y-KEYBOARD`（R 接入 10 页 + 焦点返回 + reduced-motion）、`E2E-VISUAL`（31 spec / 240 例 = 238 passed + 2 历史 skip；14 张基线重录并连跑 5 次一致）。代码与台账已提交（代码 `852f3c3` / `be63640` / `3e4620a` / `42ff27d`，台账 `23e6f80`） |
| 2026-12-12 | 状态复核：17 条全部 ✅（`RESEARCH-EXPLORE` 由 🔶 订正为 ✅），标题/进度表与正文六字段标题的完成标记对齐；登记为主台账 §一「子台账 2」 |
