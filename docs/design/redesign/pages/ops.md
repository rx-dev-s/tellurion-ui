# 页面 · 纸交易 / 告警 / 合规 / 系统管理 / 登录

> 路由 `/paper-trading` · `/alerts` · `/compliance` · `/system-admin` · `/login` · `/:pathMatch(.*)*` · 依赖族 4.1 / 4.10 / 4.11 / 4.13

---

## 1 目标与用户故事

- **纸交易**：下单、看闸门链、看持仓与账户；**不许暗示实盘**。
- **告警**：历史、统计、强制检查三件事，缺一不可。
- **合规**：适当性 / 异常交易 / 日报 / 减持四组只读与触发。
- **系统管理**：鉴权形态、用户、审计、插件；403 原样展示。
- **登录**：按鉴权三态引导，不假设永远需要登录。

## 2 路由与深链

| 路由 | 深链 | 说明 |
|---|---|---|
| `/login` | `?redirect=<fullPath>` | 登录后回原页（已有）；布局外（无侧栏/顶栏） |
| `/paper-trading` `/alerts` `/compliance` `/system-admin` | 无 | 状态不落 URL |

## 3 区块布局

**纸交易**

```
┌───────────────────────────────┬──────────────────────────────┐
│ 下单面板（标的/方向/数量）      │ 闸门链面板（总体结论 + 逐门明细）│
├───────────────────────────────┼──────────────────────────────┤
│ 订单列表（行内取消）            │ 持仓 · 账户                    │
├───────────────────────────────┴──────────────────────────────┤
│ 信号流（只读观测） · 紧急平仓（危险区，二次确认）                │
└──────────────────────────────────────────────────────────────┘
```

**告警**：历史表 + 统计读数 + 「强制检查」动作。
**合规**：四个分区（适当性 / 异常交易 / 日报 / 减持），每区独立请求与独立错误态。
**系统管理**：鉴权状态卡 + 用户管理 + 审计 + 插件管理。
**404**：说明 + 回控制台。

## 4 组件与状态

| 区块 | 复用 | 关键语义 |
|---|---|---|
| 下单 | `paper/ManualOrderPanel.vue` | 下单前提示「这条路径当前没有风控在判」；201 与 422 **都带** `risk_chain` |
| 闸门链 | `paper/RiskChainPanel.vue` | 总体结论**独立成条**排在明细之前；`not_evaluated` 独立一档（琥珀虚线，非绿非红非中性灰）；`risk_chain` 缺席与 `verdict` 缺失一律「读不到」，**不从 `gates` 反推** |
| 紧急平仓 | `paper/EmergencyFlatten.vue` | 红色系 + 二次确认 + 独立确认输入；需 bearer，缺则 503；文案不得暗示实盘 |
| 信号流 | 页面内 | 只读观测；写面（`POST /api/signals`）本轮不开放入口 |
| 告警 | 页面内 | 历史 / 统计 / 强制检查；策略健康**未建**，不画 |
| 合规 | 页面内 | 9 条端点分区展示 |
| 系统管理 | 页面内 | 403 **原样展示、不隐藏入口**；插件写面需 admin |
| 登录 | `pages/Login.vue` | 按 `GET /api/auth/status` 三态：需要登录 / open-access（提示写面状态）/ 首次引导（bootstrap） |

## 5 交互

- 下单 / 取消 / 强制检查 / 插件写操作：全部「动作后回读」，失败不自动重发。
- 401：清 token → `/login?redirect=<fullPath>`，不无限重试。
- `503 auth_unavailable`（无鉴权三态下的写面）：显示「写面未开放」，不是「无权限」也不是「失败」。

## 6 依赖端点

| 端点 | 用途 | 读不到 / 失败时 |
|---|---|---|
| `GET/POST /api/execution/orders` · `GET /orders/{id}` · `POST /orders/{id}/cancel` | 订单 | 4xx/5xx 原样；`risk_chain` 缺席 → 「读不到」 |
| `GET /api/execution/positions` · `/account` | 持仓 / 账户 | 各自独立错误态 |
| `POST /api/execution/emergency-flatten` | 紧急平仓 | 缺 bearer → 503 原文 |
| `GET /api/signals` | 信号流 | 空态 / 错误态 |
| `GET /api/alerts/history` · `/stats` · `POST /api/alerts/force-check` | 告警 | 动作后回读 |
| `/api/compliance/check` · `/requirements` · `/boards` · `/abnormal/run` · `/report/daily` · `/divestment/check` · `/divestment/{holder-types,methods,rules}` | 合规四区 | 每区独立错误态 |
| `GET /api/auth/status` · `POST /api/auth/{login,refresh,bootstrap}` · `GET /api/auth/me` | 鉴权 | 三态渲染 |
| `GET/POST /api/auth/admin/users` · `GET /api/auth/admin/audit` | 用户 / 审计 | 403 原样 |
| `GET /api/plugins` · `/active` · `/{name}` · `/watch-dir` · `POST /load` · `/{name}/unload` · `/{name}/reload` · `/reload` · `/load-all` · `/watch-dir` | 插件 | 写面需 admin；403 原样 |

> `/api/risk/*`（5 条计算型）本轮**不接**（无对应产品面）；risk 服务规则 CRUD 对浏览器不可达。

## 7 验收判据（可机械执行）

1. 用例：`not_evaluated` 独立一档渲染；`risk_chain` 缺席时无结论条且不从 `gates` 反推；破坏验证（把 `not_evaluated` 画成 pass）⇒ 红。
2. 用例：紧急平仓未完成二次确认时**不发请求**；确认后只发一次。
3. 用例：403 时入口仍可见且展示后端原文。
4. 用例：401 清 token 并带 `redirect` 跳登录；不重试。
5. 用例：`503 auth_unavailable` 显示「写面未开放」。
6. 用例：告警「强制检查」后回读历史。
7. grep 判据：全页无「实盘」「真实资金」「券商」类暗示实盘的文案。

## 8 非目标

- 不接券商网关账本（broker 服务不可达）；不做风控规则 CRUD / 熔断指令 / 黑名单（risk 服务不可达）；不做策略健康；不开放信号写面。
