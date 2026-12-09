# 页面 · 策略库（三视图）与因子证据

> 路由 `/strategy-lab`（别名 `/copilot`、`/strategy-builder`）· `/factors` · 文件 `pages/StrategyHub.vue` + `StrategyLab.vue` + `StrategyBuilder.vue` + `Copilot.vue` · `pages/FactorCitation.vue` · 依赖族 4.5 / 4.6 / 4.7 / 4.13

---

## 1 目标与用户故事

- **看清库里有什么**（只读）：策略清单与详情可读，写入路径如实说明未接线。
- **写表达式**：编辑器可用、可校验；**保存入库今天做不到**，页面必须直说。
- **让 AI 生成提案**：异步 job、失败原因原样、产出是提案不是成品。
- **因子证据（已退役）**：保留退役说明 + 只读历史，不复活写面。

## 2 路由与深链

| 路由 | 深链 | 说明 |
|---|---|---|
| `/strategy-lab` | `?tab=lab\|builder\|copilot` | 壳 `StrategyHub.vue` 按 tab 渲染三个内嵌视图（已有） |
| `/copilot`、`/strategy-builder` | 同上 | 路由别名，URL 不变（深链与 e2e 不断） |
| `/factors` | 无 | 退役说明 + 只读历史 |

## 3 区块布局

```
┌──────────────────────────────────────────────────────────────┐
│ 壳：标题 + 三 tab（策略库 lab / 编辑器 builder / Copilot）        │
├───────────────────────────────┬──────────────────────────────┤
│ lab：策略清单（只读）           │ 详情：定义 / 参数 / 版本信息     │
│     行内「去回测」预填跳转       │ 基线冻结状态面板（有基线时）     │
├───────────────────────────────┴──────────────────────────────┤
│ builder：表达式编辑器 + 校验 + 「保存入库：能力未接线」           │
├──────────────────────────────────────────────────────────────┤
│ copilot：方向输入 → 作业条 → 产出（提案）→ 失败原因原样         │
└──────────────────────────────────────────────────────────────┘
```

`/factors`：退役说明区（`components/factor/FactorCitation.vue` 原样保留）+ 只读历史区（因子摘要列表 → 分位收益 / IC 表）。

## 4 组件与状态

| 区块 | 复用 | 关键语义 |
|---|---|---|
| 策略清单 / 详情 | 页面内 | **只读**；core 策略路由只有 `GET /api/strategies`、`GET /api/strategies/{id}` |
| 保存 / promote | `copilot/PromoteGate.vue`（改造） | **能力未接线**空态：`POST /api/strategies` 与 `POST /api/strategies/{id}/versions/{hash}/promote` 在 core 无路由（strategy 服务对浏览器不可达）⇒ 不画可点按钮、不假装失败/成功；文案写清「后端能力存在，浏览器未接线」 |
| 编辑器 | 页面内 | 校验走 `POST /api/expression/validate`（P2，可选接入）：**解析失败也回 200 + `valid=false` + `error`**，不是 4xx；目录走 `GET /api/expression/catalog`（P2）：字段可用性可能为 `unknown`（未探测）⇒ 画「未探测」，**不得画成 available** |
| Copilot | 作业条（P1） | `POST /api/copilot/generate` → `GET /api/copilot/generate/{job_id}` 轮询 → 产出；`GET /api/copilot/stats` 展示生成统计；失败原因原样 |
| 基线冻结 | `strategy/ChampionBaselinePanel.vue` | `GET /api/champion/freeze` 的 **503 三码 = 不可判定**，不当「未冻结」；challenger 对照腿缺读面 → 不造占位 |
| 因子历史 | 页面内 | 只读三读面；不暴露 `POST /api/factor-analytics/compute`；`/api/factors/{name}` 仍 410 |

## 5 交互

- 「去回测」→ `/backtest?strategy=&stock=&start=&end=`（已有预填口径）。
- Copilot 提交后进作业条；产出区用 AI 通道视觉（P7：AI 填充 `--q-ai`、文字 `--q-ai-text`、卡片内发光 `--q-ai-aura`），并标注「AI 提案，未经裁决」。
- 编辑器「保存」触发未接线空态（不是 404 报错页）；「校验」可用时展示后端校验原文。
- 因子页切换因子失败时清空旧数据（不留上一因子的读数）。

## 6 依赖端点

| 端点 | 用途 | 读不到 / 失败时 |
|---|---|---|
| `GET /api/strategies` · `/{id}` | 只读清单与详情 | 空态 / 错误态 |
| `POST /api/strategies` · `POST /api/strategies/{id}/versions/{hash}/promote` | 写入 / 晋级 | **路由不存在** → 统一「能力未接线」空态 |
| `POST /api/copilot/generate` · `GET /generate/{job_id}` · `GET /stats` | 生成提案 | 失败原因原样；不自动重发 |
| `POST /api/expression/validate` · `GET /api/expression/catalog` | 校验 / 目录（P2） | 未接则不画入口 |
| `GET /api/champion/freeze` | 基线冻结 | 503 三码 ⇒ 「不可判定」+ 码 |
| `GET /api/factor-analytics/factors` · `/{factor}/returns` · `/{factor}/ic` | 只读历史 | 空态「未登记」；失败 + 重试 |
| `GET /api/factors/{name}` | — | 410 退役说明（不调用，仅说明） |

## 7 验收判据（可机械执行）

1. 用例：保存 / promote 区域**没有可点击的提交按钮**，且出现「能力未接线」文案；破坏验证（渲染成失败 toast）⇒ 红。
2. 用例：Copilot job 轮询到终态后停止轮询；失败时展示后端原文。
3. 用例：`/api/champion/freeze` 503 时显示「不可判定」+ 原因码，不显示「未冻结」。
4. 用例：因子页不出现 compute 入口；切换因子失败清空旧数据。
5. 用例：`/factors` 退役说明仍在，且不出现 `VERIFIED` 徽标或 Polars / Parquet / Barra 等未实现能力词（grep 判据）。
6. 用例：`?tab=` 与两个别名路由都能落到正确视图。

## 8 非目标

- 不做策略资产 CRUD / 版本 / 构建 / promote / lifecycle（strategy 服务不可达，挂起项）；不做 challenger 对照（读面缺失）；不复活因子写面；不做策略健康。
