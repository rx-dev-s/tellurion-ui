// api/copilot.test.ts —— UI-REDESIGN-STRATEGY 断言 2：
// Copilot 是异步作业，轮询必须**在终态停下**（不能一秒一次地打已完成的 job），
// 超时也必须点名 job_id 与最后状态，而不是静默返回半成品。

import { beforeEach, describe, expect, it, vi } from 'vitest'

const holder = vi.hoisted(() => ({ get: vi.fn() }))

vi.mock('@/api/client', () => ({
  default: { get: (...args: unknown[]) => holder.get(...args) },
}))

import { pollCopilotJob } from './copilot'

describe('pollCopilotJob — 终态即停', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('pending → generated：拿到终态后不再发请求', async () => {
    holder.get
      .mockResolvedValueOnce({ job_id: 'j1', status: 'pending' })
      .mockResolvedValueOnce({ job_id: 'j1', status: 'generated' })

    const job = await pollCopilotJob('j1', { intervalMs: 1, timeoutMs: 2000 })

    expect(job.status).toBe('generated')
    // 第二次已是终态；若继续轮询，这里会是 3 次或更多
    expect(holder.get).toHaveBeenCalledTimes(2)
  })

  it('失败终态同样即停（sandbox_rejected 不再重试）', async () => {
    holder.get.mockResolvedValue({ job_id: 'j2', status: 'sandbox_rejected' })

    const job = await pollCopilotJob('j2', { intervalMs: 1, timeoutMs: 2000 })

    expect(job.status).toBe('sandbox_rejected')
    expect(holder.get).toHaveBeenCalledTimes(1)
  })

  it('超时点名 job_id 与最后已知状态', async () => {
    holder.get.mockResolvedValue({ job_id: 'j3', status: 'pending' })

    await expect(pollCopilotJob('j3', { intervalMs: 1, timeoutMs: 20 })).rejects.toThrow(
      /j3.*pending/,
    )
  })
})
