---
status: active
last-verified: 2026-12-15
verified-by: X-QA-AGENTIC-OPS P3（ui 腿）：新增 §2「链路追踪（trace）」与不变量 5——出站 API 请求统一经 `utils/tracing.ts` 注入 W3C `traceparent` 与 `X-Request-ID`，可选 OTLP/HTTP 上报；判据 `utils/tracing.test.ts` / `api/client.tracing.test.ts`。此前：代码-文档对齐审计（2026-11-11）：复核探索页仍走 REST 轮询（`api/explore.ts` / `pages/Explore.vue`），`EventSource` 构造点仍只在 `stores/sync.ts`；把会漂移的行号改为符号引用；AUD-61 已收口，不变量 3 改为「新红必须带单号」。此前：功能边界固化（三份契约：db / api / dataflow，2026-10-20）
---

# Dataflow — tellurion-ui

> 目的：把「数据从哪来、在谁手里变形、到哪去」写死。**任何跨仓数据交换都必须能在本图上找到一条边**；找不到 = 这段代码在偷偷建第二条路。

## 1. 主链路

```
浏览器（Vue 3 / Vite）
   │  ① 静态资源：nginx 托管 dist
   │  ② API 调用：/api/*  → nginx 反代 → analysis-service（:8085）
   │  ③ 探索页的进展：今天走 **REST 轮询**，不是 SSE（2026-10-26 实测订正，见 §2「探索页」）
   │     —— 本仓唯一被消费的推送腿是 `/api/sync/jobs/{id}/progress`（`stores/sync.ts`）
   │  ④ 提交回测→job_id→轮询：与 ② 同一条反代边（POST /api/backtest、
   │     GET /api/backtest/{id}，analysis-service 直接服务，不下探）
   ↓
后端
  analysis-service ──► data-service（:8081）/ ai-service（:8086）/ core 引擎
```

## 2. 关键时序

### 打开一个回测结果
1. 页面挂载 → `auth.ts` 取当前用户（401 → 跳登录）
2. `backtest.ts` `GET /api/backtest/{id}/report` 取结果摘要（进度轮询 `GET /api/backtest/{id}`）
3. 图表用返回的 DTO 渲染；缺字段走 `/api/analysis/*` 补算
4. 写操作（提交回测）→ 拿 `job_id` → 轮询或订阅

### 探索页（**今天是 REST 轮询**，不是 SSE）

1. `POST /api/explore/runs` → `runID`（`web/src/api/explore.ts` 的 `startExplore`）
2. `window.setInterval` 每轮调 `GET /api/explore/runs/{id}`（`explore.ts` 的 `getExploreStatus`，循环在 `pages/Explore.vue`）
3. 连续失败到 `MAX_POLL_FAILS` ⇒ 停止刷新并把屏上内容标为「可能已过期」（`Explore.vue` 的轮询循环）；停作用 `POST /api/explore/runs/{id}/stop`（`explore.ts` 的 `stopExplore`）

> ⚠️ **后端那条 SSE 确实存在，但前端零消费**：`tellurion-agent:cmd/ai/handlers_explore.go` 注册
> `GET /runs/:runID/stream`（`g.GET(..., h.Stream)`），`h.Stream` 出 `text/event-stream`，注释写
> 「前端 EventSource 和 poll 能复用同一套类型」。本仓**唯一**构造 `EventSource` 的文件是
> `stores/sync.ts`（打 `/api/sync/jobs/{id}/progress`），由守卫 `web/src/a08-boundaries.test.ts`
> 用「构造点集合 == 登记集」钉死；`api-schema.md` §「关键的跨仓语义」同批写的也是
> 「explore 侧无 SSE 消费」。**以前本节写「探索页走 EventSource」，与本仓自己的 api-schema 和守卫互相矛盾。**
> 要接那条流是另一个动作：得先改 `a08-boundaries.test.ts` 的登记集，不能在探索页悄悄开第二条腿。

### 链路追踪（trace，X-QA-AGENTIC-OPS P3 的 ui 腿）

UI 是 `UI → analysis → data` 这条 trace 的起点，做两件事，全在 `web/src/utils/tracing.ts`：

1. **传播**：`api/client.ts` 的三个 fetch 出口（`request` / `download` / `refreshSession`）统一走
   `tracedFetch`，注入 W3C `traceparent`（`00-<trace_id>-<span_id>-<01|00>`）与 `X-Request-ID`。
   analysis-service 的 `tellurion-kit/otel` 中间件把入站 traceparent 当父上下文、把
   `X-Request-ID` 记成 `http.request_id`，因此**浏览器 → core → data 是同一条 trace**，
   错误 span 能按同一个 `request_id` 与日志对齐。采样只影响 flags 与是否上报，
   **未采样也必须注入合法 traceparent**（否则链路在这一跳断）。
2. **上报**（可选）：`VITE_OTEL_EXPORTER_OTLP_ENDPOINT` 非空时，每个请求结束后发一条
   OTLP/HTTP JSON span（kind=CLIENT，属性 `http.request.method` / `url.path` /
   `http.response.status_code` / `http.request_id`），路径按 base URL 补 `/v1/traces`
   （与 kit 同口径）。`VITE_OTEL_TRACES_SAMPLER_ARG` 控制采样，缺省 0.15。
   两个变量都是**构建期**注入（Vite `import.meta.env`）。

边界：浏览器直发 collector 需要部署面对该 origin 放开 CORS（k8s-gitops 的 Tempo / collector 侧），
**不在本仓**；未配置或上报失败时一律只传播不导出，且**不得影响业务请求**（上报是 fire-and-forget）。

## 3. 失败模式（每一处 fail-closed 都要能指名）

| 失败点 | 症状 | 兜底 |
|---|---|---|
| 轮询把 429 当失败 | 误报"后端挂了" | 区分 429 与 5xx（AUD-61） |
| SSE 断线（**只指 `/api/sync/jobs/{id}/progress` 这一条腿**，`stores/sync.ts`） | 同步进度停住 | 重连 + 拉一次快照；探索页与此无关（它没有 SSE） |
| 探索页轮询连续失败 | 进展停在最后一次成功拿到的状态 | `MAX_POLL_FAILS` 后停止刷新并在屏上标「可能已过期」，不静默回退（`Explore.vue` 轮询循环） |
| 契约漂移 | 页面字段空 | e2e + openapi 生成类型（若引入） |
| 直连 DB 的诱惑 | 鉴权/兼容失控 | 红线：只走 /api |

## 4. 不变量（可被测试钉住的）

1. `web/` 内不出现数据库驱动或连接串。
2. 不出现第二份 `openapi.yaml`。
3. e2e 的新已知红必须以 `test.fixme("<单号>: …")` 显式登记（必须带单号，数量可查）；存量 0（AUD-61 已收口）。
4. 生产路径只经 `/api`。
5. 每个出站 API 请求都带合法 `traceparent` 与 `X-Request-ID`；OTLP 上报失败不得影响业务请求
   （`web/src/utils/tracing.test.ts` / `web/src/api/client.tracing.test.ts` 钉住）。

## 5. 与契约文档的关系

- 表结构 → `docs/db-schema.md`
- 接口形状 → `docs/api-schema.md`
- 本文件只讲**流向与顺序**，不重复字段定义。
