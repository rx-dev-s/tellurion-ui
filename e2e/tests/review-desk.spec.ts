import { readFileSync } from 'node:fs'
import { test, expect } from '@playwright/test'
import { apiRequest, postJsonWithBackoff, waitForBackendReady } from '../helpers/api'
import { isolateTestEnvironment } from '../helpers/isolation'

/**
 * B-02 审阅台 + B-06 三干预的页面级取证。
 *
 * 环境限制：core `:8085` 仍在共享限流下（AUD-61 第④类），真跑一次探索会 429。
 * 因此这里**只断言渲染与失败态**：页面必须把「近似」写在明面上；拿不到 run 时
 * 必须显示错误，而不是画一批看起来像候选的假卡片。
 */
test.describe('B-02 审阅台', () => {
  test.beforeAll(async () => {
    expect(await waitForBackendReady(60000)).toBe(true)
  })

  test.beforeEach(async ({ page }) => {
    await isolateTestEnvironment(page)
  })

  test('/review 渲染审阅台，并显式标注排序为「近似」', async ({ page }) => {
    await page.goto('/review')
    await page.waitForSelector('[data-testid="review-desk"]', { timeout: 15000 })

    await expect(page.getByTestId('approx-banner')).toBeVisible()
    await expect(page.getByTestId('approx-banner')).toContainText('近似')
    await expect(page.getByTestId('review-run-input')).toBeVisible()
  })

  test('没有 run_id 时提示先填，不渲染候选列表', async ({ page }) => {
    await page.goto('/review')
    await page.waitForSelector('[data-testid="review-desk"]', { timeout: 15000 })

    await page.getByTestId('review-load').click()
    await expect(page.getByTestId('review-error')).toContainText('先填一个 run_id')
    await expect(page.getByTestId('ranked-list')).toHaveCount(0)
  })

  test('run 不存在/取数失败时显示错误，不用空列表冒充「没有候选」', async ({ page }) => {
    await page.goto('/review')
    await page.waitForSelector('[data-testid="review-desk"]', { timeout: 15000 })

    await page.getByTestId('review-run-input').locator('input').fill('no-such-run-0000')
    await page.getByTestId('review-load').click()

    // 404 与 429 都是可信的失败态；关键是 error 可见且没有伪造候选。
    await expect(page.getByTestId('review-error')).toBeVisible({ timeout: 15000 })
    await expect(page.getByTestId('ranked-list')).toHaveCount(0)
  })

  test('顶栏「待审阅」显示数字或「—」', async ({ page }) => {
    await page.goto('/review')
    await page.waitForSelector('[data-testid="review-desk"]', { timeout: 15000 })

    const badge = page.getByTestId('header-review-badge')
    await expect(badge).toHaveText(/待审阅 (\d+|—)/)
  })

  /**
   * A-12 校准驾驶舱（审阅台第二 tab）。
   *
   * 只断言「能到达 + 读数或显式失败态」：真库的采纳台账条数随套件执行变化，
   * 把具体百分比钉进 e2e 就是又一条把数据烙进断言的假护栏（同 visual-regression 的教训）。
   */
  test('A-12：?tab=calibration 深链直达校准驾驶舱，不新增路由', async ({ page }) => {
    await page.goto('/review?tab=calibration')
    await page.waitForSelector('[data-testid="review-desk"]', { timeout: 15000 })

    await expect(page).toHaveURL(/\/review\?tab=calibration$/)
    await expect(page.getByTestId('calibration-panel')).toBeVisible()
    // 候选排序面板不与校准同屏堆叠
    await expect(page.getByTestId('ranked-list')).toHaveCount(0)
  })

  test('A-12：校准 tab 的读数或失败态必须二选一可见，不拿空白冒充 0%', async ({ page }) => {
    await page.goto('/review?tab=calibration')
    await page.waitForSelector('[data-testid="calibration-panel"]', { timeout: 15000 })

    const readable = page.getByTestId('cal-sample-size')
    const failed = page.getByTestId('cal-error')
    await expect(readable.or(failed).first()).toBeVisible({ timeout: 15000 })
    // 明确不允许「评分 / 等级」这类包装词
    await expect(page.getByTestId('calibration-panel')).not.toContainText('评级')
  })

  test('A-12：点「校准」tab 后 URL 带 query，可直接分享', async ({ page }) => {
    await page.goto('/review')
    await page.waitForSelector('[data-testid="review-desk"]', { timeout: 15000 })

    await page.locator('.n-tabs-tab').filter({ hasText: '校准' }).click()
    await expect(page).toHaveURL(/tab=calibration/)
    await expect(page.getByTestId('calibration-panel')).toBeVisible()
  })

  /**
   * A-12 非空态（**fixture，非真后端**）：今天真库台账是空的，分箱 / holdout 分离 /
   * 待回填三件事只能用确定回包取证。形状逐字段对齐 `api/pipeline.ts` 的 `Calibration`，
   * 不造后端没有的字段。
   */
  test('A-12（fixture 非空态）：分箱 / holdout 分离 / 待回填不混算', async ({ page }) => {
    const entry = (over: Record<string, unknown>) => ({
      proposal_id: 'run-1:1',
      actor: 'local',
      intervention: 'fixture',
      adopted: true,
      claimed_confidence: 0.8,
      is_holdout: false,
      outcome_hit: true,
      result_ref: 'exp:1',
      created_at: '2026-05-06T09:00:00Z',
      resolved_at: '2026-05-06T10:00:00Z',
      ...over,
    })
    const fixture = {
      sample_size: 8,
      hit_rate: 0.625,
      claimed_rate: 0.75,
      calibration_error: 0.125,
      brier_score: 0.2513,
      pending: 2,
      holdout: { sample_size: 2, hit_rate: 0.5 },
      entries: [
        entry({ proposal_id: 'run-1:1', outcome_hit: true }),
        entry({ proposal_id: 'run-1:2', outcome_hit: false }),
        entry({ proposal_id: 'run-1:3', outcome_hit: null, resolved_at: null }),
        entry({ proposal_id: 'run-1:4', outcome_hit: false, is_holdout: true }),
      ],
    }
    await page.route('**/api/pipeline/calibration**', (route) =>
      route.fulfill({ contentType: 'application/json', body: JSON.stringify(fixture) }),
    )

    await page.goto('/review?tab=calibration')
    await page.waitForSelector('[data-testid="calibration-panel"]', { timeout: 15000 })

    await expect(page.getByTestId('cal-sample-size')).toHaveText('8')
    await expect(page.getByTestId('cal-hit-rate')).toHaveText('62.5%')
    await expect(page.getByTestId('cal-brier')).toHaveText('0.251')
    await expect(page.getByTestId('cal-pending')).toContainText('已回填 8 条（不含 holdout）计入命中率')
    await expect(page.getByTestId('cal-pending')).toContainText('待回填 2 条不计入')
    // 样本 < 30 ⇒ 必须显式标注，不能只画一张漂亮图
    await expect(page.getByTestId('cal-low-sample')).toContainText('样本不足')

    const rows = page.getByTestId('cal-bins').locator('tbody tr')
    await expect(rows).toHaveCount(2)
    await expect(rows.nth(0)).toContainText('50.0%')
    await expect(rows.nth(1)).toContainText('（holdout）')
    await expect(rows.nth(1)).toContainText('0.0%')
    await expect(page.getByTestId('cal-result-pending')).toHaveCount(1)
  })
})

