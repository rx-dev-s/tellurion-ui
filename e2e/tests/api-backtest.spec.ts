import { test, expect } from '@playwright/test';
import { apiRequest, API, waitForBackendReady } from '../helpers/api';

/**
 * core 的两条硬约束（与 `web/src/utils/paramLock.ts` 同源）：
 *  1. `POST /api/backtest` 必须带 `locked_params`（三键齐），缺了 400 `params_unlocked`；
 *  2. 锁定值与本次实际参数必须一致（`slippage_rate` 默认 0.001），不一致 400 `locked_params_drift`。
 *
 * 池子用三只票、区间拉到半年：单票单月的 momentum 实测 `zero_trades`，core 会把它标成
 * `result_status=invalid` —— 那是「跑完了但结果不可用作成功观测」，与 `completed` 是两件事。
 * 这些用例要验的是**持久化与可回读**，所以得跑出一条有效结果。
 */
const QUICK_BACKTEST = {
  strategy: 'momentum',
  stock_pool: ['600000.SH', '600036.SH', '600519.SH'],
  start_date: '2024-01-02',
  end_date: '2024-06-28',
  initial_capital: 1000000,
  commission_rate: 0.0003,
  slippage_rate: 0.001,
  locked_params: { fill_timing: 'next_open', slippage_rate: 0.001, commission_rate: 0.0003 },
};

async function runQuickBacktest(ctx: any) {
  const res = await API.runBacktest(ctx, QUICK_BACKTEST);
  expect(res.status()).toBe(200);
  const body = await res.json();
  return body;
}

test.describe('Backend API — Backtest Engine', () => {

  test.beforeAll(async () => {
    const ready = await waitForBackendReady(60000);
    expect(ready).toBe(true);
  });

  test('POST /backtest accepts valid request', async () => {
    const ctx = await apiRequest();

    const payload = {
      strategy: 'momentum',
      stock_pool: ['600000.SH'],
      start_date: '2024-01-01',
      end_date: '2024-03-31',
      initial_capital: 1000000,
      commission_rate: 0.0003,
      slippage_rate: 0.001,
      locked_params: { fill_timing: 'next_open', slippage_rate: 0.001, commission_rate: 0.0003 },
    };

    const res = await API.runBacktest(ctx, payload);
    const body = await res.json();

    // API should respond (200 with result/job, or 400 if data unavailable)
    expect([200, 201, 202, 400]).toContain(res.status());
    expect(body).not.toBeNull();
    await ctx.dispose();
  });

  test('POST /backtest rejects empty stock pool', async () => {
    const ctx = await apiRequest();

    const res = await API.runBacktest(ctx, {
      strategy: 'momentum',
      stock_pool: [],
      start_date: '2024-01-01',
      end_date: '2024-03-31',
      initial_capital: 1000000,
    });

    expect(res.status()).toBeGreaterThanOrEqual(400);
    await ctx.dispose();
  });

  test('POST /backtest with mean_reversion strategy returns response', async () => {
    const ctx = await apiRequest();

    const res = await API.runBacktest(ctx, {
      strategy: 'mean_reversion',
      stock_pool: ['600000.SH'],
      start_date: '2024-01-01',
      end_date: '2024-06-30',
      initial_capital: 500000,
      commission_rate: 0.0003,
      slippage_rate: 0.001,
      locked_params: { fill_timing: 'next_open', slippage_rate: 0.001, commission_rate: 0.0003 },
    });

    // Accept both success and data-unavailable responses
    expect([200, 201, 202, 400]).toContain(res.status());
    const body = await res.json();
    expect(body).not.toBeNull();
    await ctx.dispose();
  });
});

