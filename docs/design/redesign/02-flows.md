# 02 · 用户流程与状态机（Flows）

> 需求基线：`../user-flows.md` v1.1（三节奏 + F1–F18）。本文只补「每步打哪个端点、失败怎么落、状态怎么变」，不重复 UX 论述。
> 端点形状以 core `openapi.yaml` 为准；`explore` / `tools` 子路径 core 只有通配，形状以 `tellurion-agent:docs/api-schema.md` 为准。

---

## 1. 三节奏（本轮不变）

| 节奏 | 时长 | 页面 | 完成判据 |
|---|---|---|---|
| 给方向 | 30 秒 | `/explore` | run 已提交且 URL 带 `?run=`，可离机 |
| 看摘要 | 5 分钟 | `/review` | 能在不点进详情的情况下判断「值不值得深挖」 |
| 深挖回放 | 按需 | `/explore` + 证据侧滑 | 能回答「为什么是这个结果」并拿到证据或「无法回溯」 |

---

## 2. 主线 flow

### F1 给方向（30 秒）

| 步 | 动作 | 端点 | 成功 | 失败分支 |
|---|---|---|---|---|
| 1 | 填「方向」（必填）+「约束」 | — | 本地校验通过 | 方向为空 → 就地提示，不发请求 |
| 2 | 提交 | `POST /api/explore/runs` `{description, max_tries?, lookback_min?, lookback_max?}` → `{run_id, max_tries}` | 跳 `/explore?run=<run_id>`（本轮新增深链） | 4xx/5xx 原样展示错误；**不自动重发** |
| 3 | 记住本轮 | — | 同时写 `localStorage.ql.lastRunId`（保留既有行为，作为无参数回退） | — |

- 表单只有两个输入；**后端没有独立「约束」字段** → 提交时把方向与约束合成 `description`，不新造字段。
- `max_tries` / `lookback_*` 本轮不新增输入（现有表单没有），缺省由后端决定。

### F2 看摘要（5 分钟）

| 步 | 动作 | 端点 | 渲染要点 |
|---|---|---|---|
| 1 | 顶栏待审角标 | `GET /api/review/pending` → `{pending: number\|null, as_of?, sources[{name, status, pending, error?}]}` | `pending` 为数字才画数字；**`null` 画「—」**（任一源不可用或无配置源，绝不做部分求和）；悬浮列出各源 `status` + `error` |
| 2 | 候选列表 | `GET /api/explore/runs/{id}` → `{run_id, running, stopped?, attempts[], best_seq?}` | 候选卡三要素：六维微条 + 质疑分级 + `EvidenceProbe` |
| 3 | 排序 | — | **前端近似排序**（后端无聚合排序端点，缺口 G1）；UI 必须显式标注「排序为前端近似」，不得写成「按可信度排序」 |

### F3 四干预（一等公民，任何展示 AI 探索处都必须可达）

| 干预 | 端点 | 请求 | 语义与失败 |
|---|---|---|---|
| 叫停 | `POST /api/explore/runs/{id}/stop` | `{}` → `{run_id, stopping}` | 二次确认；确认后按钮进 loading，返回 `stopping` 不等于已停 → **回读** run 详情直到 `running=false`；叫停态在 UI 显著区分 |
| 指方向 | `POST /api/explore/runs/{id}/steer` | `{direction, attempt_seq?}` → `{accepted, count, directions[], applied_to}` | 只作用于**后续**尝试；run 已结束 → **409**，UI 写「本轮已结束，指方向不会生效」，不重试、不吞错 |
| 追问 | `POST /api/explore/runs/{id}/attempts/{seq}/ask` | `{question}` → `{answer, source:'evidence', evidence?}` | 答案是**照实回答**（从该次尝试自身证据拼装），不是再生成一段解释；UI 标注 `source` |
| 标记 | `POST /api/explore/runs/{id}/attempts/{seq}/mark` | `{kind:'derive'\|'promote', note?, actor?}` → `ExploreMark` | 流水标注：**不是裁决、不参与校准、同一坐标可重复标记**；UI 不得渲染成「已通过/已晋级」 |

**硬约束**：四个动作全部**禁止乐观更新**——请求成功后必须回读 `GET /api/explore/runs/{id}` 再渲染；写失败不重发。

### F4 深挖回放（按需）

