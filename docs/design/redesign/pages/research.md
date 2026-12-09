# 页面 · 研究主线（探索观察 / 审阅台 / 证据兜底）

> 路由 `/explore` · `/review` · `/evidence` · 文件 `pages/Explore.vue` · `pages/ReviewDesk.vue` · `pages/Evidence.vue` · 依赖族 4.7 / 4.8
> 这是产品的核心闭环：**给方向 → 看摘要 → 深挖回放 → 拍板**。本轮重做的重点全在这三页。

---

## 1 目标与用户故事

- **给方向（30 秒）**：写下方向与约束，提交后立刻可离机；回来能回到同一 run。
- **看摘要（5 分钟）**：不点进详情就能判断「值不值得深挖」，并能拍板。
- **深挖回放（按需）**：能回答「为什么是这个结果」，拿得到证据或明确的「无法回溯」。
- **四干预**在所有展示 AI 探索的地方都可达（叫停 / 指方向 / 追问 / 标记）。

## 2 路由与深链

| 路由 | 深链 | 备注 |
|---|---|---|
| `/explore` | `?run=<run_id>`（**本轮新增**） | 无参数时回退 `localStorage.ql.lastRunId`（保留既有行为） |
| `/review` | `?tab=review\|calibration\|ledger`、`?run=<run_id>` | `review` 为默认 tab，缺省不写进 URL |
| `/evidence` | `?content_hash=<hash>` | 兜底页，仍走 AppLayout；不入导航 |

## 3 区块布局

**探索观察 `/explore`**

```
┌───────────────┬──────────────────────────────┬───────────────────────┐
│ 方向/约束表单   │ 尝试时间线（按 seq 升序）      │ 裁决面板（选中尝试）     │
│ + 最近 run     │  · 当前最优标记 / 已放弃高亮    │  六维 · 质疑 · 因果     │
│               │  · 失败尝试显示 error          │  · 证据质问入口         │
├───────────────┴──────────────────────────────┴───────────────────────┤
│ 干预条：叫停 · 指方向 · 追问（挂选中尝试）· 标记                        │
├──────────────────────────────────────────────────────────────────────┤
│ 研究上下文（折叠，P2）                                                 │
└──────────────────────────────────────────────────────────────────────┘
```

**审阅台 `/review`**

```
┌──────────────────────────────────────────────────────────────────────┐
│ Tabs：候选审阅(review) │ 校准驾驶舱(calibration) │ 实验日志(ledger)      │
├───────────────────────────────┬──────────────────────────────────────┤
│ 候选卡（列表）                 │ 详情：六维微条 + 质疑分级 + 证据探针     │
│ 三要素：六维 · 质疑 · 证据      │ 拍板：采纳/搁置/否决 + 理由 + 自报把握   │
│ 排序标注：前端近似             │ 入库说明：策略资产入库未接线             │
└───────────────────────────────┴──────────────────────────────────────┘
```

## 4 组件与状态

| 区块 | 复用 | 关键语义 |
|---|---|---|
| 干预条 | `review/InterventionBar.vue` | 叫停二次确认；steer 409 = 本轮已结束；ask 的 `source` 标注为「照实回答」；mark 是流水标注**不是裁决** |
| 裁决面板 / 六维条 | `validation/VerdictPanel.vue`、`review/VerdictBars.vue` | 六维固定顺序；缺维 = 未评估；`unassessed` 有否决权；综合概率 = 已评估最小值（一维未评估 → `null`）；最弱一环前端算 |
| 质疑清单 | 同上 | `blocking` / `warning` / `note` 三档 |
| 因果维 | 同上 | 仅最终候选：机制 + 可证伪预测（`testable/passed/failed`）+ 概率 |
| 试验分账 | 同上 | `num_trials` / `failed_trials` 缺席 → 「未登记」，不补 0 |
| 证据质问 | `evidence/EvidenceProbe.vue` + `EvidenceRecord.vue` | ≤2 次点击、0 跳页；无坐标 → 「无法回溯」+ 原因 |
| 校准驾驶舱 | `review/CalibrationPanel.vue` | 四读数独立、`pending` 单档、`holdout` 不合并 |
| 实验日志 | `review/AdoptionLedger.vue` | 只读；缺字段「未登记」；聚合「本页现算」需标注 |
| 证据兜底页 | `evidence/EvidenceLookup.vue` + `EvidenceRecord.vue` | 独立查询，仅兜底 |

