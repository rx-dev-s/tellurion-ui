# UI 重做设计（v3）— 入口

> **状态**: **已落地（2026-12-12 登记）** — 本轮 UI 重做的设计基准；17 条任务已全部收口，代码、e2e 与视觉基线均已提交（见 [`TASKS.md`](TASKS.md)）。
> **日期**: 2026-12-10（设计定稿）/ 2026-12-12（状态复核）
> **定位**: 本目录是**本轮 UI 重做的设计基准**。上一轮（stitch UX 重构，A/B/G 组）已收口归档；本轮只做「在现有后端可达能力内把 UI 重画一遍」，不发明后端没有的能力。
> **依赖真相**: [`../ui-dependency-inventory.md`](../ui-dependency-inventory.md)（2026-12-09 逐仓源码实测，118 个 openapi path + 5 个不可达服务的分诊）。本目录**不复制**端点全表，只按族引用。

---

## 0. 为什么是这组文件

目标是两份：人一眼看懂、**别的开发 agent 拿到就能施工并自证**。所以按「逐层披露 + 可并行领取 + 可机械核对」拆：

| 文件 | 回答什么 | 谁读 |
|---|---|---|
| `README.md`（本文） | 范围、真相源优先级、不可变边界、台账状态 | 所有人，先读 |
| [`01-ia.md`](01-ia.md) | 导航 / 路由全集 / 深链 / 布局骨架 / 改 IA 必须同步什么 | 实现 agent、评审 |
| [`02-flows.md`](02-flows.md) | 主线 flow 逐步（动作 → 端点 → 状态 → 失败分支）+ 状态机 | 实现 agent |
| [`03-patterns.md`](03-patterns.md) | 横切模式（异步作业、订阅、读数语义、证据质问、错误分级…） | 实现 agent（每页都要用） |
| [`pages/*.md`](pages/) | 每页：目标 / 区块 / 组件与状态 / 交互 / 依赖端点 / 验收判据 / 非目标 | 领取该页的 agent |
| [`TASKS.md`](TASKS.md) | 六字段任务（一 task 一 commit）+ 挂起项与重开条件 | 派工、验收 |

三条写法纪律：

1. **端点形状以 core `openapi.yaml` 为唯一真相**；本页/本目录列出的端点若与 openapi 不一致，以 openapi 为准并回头修文档。
2. **不复制契约、不复制依赖全表**：端点按 `ui-dependency-inventory.md` 的族号引用（如「族 4.7」）。
3. **每条判据可机械执行**：写「哪个用例 / 哪条命令 / 哪个 grep 命中数」，不写「看起来没问题」。

---

## 1. 范围

**做**

- 17 条路由 + 3 个策略库内嵌视图全部重画（页面清单与 `web/src/pages/` 一致，见 `docs/ARCHITECTURE.md` §3.1.1）。
- 三条横切系统重做：异步作业条、订阅层（轮询/SSE 同一接口）、读数与状态语义（`null` / `0` / 缺键 / `503` / `not_evaluated`）。
- 把「后端不可达 / 未接线 / 契约缺口」变成**显式空态与诚实文案**，删掉一切纸面功能与幻觉控件。
- 保持三节奏主线闭环：给方向（30 秒）→ 看摘要（5 分钟）→ 深挖回放（按需）→ 拍板。

**不做（本轮明确不做）**

- 不做 orchestration / strategy / risk / analytics / broker 原生面的页面 —— 浏览器不可达（inventory §3），前置是 core 补反代，属挂起项。
- 不新增后端能力、不改契约、不加反向代理、不引入新前端依赖（Naive UI 保持）。
- 不改导航结构（14 项 5 组已由 A-13 收敛，本轮零改动，见 `01-ia.md` §1）。
- 不做分钟线 / 盘中时点 / L2 / 逐笔 / 实盘执行网关 / 实时行情流（产品边界）。
- 不把 e2e 真失败改成跳过或放宽断言（`AGENTS.md` §3）。

---

## 2. 真相源与优先级（冲突时从上往下让）

| # | 真相源 | 管什么 |
|---|---|---|
| 1 | core `openapi.yaml`（`GET /api/openapi.yaml` 直出） | 端点形状、字段、错误码。UI 只读不复制 |
| 2 | [`../ui-dependency-inventory.md`](../ui-dependency-inventory.md) | 端点可达性、鉴权档、UI 现状、缺口分诊 |
| 3 | `../stitch_quantlab_ux_redesign/obsidian_precision_quant/DESIGN.md` v2.0 → 运行时 `web/src/styles/variables.css` | 设计 token（**禁止另立颜色值**） |
| 4 | `../principles.md` · `../interaction.md` · `../components.md` · `../visual.md` | 设计系统硬规则（状态 / 反馈 / 组件用法 / 视觉） |
| 5 | `../user-flows.md` v1.1 | 需求基线、IA 语义、术语 |
| 6 | **本目录** | 重做后的页面级设计与横切模式 |
| 7 | `../pages/*.md` | 上一轮页面设计；与本目录冲突时以本目录为准，旧文档按 `TASKS.md` 的 `UI-REDESIGN-DOC-ALIGN` 标注 superseded |
| 8 | `tellurion-docs:docs/archive/odr/odr-066-stitch-design-review-and-boundary-ruling.md` | stitch 12 屏 = **参考件非规格**；其越界 / 违规 / 幻觉 / 缺口四类删除清单继续有效 |

> 跨仓引用一律写 `repo:path` 纯文本，不做可点击相对链接。

---

## 3. 不可变边界（违反 = 设计不成立）

