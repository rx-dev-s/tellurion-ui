/**
 * 「能力未接线」文案矩阵（UI-REDESIGN-GAP-SURFACES）。
 *
 * 每一行都必须能被**当前仓里的证据**支持（端点清单 / 实测状态码 / 守卫登记集），
 * 写不出证据的能力不进这张表 —— 猜一个缺口画上去，和把缺口画成可用一样是撒谎。
 *
 * 文案纪律（`NotWired.vue` 的用例逐条扫）：
 *  - 只写**事实**（哪个端点、回什么、为什么浏览器拿不到）；
 *  - 只写**前置**（要开通什么才能用）；
 *  - 不给时间承诺（「即将」「马上」「敬请期待」一律不许出现）；
 *  - 替代路径必须是**真实存在**的路由，不做假按钮。
 *
 * 与 `docs/design/redesign/03-patterns.md` §P10.1 的矩阵同源：改这里必须同批改那里。
 */

export interface NotWiredCopy {
  /** 一句话说清是什么能力 */
  title: string
  /** 事实句：现在发生什么，为什么不等于「坏了」 */
  fact: string
  /** 前置条件：要开通什么 */
  prerequisite: string
  /** 当前能走的替代路径（真实路由，不是承诺） */
  alternative?: { label: string; to: string }
}

export const NOT_WIRED = {
  /** 批量作业的 CSV 导出：core 明确回 501 */
  batchCsvExport: {
    title: '批量结果暂不支持 CSV 导出',
    fact: '批量接口只提供 JSON 结果；CSV 导出端点当前直接回 501（未实现）。',
    prerequisite: '需要 core 侧实现 CSV 序列化并在 openapi 里登记该端点。',
    alternative: { label: '用 JSON 结果查看同一批数据', to: '/walkforward' },
  },
  /** 探索运行的实时推送：SSE 登记集只允许 sync job 一条腿 */
  exploreStream: {
    title: '探索进度暂不提供实时推送',
    fact: '探索运行靠定时回读「看进展」；推送端点存在，但前端只允许一条推送腿（数据同步作业），这里没有接线。',
    prerequisite: '需要把探索推送登记进 SSE 白名单，并在真栈三态鉴权下验过。',
    alternative: { label: '回到探索页查看当前进展', to: '/explore' },
  },
  /** 上市窗口等基础参照数据：写侧已随数据面拆仓退役 */
  listingWindow: {
    title: '上市窗口暂不提供',
    fact: '交易日历可以读到；上市窗口（每个标的何时上市 / 退市）目前没有任何服务提供。',
    prerequisite: '需要数据面重新提供该读面并登记进 openapi。',
    alternative: { label: '查看数据同步作业状态', to: '/data-sync' },
  },
  /** 采纳裁决的终点：策略资产入库（strategy 服务）对浏览器不可达 */
  strategyAssetImport: {
    title: '策略资产入库未接线',
    fact: '采纳只写入采纳台账；策略定义 / 版本 / promote 由 strategy 服务提供，该服务对浏览器不可达，core 也没有对应反代。',
    prerequisite: '需要 core 为策略资产写面补反代（或裁决该能力不出现在 UI）。',
  },
  /** 编辑器保存：core 只登记了策略读面 */
  strategySave: {
    title: '保存策略未接线',
    fact: '策略入库（POST /api/strategies）由 strategy 服务提供；core 当前只登记了 GET /api/strategies 与 GET /api/strategies/{id}，浏览器拿不到写路由。',
    prerequisite: '需要 core 为策略写面补反代（或裁决该能力不出现在 UI）。',
  },
  /** 放行（promote）：写面在 strategy 服务，且必须用本人身份 */
  strategyPromote: {
    title: '放行（promote）未接线',
    fact: '版本放行由 strategy 服务提供，core 当前没有 promote 路由；浏览器点不到一个不存在的端点。',
    prerequisite: '需要 core 为 promote 补反代；放行必须用登录者本人身份 + X-Actor，不能由系统或他人代签。',
  },
} as const satisfies Record<string, NotWiredCopy>

export type NotWiredKey = keyof typeof NOT_WIRED