**状态**（两套别混，见 `../02-flows.md` §3）：探索 run = 观察中 / 已结束 / 已叫停 / 读取失败；尝试 = `ok=true`（有/无裁决）/ `ok=false`（显示 `error`，无裁决面板）。

## 5 交互

- 提交探索：方向（必填）+ 约束 → 合成 `description` 提交（**后端无独立约束字段**，不新造）；成功后跳 `/explore?run=<run_id>` 并写 `localStorage.ql.lastRunId`。
- 轮询：`running=true` 时轮询 `GET /api/explore/runs/{id}`，结束即停（P2）；失败保留上次数据 + 错误标记。
- 四干预：**全部禁止乐观更新**，动作后回读 run 详情再渲染；写失败不重发。
- 拍板：`claimed_confidence` 必填 ∈ [0,1]（缺 → 400）；`proposal_id` 幂等键（建议 `<run_id>:<seq>`），重复 → 409「已记录过，不可改」；提交成功后台账 tab 出现新行。
- 排序：候选排序为**前端近似**（缺口 G1），页面必须显式标注，不得写成「按可信度排序」。

## 6 依赖端点

| 端点 | 用途 | 读不到 / 失败时 |
|---|---|---|
| `POST /api/explore/runs` | 提交方向 | 4xx/5xx 原样展示，不自动重发 |
| `GET /api/explore/runs/{id}` | 状态 + attempts | 错误态；不画成「已结束」 |
| `POST /api/explore/runs/{id}/stop` | 叫停 | 二次确认；返回 `stopping` 后回读至 `running=false` |
| `POST /api/explore/runs/{id}/steer` | 指方向 | 409 = 本轮已结束，不重试 |
| `POST /api/explore/runs/{id}/attempts/{seq}/ask` | 追问 | 答案只来自该次尝试证据；标注 `source` |
| `POST /api/explore/runs/{id}/attempts/{seq}/mark` | 标记 | 流水标注，不参与校准，可重复 |
| `GET /api/explore/runs/{id}/research-contexts` | 研究上下文（P2） | 显式空态，不造行 |
| `GET /api/review/pending` | 待审聚合 | `null` → 「—」+ 源状态 |
| `GET /api/pipeline/calibration` | 校准 + 台账 | 错误态 + 重试（只读） |
| `POST /api/pipeline/adoption` | 拍板 | 400（缺把握）/ 409（重复）语义化展示 |
| `GET /api/evidence/{content_hash}` | 证据原始记录 | 无坐标 → 「无法回溯」 |

> `explore` / `tools` 子路径 core 只有通配，形状以 `tellurion-agent:docs/api-schema.md` 为准；本轮**不接** `GET /api/explore/runs/{id}/stream`（挂起项）。

## 7 验收判据（可机械执行）

1. 用例：四干预各一条「成功后回读再渲染」（断请求序列：POST → GET）。
2. 用例：steer 409 与 adoption 409 各一条，断言**不重试**且展示语义文案。
3. 用例：六维固定顺序；缺维渲染「未评估」；一维未评估时综合概率为 `null` 而非 0。
4. 用例：失败尝试（`ok=false`）无裁决面板且显示 `error`。
5. 用例：待审 `null` 渲染「—」；破坏验证（`null`→0）⇒ 红。
6. 用例：证据无坐标时出现「无法回溯」且**没有**可点击的假入口。
7. 用例：候选列表出现「排序为前端近似」标注。
8. 用例：`/explore?run=` 直链能恢复同一 run；无参数时回退 `localStorage`。
9. grep 判据：禁用决策性措辞（推荐 / 建议买入 / 目标价 / 评级）命中数 = 0。

## 8 非目标

- 不做摘要聚合排序的后端能力（G1）；不做实验日志深查询（G5）；不接 explore SSE；不建策略健康页；不在本页做策略资产入库（strategy 服务不可达）。
