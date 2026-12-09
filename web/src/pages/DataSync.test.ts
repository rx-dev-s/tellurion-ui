// DataSync.test.ts —— UI-REDESIGN-DATA 断言 7（?job= 深链）。
//
// 深链的拆法：页面 owns router（query.job ⇄ 面板的 initialJobId / open / close），
// 队列面板保持 router-free —— 这样组件测试与复用都不必装路由。

import { describe, expect, it, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'

const holder = vi.hoisted(() => ({
  query: {} as Record<string, string>,
  replace: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('vue-router', () => ({
  useRoute: () => ({ query: holder.query }),
  useRouter: () => ({ replace: holder.replace }),
}))

import DataSync from './DataSync.vue'
import JobQueuePanel from '@/components/sync/JobQueuePanel.vue'

// 只桩业务面板：NH1 之类的展示组件走真实现，避免 shallowMount 把它当 DOM 桩
// 而触发无关的 prop 告警。
const mountOptions = {
  global: {
    stubs: {
      JobQueuePanel: true,
      SchedulePanel: true,
      SyncReadoutPanel: true,
      DataQualityPanel: true,
      DataSourcePanel: true,
      DataImportForm: true,
    },
  },
}

describe('DataSync — ?job= 深链', () => {
  beforeEach(() => {
    holder.query = {}
    vi.clearAllMocks()
  })

  it('URL 里的 job 作为 initialJobId 交给队列面板', () => {
    holder.query = { job: 'j-42' }
    const w = mount(DataSync, mountOptions)
    expect(w.findComponent(JobQueuePanel).props('initialJobId')).toBe('j-42')
  })

  it('打开详情把 job 写进 query，关闭时清掉（分享出去的链接不指已关掉的详情）', () => {
    const w = mount(DataSync, mountOptions)
    const panel = w.findComponent(JobQueuePanel)

    panel.vm.$emit('open', 'j-7')
    expect(holder.replace).toHaveBeenCalledWith({ query: { job: 'j-7' } })

    holder.query.job = 'j-7'
    holder.query.status = 'failed'
    panel.vm.$emit('close')
    expect(holder.replace).toHaveBeenLastCalledWith({ query: { status: 'failed' } })
  })
})