| 步 | 动作 | 端点 | 渲染要点 |
|---|---|---|---|
| 1 | 列出尝试 | `GET /api/explore/runs/{id}` | **按 `seq` 升序**（`orderAttemptsBySeq`，不信后端数组顺序）；`best_seq` 标「当前最优」 |
| 2 | 选中某次 | — | 失败尝试（`ok=false`）显示 `error`、**无裁决面板**（没有回测结果就没有可被证伪的东西） |
| 3 | 被放弃分支 | — | 高亮「已放弃」及其原因，不隐藏 |
| 4 | 就地追问 | `attempts/{seq}/ask` | 追问入口挂在**该次尝试**上，不挂在 run 上 |
| 5 | 研究上下文（可选，P2） | `GET /api/explore/runs/{id}/research-contexts` | 折叠区；读不到就显式空态，不造行 |

### F5 裁决阅读（验证器输出 = 概率 + 质疑，不是通过/不通过）

| 元素 | 口径 |
|---|---|
| 六维 | 固定顺序 `statistical → economic → robustness → bias → redundancy → causal`（`DIMENSION_ORDER`，不靠对象键序） |
| 未评估 | 维度**不在 `dimensions` map 里** = 未评估；`unassessed[]` 有**否决权**（即使混进数值也不参与计算） |
| 综合概率 | `assessedProbability` = 已评估维度的最小值；一维都没评估 → `null`（不是 0） |
| 最弱一环 | 前端算 `weakestDimension`，**不采信后端 `weakest` 字段**（同一口径避免两处算法漂移） |
| 质疑清单 | `challenges[]` 按 `severity`：`blocking` / `warning` / `note` 三档分级展示 |
| 因果维 | 只对最终候选有（`causal`）：机制 `mechanism` + 可证伪预测 `testable/passed/failed` + 概率；**只讲得出但验不了的不算** |
| 试验分账 | `num_trials` / `failed_trials` 缺席 → 「未登记」，**不补 0**（`failed_trials` 是环境/执行失败，不是策略表现差） |
| 失败尝试 | 无裁决面板 |

### F6 证据质问（内嵌，不跳页）

| 步 | 动作 | 端点 | 渲染要点 |
|---|---|---|---|
| 1 | 点数字旁的质问入口 | — | `EvidenceProbe` 右侧滑；**≤2 次点击、0 跳页** |
| 2 | 取原始记录 | `GET /api/evidence/{content_hash}` | 展示 `citation`（source / dataset / key / as_of / content_hash） |
| 3 | 无坐标 | — | 显式写「无法回溯」+ 原因，**不做无坐标的假入口** |
| 4 | 需要独立窗口 | `/evidence?content_hash=<hash>` | 兜底页仍走 AppLayout |

### F7 拍板采纳

| 步 | 动作 | 端点 | 语义 |
|---|---|---|---|
| 1 | 选采纳 / 搁置 / 否决 + 填理由 | — | 理由必填（本地校验） |
| 2 | 填自报把握 | — | `claimed_confidence` 必填且 ∈ [0,1]；**后端拒绝把「没说多少把握」记成默认值**（缺 → 400） |
| 3 | 提交 | `POST /api/pipeline/adoption` `{proposal_id, actor, intervention?, adopted, claimed_confidence, is_holdout?, outcome_hit?, result_ref?}` | `proposal_id` 是**幂等键**（建议 `<run_id>:<seq>`）；重复写入 → **409**，决策不可回写 → UI 写「已记录过，不可改」 |
| 4 | 回显 | 台账 / 校准 tab | `outcome_hit: null` = **pending（尚未回填）**，与「没传」不是同一个意思 |
| 5 | 入策略资产库 | — | **能力未接线**：strategy 服务对浏览器不可达（inventory §3）。UI 显式说明「采纳已记账，策略资产入库未接线」，不给假按钮 |

### F8 校准与实验日志（审阅台第二 / 第三 tab）

| 步 | 端点 | 渲染要点 |
|---|---|---|
| 校准驾驶舱 | `GET /api/pipeline/calibration` → `{sample_size, hit_rate, claimed_rate, calibration_error, brier_score, pending, holdout{sample_size, hit_rate}, entries[]}` | 四个读数各自独立；`pending` 单独一档；`holdout` 与全量分开展示，不合并 |
| 实验日志 | 同上 `entries[]` | 只读；缺字段写「未登记」；聚合按台账现算（后端无聚合端点时，UI 标明「本页现算」） |

---

## 3. 状态机（**四套，别混**）

**① 探索 run**（`ExploreStatus`）

```
提交 → 观察中(running=true) ──► 已结束(running=false)
                              └─► 已叫停(running=false 且 stopped 有值)
读取失败 → 显式错误态（不画成「已结束」）
```

**② 尝试 attempt**（`AttemptView`）

```
ok=true  → 有 verdict? 有 → 裁决面板；无 → 「未评估」
ok=false → 显示 error，**无裁决面板**
```

