// Alerts.test.ts —— UI-REDESIGN-OPS 断言 6：
// 「强制评估」不是一个 toast 就完事，动作之后必须回读历史与统计，
// 屏幕上呈现的是后端评估后的新事实。

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { NMessageProvider } from 'naive-ui'
import Alerts from './Alerts.vue'
import * as alertsApi from '@/api/alerts'

vi.mock('@/api/alerts', () => ({
  getAlertHistory: vi.fn(),
  getAlertStats: vi.fn(),
  forceCheckAlerts: vi.fn(),
}))

function mountPage() {
  const Host = defineComponent({
    render: () => h(NMessageProvider, null, { default: () => h(Alerts) }),
  })
  return mount(Host, { attachTo: document.body })
}

const alert = {
  id: 'a1',
  timestamp: '2026-12-10T01:00:00Z',
  severity: 'critical' as const,
  rule: 'drawdown',
  symbol: '600000.SH',
  sector: '银行',
  value: 0.2,
  threshold: 0.15,
  message: '回撤超过阈值',
}

const stats = {
  enabled: true,
  channel_count: 1,
  recorder_len: 1,
  history_len: 1,
  history_limit: 100,
  recorder_evicted: 0,
  by_severity: { critical: 1, warning: 0, info: 0 },
  by_rule: { drawdown: 1 },
}

describe('Alerts — 强制评估后回读', () => {
  beforeEach(() => {
    vi.mocked(alertsApi.getAlertHistory).mockReset().mockResolvedValue({ alerts: [alert], count: 1, limit: 100 })
    vi.mocked(alertsApi.getAlertStats).mockReset().mockResolvedValue(stats)
    vi.mocked(alertsApi.forceCheckAlerts).mockReset().mockResolvedValue({ dispatched: 1 })
  })

  it('点击后先评估、再重新拉历史与统计（不靠本地猜测结果）', async () => {
    const w = mountPage()
    await flushPromises()

    expect(alertsApi.getAlertHistory).toHaveBeenCalledTimes(1)
    expect(alertsApi.getAlertStats).toHaveBeenCalledTimes(1)

    const button = w.findAll('button').find((b) => b.text().includes('强制评估'))
    expect(button).toBeTruthy()
    await button!.trigger('click')
    await flushPromises()

    expect(alertsApi.forceCheckAlerts).toHaveBeenCalledTimes(1)
    expect(alertsApi.getAlertHistory).toHaveBeenCalledTimes(2)
    expect(alertsApi.getAlertStats).toHaveBeenCalledTimes(2)
    // 历史行仍按后端返回渲染
    expect(w.text()).toContain('回撤超过阈值')
    w.unmount()
  })
})