**产品边界**

- AI 是操作员不是生成器；UI 永远展示「AI 说」而非「系统判定」，不用「推荐 / 建议买入 / 目标价 / 评级」类决策性措辞。
- 验证器输出 = 概率估计 + 质疑清单，**没有**通过 / 不通过二值；`unassessed` 必须显示为「未评估」。
- 四个干预动作（叫停 / 指方向 / 追问 / 标记）是一等公民，任何展示 AI 探索处都必须可达。
- 证据回溯内嵌在决策路径上（数字旁），不是独立查询功能；没有坐标的数字显式写「无法回溯」。

**渲染语义（继承 inventory §7）**

- 状态三值 `completed` / `invalid`（警示 + `invalid_reasons`）/ `failed`；**禁止以 `result.id` 存在判成功**。
- `null` = 没有读数，`0` = 读数为 0，缺键 = 「未读取」，**不补 0**。
- `not_evaluated` 不是 `pass`；`verdict` / `summary` 独立成条，不从明细反推。
- `503` ≠ 「否」：`/api/champion/freeze` 三码、`/api/risk/breaker` 的 `unknown`、数据版本缺失一律画「不可判定 / 未登记」。
- 写操作不自动重发；异步作业必须「提交 → id → 轮询/订阅 → 终态」。
- 403 不隐藏入口；401 清 token 跳登录，不无限重试。

**仓边界（`AGENTS.md` §3）**

- 不直连数据库；不复制 `openapi.yaml`；不在 `web/` 做服务端逻辑；不做权限判定（只做展示级隐藏）。

---

## 4. 与既有文档的关系

| 文档 | 本轮怎么处理 |
|---|---|
| `../user-flows.md` v1.1 | 需求基线继续有效；其 §3.2 导航代码块是 `nav-labels.test.ts` 的解析源，**本轮不改** |
| `../ui-dependency-inventory.md` | 依赖真相；本目录按族引用，不重抄 |
| `../stitch_quantlab_ux_redesign/`（12 屏 + ANNOTATIONS + TASKS） | 参考件与上一轮台账，**不删不改**；其删除清单继续约束本轮 |
| `../pages/*.md` | 上一轮页面设计；本轮重画后标 superseded（任务 `UI-REDESIGN-DOC-ALIGN`） |
| `../../api-schema.md` | 本仓消费面唯一真相；**新增 / 修改消费面必须同步它**（`docs/README.md` §3） |
| `../../ARCHITECTURE.md` §3.1.1 | 页面全集登记；实现阶段增删页面文件必须同步（`check-page-inventory.mjs` 会红） |

---

## 5. 术语（沿用 `../user-flows.md` §7）

run / 尝试（attempt）/ 假设 / 裁决（verdict）/ 质疑清单 / 因果维 / 路径缩略图 / 拍板采纳 / 证据坐标（`content_hash`）/ `invalid` / 底座（仪器）/ 实验室主任 · AI 实验员 · 验证器。

新增两个本轮术语：

- **读数四态**：`值` / `0` / `未读取（缺键或 null）` / `不可判定（503 / unknown / not_evaluated）`。
- **能力未接线**：后端能力存在但浏览器不可达、或路由未开通、或读面未装配。UI 统一用「能力未接线」空态，**不画假控件、不写「敬请期待」以外的承诺**。

---

## 6. 台账状态（开工前必读）

- [`TASKS.md`](TASKS.md) 是**本轮任务台账（2026-12-12 已收口）**，沿用六字段（① 目标 ② 上下文 ③ 要求 ④ 约束与非目标 ⑤ 验收 ⑥ 边界），ID 形如 `UI-REDESIGN-*`。
- **本仓规则是「没有单号别开工」**（`AGENTS.md` §5）。本目录 17 条任务已于 2026-12-12 在主台账 `docs/TASKS.md` §一登记为「子台账 2」（只列 ID、不搬正文），无开放项。
- 上一轮 UX 子台账 `../stitch_quantlab_ux_redesign/TASKS.md` 保持原样（其开放项已全部收口），本轮不往里追加。
- 需主任裁决的项在 `TASKS.md` §挂起，**不替主任拍板**，每条写明前置与重开条件。

---

## 7. 改动时必须同步什么（守卫清单）

| 改什么 | 必须同步 | 守卫 |
|---|---|---|
| 导航项 / 标签 / 顺序 | `../user-flows.md` §3.2 代码块 + `web/src/components/layout/navItems.ts` | `web/src/components/layout/nav-labels.test.ts` 逐项比对 |
| 页面文件 / 路由 | `docs/ARCHITECTURE.md` §3.1.1 PAGE-INVENTORY 块 | `scripts/check-page-inventory.mjs`（三方一致） |
| 设计 token | `DESIGN.md` → `variables.css` → `App.vue` → `../visual.md` | `scripts/check-design-docs.mjs`（快照逐值一致；活跃层禁 v1 八色 hex） |
| 消费面（新增 / 改端点用法） | `docs/api-schema.md` | 评审检查项（`docs/README.md` §3） |
| 静态托管 / `/api` 反代 / 端口 / 探针 | `docs/runbook.md` | 评审检查项 |
| SSE 使用点 | `stores/sync.ts`（`new EventSource(` 只允许出现在此） | `web/src/a08-boundaries.test.ts`（fail-closed 登记集；新增未登记命中即红） |

---

## 更新记录

| 日期 | 变更 |
|---|---|
| 2026-12-10 | 初版：基于 2026-12-09 依赖盘点产出 UI 重做设计的入口、范围、真相源与边界 |