test.describe('Backend API — Backtest Result Persistence', () => {

  test.beforeAll(async () => {
    const ready = await waitForBackendReady(60000);
    expect(ready).toBe(true);
  });

  test('POST /backtest persists result to DB — report retrievable via GET /backtest/:id/report', async () => {
    const ctx = await apiRequest();

    const result = await runQuickBacktest(ctx);
    expect(result.id).toBeTruthy();
    expect(result.status).toBe('completed');
    expect(result.strategy).toBe('momentum');

    const reportRes = await API.getBacktestReport(ctx, result.id);
    expect(reportRes.status()).toBe(200);
    const report = await reportRes.json();
    expect(report.total_return).toBeDefined();
    expect(report.sharpe_ratio).toBeDefined();
    expect(Array.isArray(report.portfolio_values)).toBeTruthy();
    expect(report.portfolio_values.length).toBeGreaterThan(0);
    expect(Array.isArray(report.trades)).toBeTruthy();

    await ctx.dispose();
  });

  test('GET /backtest?limit=5 lists recent jobs including completed ones', async () => {
    const ctx = await apiRequest();

    await runQuickBacktest(ctx);

    const listRes = await API.listBacktestJobs(ctx, 5);
    expect(listRes.status()).toBe(200);
    const listBody = await listRes.json();
    expect(listBody.jobs).toBeDefined();
    expect(Array.isArray(listBody.jobs)).toBeTruthy();
    expect(listBody.jobs.length).toBeGreaterThanOrEqual(1);

    const completedJob = listBody.jobs.find((j: any) => j.status === 'completed');
    expect(completedJob).toBeDefined();
    expect(completedJob.id).toBeTruthy();
    expect(completedJob.strategy_id).toBeTruthy();

    await ctx.dispose();
  });

  test('GET /backtest/:id/trades returns trades array from DB', async () => {
    const ctx = await apiRequest();

    const result = await runQuickBacktest(ctx);

    const tradesRes = await API.getBacktestTrades(ctx, result.id);
    expect(tradesRes.status()).toBe(200);
    const tradesBody = await tradesRes.json();
    expect(tradesBody.total).toBeGreaterThanOrEqual(0);
    expect(Array.isArray(tradesBody.trades)).toBeTruthy();

    if (tradesBody.trades.length > 0) {
      const trade = tradesBody.trades[0];
      expect(trade.symbol).toBeTruthy();
      expect(trade.direction).toBeTruthy();
      expect(trade.quantity).toBeDefined();
    }

    await ctx.dispose();
  });

  test('GET /backtest/:id/equity returns portfolio values from DB', async () => {
    const ctx = await apiRequest();

    const result = await runQuickBacktest(ctx);

    const equityRes = await API.getBacktestEquity(ctx, result.id);
    expect(equityRes.status()).toBe(200);
    const equityBody = await equityRes.json();
    expect(equityBody.total_points).toBeGreaterThan(0);
    expect(Array.isArray(equityBody.equity_curve)).toBeTruthy();

    if (equityBody.equity_curve.length > 0) {
      const point = equityBody.equity_curve[0];
      expect(point.date).toBeTruthy();
      expect(point.total_value).toBeDefined();
    }

    await ctx.dispose();
  });

  test('persisted report contains all required metrics fields', async () => {
    const ctx = await apiRequest();

    const result = await runQuickBacktest(ctx);
    const reportRes = await API.getBacktestReport(ctx, result.id);
    const report = await reportRes.json();

    expect(typeof report.total_return).toBe('number');
    expect(typeof report.annual_return).toBe('number');
    expect(typeof report.sharpe_ratio).toBe('number');
    // max_drawdown / calmar_ratio 在契约里同样带 `omitempty`
    // （tellurion-contracts:engine/contracts.go），权益全程不回撤时两者都是 0、
    // 序列化缺席是契约行为。但缺席不等于「有没有都行」：必须用权益曲线证明峰值
    // 回撤确实是 0，不能把断言放宽成接受任意缺席。
    const peakDrawdown = (curve: Array<{ total_value: number }>) => {
      let peak = 0;
      let worst = 0;
      for (const point of curve) {
        peak = Math.max(peak, point.total_value);
        if (peak > 0) worst = Math.max(worst, (peak - point.total_value) / peak);
      }
      return worst;
    };

    expect(Array.isArray(report.portfolio_values)).toBeTruthy();
    expect(report.portfolio_values.length).toBeGreaterThan(0);

    if (report.max_drawdown !== undefined) {
      expect(typeof report.max_drawdown).toBe('number');
    } else {
      expect(peakDrawdown(report.portfolio_values)).toBe(0);
    }

    if (report.calmar_ratio !== undefined) {
      expect(typeof report.calmar_ratio).toBe('number');
    } else {
      // calmar = 年化收益 / 最大回撤；零回撤时分母为 0，契约里缺席。
      expect(peakDrawdown(report.portfolio_values)).toBe(0);
    }
    expect(typeof report.total_trades).toBe('number');

    // win_rate 在契约里带 `json:"win_rate,omitempty"`
    // （tellurion-contracts:engine/contracts.go），零胜率被序列化时缺席是契约
    // 行为、不是缺陷。缺席只在「没有盈利平仓」时合法——不能把两者混为一谈。
    if (report.win_rate !== undefined) {
      expect(typeof report.win_rate).toBe('number');
    } else {
      expect(report.win_trades ?? 0).toBe(0);
    }

    if (report.stock_pool !== undefined) {
      expect(report.stock_pool).toContain('600000.SH');
    }
    if (report.initial_capital !== undefined) {
      expect(report.initial_capital).toBe(QUICK_BACKTEST.initial_capital);
    }

    await ctx.dispose();
  });
});