**③ 回测 job**（`runStatus.ts` 三值，**不属于探索 run**）

```
completed → 正常报告
invalid   → 警示态 + invalid_reasons 逐条列出（禁止以 result.id 存在判成功）
failed    → 失败态 + 原因
```

**④ 采纳记录 / 待审聚合**

```
outcome_hit: true | false | null(pending，尚未回填)
review pending: number（所有源都答话）| null（任一源 unavailable 或无配置源）
```

---

## 4. 仪器面与系统面 flow（简表）

| Flow | 页面 | 主要端点 | 现状与约束 |
|---|---|---|---|
| F9 手动回测 | `/backtest` | `POST /api/backtest`（`mode=sync/async`）→ `GET /api/backtest/{id}` → `/report` `/trades` `/equity` `/monitor` `/provenance` `/export/{format}` | 异步分支未配 `ORCHESTRATION_URL` → **503 且点名配置**；UI 不假设「提交即异步」 |
| F10 对比 | `/backtest/compare` | `GET /api/backtest/compare?ids=` | `invalid` 结果显式标注/排除，不静默参与对比 |
| F11 策略库 | `/strategy-lab` | `GET /api/strategies`、`/api/strategies/{id}`（只读）；Copilot `POST /api/copilot/generate` → `GET /generate/{job_id}` 轮询 → `/stats` | `POST /api/strategies` 与 promote **core 无路由** → 写面统一「能力未接线」；Copilot 失败原因原样展示 |
| F12 因子 | `/factors` | `GET /api/factor-analytics/factors` `/{factor}/returns` `/{factor}/ic` | 不暴露 `POST /compute`；`/api/factors/{name}` 仍 410，退役说明保留 |
| F13 数据管理 | `/data-sync` | `/api/sync/jobs*`（含 **SSE** `/progress`）、`/workers`、`/scheduler/stats`、`/schedules` 6 条、`/api/datasource/status\|health`、`/api/datasets/{hash}` | 全站唯一 SSE 腿；排程 cron 合法性由后端校验，前端不猜 |
| F14 选股与市场 | `/screener` | `POST /api/screen`、`GET /api/ohlcv/{symbol}`、`GET /api/market/index`、`GET /api/stocks/count` | `stocks/count` 的 `null` ≠ `0` |
| F15 告警 | `/alerts` | `GET /api/alerts/history\|stats`、`POST /api/alerts/force-check` | 策略健康（regime/drift/周报）**未建**，不画 |
| F16 执行 | `/paper-trading` | `GET/POST /api/execution/orders`、`/orders/{id}`、`POST /orders/{id}/cancel`、`/positions`、`/account`、`POST /emergency-flatten`、`GET/POST /api/signals` | 纸面；`risk_chain` 的 `not_evaluated` 独立一档；紧急平仓需 bearer，缺则 503 |
| F17 合规 | `/compliance` | `/api/compliance/*` 9 条 | 全部只读 + 触发式 |
| F18 系统管理 | `/system-admin` | `/api/auth/*`、`/api/plugins/*` | 403 原样展示，不隐藏入口 |

---

## 5. 跨页跳转矩阵（深链必须可分享）

| 从 | 到 | 载体 |
|---|---|---|
| 控制台 晨间简报 | `/review?run=<id>`、`/review?tab=calibration` | router-link |
| 控制台 回测历史 | `/backtest?id=<id>` | 查看报告 |
| 审阅台 候选 | `/explore?run=<id>` | 深链（本轮新增） |
| 审阅台 实验日志 | `/review?run=<id>&tab=review` | 台账行回跳 |
| 任意数字 | 证据侧滑 → `/evidence?content_hash=<hash>` | `EvidenceProbe` |
| 回测引擎 | `/backtest/compare?ids=` | 多选对比 |
| 策略库 | `/backtest?strategy=&stock=&start=&end=` | 预填回测 |
| 数据管理 | `/data-sync?job=<id>`（本轮新增） | 作业详情 |

---

## 6. flow 级硬约束

1. **写操作不自动重发**（含 5xx 与网络抖动）；只有幂等读可重试。
2. **动作后回读**，禁止乐观更新（干预、叫停、取消、重试、采纳）。
3. **409 是语义不是故障**：steer 撞已结束 run、adoption 重复提交 → 展示语义，不重试、不吞。
4. **叫停 / 紧急平仓 / 否决** 类不可逆动作必须二次确认。
5. **轮询退避**：探索 run 轮询按 `running` 收敛；已结束即停轮询；不引入第二条 SSE（见 `03-patterns.md` P2）。
6. **深链可分享**：任何「回到同一上下文」的状态必须落在 URL。