/**
 * A-14 候选卡三要素。
 *
 * 环境限制（同 B-02 抬头）：core `:8085` 共享限流下真跑一次探索会 429，套件里没有可复用的
 * 真 run。因此 verdict 形状用 **route fixture**（逐字段对齐 `api/explore.ts` 的 `Verdict`）
 * 取证，并在测试名里写明；「真 run 的六维形状」留待 G1/限流解除后补真数据那条。
 */
test.describe('A-14 候选卡三要素', () => {
  const verdict = (over: Record<string, unknown> = {}) => ({
    dimensions: {
      statistical: 0.8,
      economic: 0.6,
      robustness: 0.55,
      bias: 0.7,
      redundancy: 0.65,
      causal: 0.9,
    },
    probability: 0.55,
    geometric_mean: 0.69,
    blocking: 0,
    challenges: [],
    ...over,
  })

  test.beforeEach(async ({ page }) => {
    await isolateTestEnvironment(page)
    await page.route('**/api/explore/runs/run-e2e-a14', (route) =>
      route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          run_id: 'run-e2e-a14',
          running: false,
          best_seq: 1,
          attempts: [
            {
              seq: 1,
              hypothesis: '动量 20 日',
              params: { lookback: 20 },
              experiment_id: 101,
              sharpe: 1.5,
              ok: true,
              verdict: verdict({ unassessed: ['redundancy'] }),
            },
            {
              seq: 2,
              hypothesis: '动量 40 日',
              params: { lookback: 40 },
              experiment_id: 102,
              sharpe: 0,
              ok: false,
              error: 'empty_universe',
            },
          ],
        }),
      }),
    )
    await page.addInitScript(() => localStorage.setItem('ql.lastRunId', 'run-e2e-a14'))
  })

  test('A-14（fixture 真形状）：六维微条 + 未评估显式标注 + 失败尝试无裁决', async ({ page }) => {
    await page.goto('/review')
    await page.waitForSelector('[data-testid="ranked-item-1"]', { timeout: 15000 })

    const okCard = page.getByTestId('ranked-item-1')
    await expect(okCard.getByTestId('verdict-bars')).toBeVisible()
    await expect(okCard.locator('[data-testid^="verdict-row-"]')).toHaveCount(6)
    // unassessed 维写「未评估」，不是 0 分长条
    await expect(okCard.getByTestId('verdict-unassessed-redundancy')).toHaveText('未评估')
    await expect(okCard.getByTestId('verdict-veto')).toBeVisible()
    await expect(okCard.getByTestId('probability-tag')).toBeVisible()

    const failedCard = page.getByTestId('ranked-item-2')
    await expect(failedCard.getByTestId('verdict-bars')).toHaveCount(0)
    await expect(failedCard.getByTestId('probability-tag')).toHaveCount(0)
    await expect(failedCard.getByTestId('attempt-error')).toContainText('empty_universe')

    // UI-V2-P1A-ENV-FAILURE-COLUMN：环境失败单列，不混进策略结论。
    // fixture 是 2 次尝试里 1 次没跑出结果 ⇒ 环境失败 1 / 有效试验 1。
    await expect(okCard.getByTestId('verdict-env-failed')).toHaveText('1')
    await expect(okCard.getByTestId('verdict-effective')).toHaveText('1')
    await expect(okCard.getByTestId('verdict-incomplete')).toHaveText('验证不完整')
    // 未评估否决与环境失败是两件事，互不抵消
    await expect(okCard.getByTestId('verdict-veto')).toBeVisible()
    // 无 verdict 的失败尝试显式写「无验证记录」，不画 0 分母
    await expect(failedCard.getByTestId('verdict-no-record')).toContainText('无验证记录')
  })

  test('A-14：Sharpe 旁证据探针显示「无法回溯」，点击开侧滑如实说明缺坐标', async ({ page }) => {
    await page.goto('/review')
    await page.waitForSelector('[data-testid="ranked-item-1"]', { timeout: 15000 })

    const trigger = page.getByTestId('ranked-item-1').getByTestId('ev-probe-trigger')
    await expect(trigger).toHaveText('无法回溯')
    await trigger.click()
    await expect(page.getByTestId('ev-probe-untraceable')).toContainText('content_hash')
  })
})