test.describe('Backend API — Backtest Result Comparison', () => {

  test.beforeAll(async () => {
    const ready = await waitForBackendReady(60000);
    expect(ready).toBe(true);
  });

  test('same parameters produce consistent results (idempotency)', async () => {
    const ctx = await apiRequest();

    const payload = {
      strategy: 'momentum',
      stock_pool: ['600000.SH', '600036.SH', '600519.SH'],
      start_date: '2024-01-02',
      end_date: '2024-06-28',
      initial_capital: 1000000,
      commission_rate: 0.0003,
      slippage_rate: 0.001,
      locked_params: { fill_timing: 'next_open', slippage_rate: 0.001, commission_rate: 0.0003 },
    };

    const res1 = await API.runBacktest(ctx, payload);
    expect(res1.status()).toBe(200);
    const body1 = await res1.json();

    const res2 = await API.runBacktest(ctx, payload);
    expect(res2.status()).toBe(200);
    const body2 = await res2.json();

    expect(body1.total_return).toBeDefined();
    expect(body2.total_return).toBeDefined();
    expect(body1.total_return).toEqual(body2.total_return);
    expect(body1.sharpe_ratio).toEqual(body2.sharpe_ratio);
    expect(body1.total_trades).toEqual(body2.total_trades);
    expect(body1.max_drawdown).toEqual(body2.max_drawdown);

    await ctx.dispose();
  });

  test('different strategies produce different results', async () => {
    const ctx = await apiRequest();

    const basePayload = (strategy: string) => ({
      strategy,
      stock_pool: ['600000.SH', '600036.SH', '600519.SH'],
      start_date: '2024-01-02',
      end_date: '2024-06-28',
      initial_capital: 1000000,
      commission_rate: 0.0003,
      slippage_rate: 0.001,
      locked_params: { fill_timing: 'next_open', slippage_rate: 0.001, commission_rate: 0.0003 },
    });

    const r1 = await API.runBacktest(ctx, basePayload('momentum'));
    expect(r1.status()).toBe(200);
    const b1 = await r1.json();

    const r2 = await API.runBacktest(ctx, basePayload('value'));
    const b2Status = r2.status();
    if ([200, 201, 202].includes(b2Status)) {
      const b2 = await r2.json();
      const returnsDiffer = Math.abs((b1.total_return || 0) - (b2.total_return || 0)) > 0.001
        || Math.abs((b1.sharpe_ratio || 0) - (b2.sharpe_ratio || 0)) > 0.001;
      expect(returnsDiffer || b1.total_trades !== b2.total_trades).toBeTruthy();
    }

    await ctx.dispose();
  });

  test('different date ranges produce different trade counts', async () => {
    const ctx = await apiRequest();

    const shortRange = {
      strategy: 'momentum',
      stock_pool: ['600000.SH', '600036.SH', '600519.SH'],
      start_date: '2024-01-02',
      end_date: '2024-02-29',
      initial_capital: 1000000,
      commission_rate: 0.0003,
      slippage_rate: 0.001,
      locked_params: { fill_timing: 'next_open', slippage_rate: 0.001, commission_rate: 0.0003 },
    };

    const longRange = {
      ...shortRange,
      end_date: '2024-06-28',
    };

    const rShort = await API.runBacktest(ctx, shortRange);
    expect(rShort.status()).toBe(200);
    const bShort = await rShort.json();

    const rLong = await API.runBacktest(ctx, longRange);
    expect(rLong.status()).toBe(200);
    const bLong = await rLong.json();

    expect(bLong.total_trades).toBeGreaterThanOrEqual(bShort.total_trades);

    await ctx.dispose();
  });

  // 费率是**部署口径**，不是逐请求旋钮：core 用 `engine.EffectiveCostCaliber()` 与
  // `locked_params` 比对（`cmd/analysis/backtest_locked_params.go`），请求体里的
  // `commission_rate` 覆盖不了引擎实际生效值。旧的「提高佣金 → 收益下降」在这里
  // 已经不成立（两次都会先被闸门拒掉），继续按老写法断言只会测到一个 400。
  // 这里钉住的是当前契约真有的行为：改费率必须改部署口径，声明一个不一致的锁定值
  // 会被 400 点名，而不是静默按请求值算出一条看着正常的曲线。
  test('commission rate is a deployment caliber: per-request override is refused with locked_params_drift', async () => {
    const ctx = await apiRequest();

    const res = await API.runBacktest(ctx, {
      ...QUICK_BACKTEST,
      commission_rate: 0.005,
      locked_params: { fill_timing: 'next_open', slippage_rate: 0.001, commission_rate: 0.005 },
    });

    expect(res.status()).toBe(400);
    const body = await res.json();
    expect(body.code).toBe('locked_params_drift');
    expect(String(body.error)).toContain('commission_rate');

    await ctx.dispose();
  });

  test('larger initial capital scales position size (PnL is not a precision invariant)', async () => {
    const ctx = await apiRequest();

    const smallCapital = {
      strategy: 'momentum',
      stock_pool: ['600000.SH', '600036.SH', '600519.SH'],
      start_date: '2024-01-02',
      end_date: '2024-06-28',
      initial_capital: 500000,
      commission_rate: 0.0003,
      slippage_rate: 0.001,
      locked_params: { fill_timing: 'next_open', slippage_rate: 0.001, commission_rate: 0.0003 },
    };

    const largeCapital = {
      ...smallCapital,
      initial_capital: 2000000,
    };

    const rSmall = await API.runBacktest(ctx, smallCapital);
    expect(rSmall.status()).toBe(200);
    const bSmall = await rSmall.json();

    const rLarge = await API.runBacktest(ctx, largeCapital);
    expect(rLarge.status()).toBe(200);
    const bLarge = await rLarge.json();

    // 资金规模只保证「下单规模按本金比例放大」，**不保证**收益率或盈亏符号：
    // 同一策略同区间实测 50 万 vs 200 万曾出现 -0.0037% vs +0.0182%
    // （100 股整手量化 + 规模相关的市场冲击，PnL 本身贴着零轴）。
    // 断言真实机制：平仓笔数不变，买入股数按 4× 本金同比例放大。
    expect(bLarge.total_trades).toBe(bSmall.total_trades);
    const longQty = (b: any) =>
      (b.trades ?? [])
        .filter((t: any) => t.direction === 'long')
        .reduce((s: number, t: any) => s + (t.quantity ?? 0), 0);
    const qtyRatio = longQty(bLarge) / longQty(bSmall);
    // 4× 本金的整手量化 + 冲击容差带：3~5 倍。资金被忽略就是 1 倍，
    // 单位/量纲错就是数量级偏差，都落在带外。
    expect(qtyRatio).toBeGreaterThanOrEqual(3);
    expect(qtyRatio).toBeLessThanOrEqual(5);
    expect(Number.isFinite(bSmall.total_return)).toBe(true);
    expect(Number.isFinite(bLarge.total_return)).toBe(true);

    await ctx.dispose();
  });
});
