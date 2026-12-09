// DetailMetrics.test.ts —— UI-REDESIGN-BACKTEST 断言 4：
// 详细指标里的缺键 / null 写「未读取」，不落 `-`、更不补 0。

import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import DetailMetrics from './DetailMetrics.vue'

describe('DetailMetrics — 读数缺失', () => {
  it('null 写「未读取」，0 仍是读数', () => {
    const w = mount(DetailMetrics, {
      props: { metrics: { missing_metric: null as unknown as number, zero_metric: 0 } },
    })

    const rows = w.findAll('.metric-box-sm')
    const missing = rows.find((r) => r.text().includes('missing_metric'))
    const zero = rows.find((r) => r.text().includes('zero_metric'))

    expect(missing?.text()).toContain('未读取')
    expect(zero?.text()).toContain('0.00%')
  })
})