/**
 * B-03 实验日志与采纳台账（审阅台第三 tab）。
 *
 * 真栈取证，不 mock 台账读面：先 `POST /api/pipeline/adoption` 造一条**真实**采纳裁决
 * （proposal_id 带本次运行时间戳，避免撞幂等键 409），再打开 `/review?tab=ledger`。
 *
 * 两处刻意的"不钉死绝对值"：
 * - 台账是真表、会随套件执行累积 ⇒ 行断言只认本次写入的 proposal_id，不数总行数；
 * - 聚合数（待回填 / 主样本已回填 / 命中率 / 月度采纳率）改为"与读面现算值一致"，
 *   验的是「按台账条目现算」这件事，而不是某个百分比恰好长这样。
 */
test.describe('B-03 实验日志与采纳台账', () => {
  // 默认 30s 扣除配额退避后不够用：这条链路会撞共享限流（AUD-61 第④类），
  // 命中 429 时的重试预算比一次页面操作长得多。放宽的是**等退避的时间**，断言不变。
  test.describe.configure({ timeout: 60000 })

  test.beforeAll(async () => {
    expect(await waitForBackendReady(60000)).toBe(true)
  })

  test.beforeEach(async ({ page }) => {
    await isolateTestEnvironment(page)
  })

  async function postAdoption(body: Record<string, unknown>): Promise<void> {
    const ctx = await apiRequest()
    try {
      // 只对 429 退避（helpers/api.ts 的边界）；写是幂等键唯一的新建，重试可接受。
      const res = await postJsonWithBackoff(ctx, '/api/pipeline/adoption', body, {
        tries: 5,
        baseDelayMs: 2000,
      })
      // 契约是「新建一条」⇒ 201；同 proposal_id 重复写才是 409（幂等键不可回写）
      const retryAfter = res.headers()['retry-after'] ?? 'none'
      expect(
        res.status(),
        `写采纳记录失败（retry-after=${retryAfter}）：${await res.text()}`,
      ).toBe(201)
    } finally {
      await ctx.dispose()
    }
  }

  interface CalibrationFixture {
    pending: number
    entries: {
      proposal_id: string
      intervention: string
      adopted: boolean
      claimed_confidence: number
      is_holdout: boolean
      outcome_hit: boolean | null
      result_ref: string
      created_at: string
      resolved_at: string | null
    }[]
  }

  async function readCalibration(): Promise<CalibrationFixture> {
    const ctx = await apiRequest()
    try {
      const res = await ctx.get('/api/pipeline/calibration')
      expect(res.ok()).toBe(true)
      return (await res.json()) as CalibrationFixture
    } finally {
      await ctx.dispose()
    }
  }

  const pct = (v: number) => `${(v * 100).toFixed(1)}%`

  test('真栈：写入的采纳裁决在台账里可回溯到 run → seq → 实验坐标', async ({ page }) => {
    const runId = `run-e2e-b03-${Date.now()}`
    const proposalId = `${runId}:3`
    await postAdoption({
      proposal_id: proposalId,
      actor: 'e2e',
      intervention: '平台宽 4 期、因果链完整',
      adopted: true,
      claimed_confidence: 0.62,
      result_ref: 'exp:990001',
    })

    await page.goto('/review?tab=ledger')
    await page.waitForSelector('[data-testid="ledger-panel"]', { timeout: 15000 })
    await expect(page).toHaveURL(/\/review\?tab=ledger$/)
    // 台账不与候选排序 / 校准同屏堆叠
    await expect(page.getByTestId('ranked-list')).toHaveCount(0)
    await expect(page.getByTestId('calibration-panel')).toHaveCount(0)

    const row = page.getByTestId(`ledger-row-${proposalId}`)
    await expect(row).toBeVisible({ timeout: 15000 })
    await expect(row).toContainText('采纳')
    await expect(row).toContainText('平台宽 4 期、因果链完整')
    await expect(row).toContainText('62.0%')
    await expect(row).toContainText('主样本')
    // 待回填形态自 f84ca58 起是「待复盘 / 待回填」标签 + 回填按钮，
    // 断言只钉语义标签，不钉单元格全部文本（按钮文案也是文本）。
    await expect(page.getByTestId(`ledger-outcome-${proposalId}`)).toContainText('待回填')
    await expect(page.getByTestId(`ledger-trace-${proposalId}`)).toHaveText('seq 3 · 实验 exp:990001')

    // 回溯：深链回到候选审阅，且不新增路由
    await expect(page.getByTestId(`ledger-run-link-${proposalId}`)).toHaveAttribute(
      'href',
      `/review?run=${runId}&tab=review`,
    )
    // 聚合口径写明是"按台账现算"，不冒充后端权威指标
    await expect(page.getByTestId('ledger-method')).toContainText('按台账条目现算')
  })

  test('真栈：tab 可点、状态写进 query，聚合数与读面现算一致', async ({ page }) => {
    const cal = await readCalibration()
    const resolved = cal.entries.filter((e) => !e.is_holdout && e.outcome_hit !== null)
    const pending = cal.entries.filter((e) => e.outcome_hit === null).length
    const hitRate =
      resolved.length === 0 ? '—' : pct(resolved.filter((e) => e.outcome_hit).length / resolved.length)
    const months = cal.entries.map((e) => e.created_at.slice(0, 7)).sort()
    const latestMonth = months[months.length - 1]
    const monthRows = cal.entries.filter((e) => e.created_at.slice(0, 7) === latestMonth)
    const monthlyRate = pct(monthRows.filter((e) => e.adopted).length / monthRows.length)

    await page.goto('/review')
    await page.waitForSelector('[data-testid="review-desk"]', { timeout: 15000 })
    await page.locator('.n-tabs-tab').filter({ hasText: '实验日志' }).click()
    await expect(page).toHaveURL(/tab=ledger/)
    await page.waitForSelector('[data-testid="ledger-panel"]', { timeout: 15000 })

    await expect(page.getByTestId('ledger-resolved')).toHaveText(String(resolved.length))
    await expect(page.getByTestId('ledger-pending')).toHaveText(String(pending))
    await expect(page.getByTestId('ledger-hit-rate')).toHaveText(hitRate)
    await expect(page.getByTestId('ledger-monthly-rate')).toHaveText(monthlyRate)
    await expect(page.locator('.stat-label').filter({ hasText: `${latestMonth} 采纳率` })).toHaveCount(1)
  })

  test('真栈：导出只给 HTML 一种格式，内容来自台账读面', async ({ page }) => {
    const proposalId = `run-e2e-b03-export-${Date.now()}:1`
    await postAdoption({
      proposal_id: proposalId,
      actor: 'e2e',
      intervention: '导出取证用',
      adopted: true,
      claimed_confidence: 0.55,
      result_ref: 'exp:990002',
    })

    await page.goto('/review?tab=ledger')
    await page.waitForSelector(`[data-testid="ledger-row-${proposalId}"]`, { timeout: 15000 })
    await expect(page.getByTestId('ledger-export')).toHaveText('导出 HTML')

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('ledger-export').click(),
    ])
    expect(download.suggestedFilename()).toBe('adoption-ledger.html')

    const file = await download.path()
    expect(file).toBeTruthy()
    const html = readFileSync(file as string, 'utf8')
    expect(html).toContain('采纳台账')
    expect(html).toContain(proposalId)
    // 断言 5：不出现 xlsx / pdf 这类第二格式
    expect(html).not.toMatch(/xlsx|pdf/i)
  })

  test('真栈：读面缺字段写「未登记」，不补造 run / 实验坐标', async ({ page }) => {
    // 无冒号 ⇒ 解析不出 seq；不写 intervention / result_ref ⇒ 这两处读面回空串
    const proposalId = `run-e2e-b03-bare-${Date.now()}`
    await postAdoption({
      proposal_id: proposalId,
      actor: 'e2e',
      adopted: false,
      claimed_confidence: 0.41,
    })

    await page.goto('/review?tab=ledger')
    await page.waitForSelector('[data-testid="ledger-panel"]', { timeout: 15000 })

    const row = page.getByTestId(`ledger-row-${proposalId}`)
    await expect(row).toBeVisible({ timeout: 15000 })
    await expect(row).toContainText('拒绝')
    await expect(row).toContainText('41.0%')
    await expect(row).toContainText('未登记')
    await expect(page.getByTestId(`ledger-trace-${proposalId}`)).toHaveText(
      'seq 未登记 · 实验 未登记',
    )
    // 解析不出 run 就不给回溯链接（不猜、不把整串当 run）
    await expect(page.getByTestId(`ledger-run-link-${proposalId}`)).toHaveCount(0)
    await expect(page.getByTestId(`ledger-raw-${proposalId}`)).toBeVisible()
  })
})
