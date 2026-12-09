import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { subscribe } from '@/api/subscription'
import type { SubscribeErrorInfo } from '@/api/subscription'

/**
 * 订阅层的机械腿（UI-REDESIGN-API-LAYER）。
 *
 * 三条判据对应设计里的三句硬话：终态即停（不许空转打接口）、失败不清空
 * （旧数据 + 错误标记，而不是退回空白）、失败退避（抖动时不要把自己变成
 * 新的 429 来源）。每条都拿 fake timers 推进真实的时间轴，不做 sleep。
 */

describe('subscribe · 轮询', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.clearAllTimers()
    vi.useRealTimers()
  })

  it('订阅后立刻拉一次，之后按间隔继续拉', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ n: 1 })
    const handle = subscribe('ut-poll-basic', { poll: { fetch: fetchMock, intervalMs: 1000 } })

    await vi.advanceTimersByTimeAsync(0)
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(1000)
    expect(fetchMock).toHaveBeenCalledTimes(2)

    handle.stop()
  })

  it('stop() 之后不再打接口，但 lastValue 仍可读', async () => {
    const fetchMock = vi.fn().mockResolvedValue('A')
    const handle = subscribe('ut-poll-stop', { poll: { fetch: fetchMock, intervalMs: 1000 } })

    await vi.advanceTimersByTimeAsync(0)
    expect(handle.lastValue).toBe('A')

    handle.stop()
    expect(handle.active).toBe(false)

    await vi.advanceTimersByTimeAsync(5000)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(handle.lastValue).toBe('A')
  })

  it('isTerminal 为真即停止轮询（终态收敛），不再空转', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ running: false })
    const seen: Array<{ running: boolean }> = []
    const handle = subscribe<{ running: boolean }>('ut-poll-terminal', {
      poll: {
        fetch: fetchMock,
        intervalMs: 1000,
        isTerminal: (value) => !value.running,
      },
      onValue: (value) => seen.push(value),
    })

    await vi.advanceTimersByTimeAsync(0)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(handle.active).toBe(false)

    await vi.advanceTimersByTimeAsync(10_000)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(seen).toEqual([{ running: false }])
  })

  it('未到终态时继续轮询', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ running: true })
      .mockResolvedValueOnce({ running: false })
    const handle = subscribe<{ running: boolean }>('ut-poll-running', {
      poll: { fetch: fetchMock, intervalMs: 500, isTerminal: (value) => !value.running },
    })

    await vi.advanceTimersByTimeAsync(0)
    expect(handle.active).toBe(true)

    await vi.advanceTimersByTimeAsync(500)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(handle.active).toBe(false)
  })

  it('失败保留上一次成功读到的数据，并按 2 的幂退避重试', async () => {
    let calls = 0
    const fetchMock = vi.fn(async () => {
      calls += 1
      if (calls === 1) return 'A'
      throw new Error('boom')
    })
    const errors: SubscribeErrorInfo[] = []
    const handle = subscribe('ut-poll-backoff', {
      poll: { fetch: fetchMock, intervalMs: 100, maxFails: 4 },
      onError: (_error, info) => errors.push(info),
    })

    // 第一次成功
    await vi.advanceTimersByTimeAsync(0)
    expect(handle.lastValue).toBe('A')

    // 第二次失败：间隔从 100 退到 200
    await vi.advanceTimersByTimeAsync(100)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(errors).toHaveLength(1)
    expect(errors[0]).toEqual({ fails: 1, stopped: false, retryInMs: 200 })
    expect(handle.lastValue).toBe('A')

    // 退避期内不重试
    await vi.advanceTimersByTimeAsync(199)
    expect(fetchMock).toHaveBeenCalledTimes(2)

    // 到点重试，仍失败：退避到 400
    await vi.advanceTimersByTimeAsync(1)
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(errors[1]).toEqual({ fails: 2, stopped: false, retryInMs: 400 })
    expect(handle.lastValue).toBe('A')

    handle.stop()
  })

  it('连续失败达到上限即停止，lastValue 仍保留', async () => {
    let calls = 0
    const fetchMock = vi.fn(async () => {
      calls += 1
      if (calls === 1) return 'A'
      throw new Error('boom')
    })
    const errors: SubscribeErrorInfo[] = []
    const handle = subscribe('ut-poll-maxfails', {
      poll: { fetch: fetchMock, intervalMs: 10, maxFails: 2 },
      onError: (_error, info) => errors.push(info),
    })

    await vi.advanceTimersByTimeAsync(0) // 成功
    await vi.advanceTimersByTimeAsync(10) // 失败 1
    expect(handle.active).toBe(true)

    await vi.advanceTimersByTimeAsync(20) // 失败 2 ⇒ 放弃
    expect(errors.map((e) => e.fails)).toEqual([1, 2])
    expect(errors[1].stopped).toBe(true)
    expect(handle.active).toBe(false)
    expect(handle.lastValue).toBe('A')

    await vi.advanceTimersByTimeAsync(1000)
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('退避封顶 maxIntervalMs，不会无限拉长', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error('boom'))
    const errors: SubscribeErrorInfo[] = []
    const handle = subscribe('ut-poll-cap', {
      poll: { fetch: fetchMock, intervalMs: 100, maxIntervalMs: 300, maxFails: 10 },
      onError: (_error, info) => errors.push(info),
    })

    await vi.advanceTimersByTimeAsync(0) // 失败 1
    expect(errors[0].retryInMs).toBe(200)

    await vi.advanceTimersByTimeAsync(200) // 失败 2：400 封顶到 300
    expect(errors[1].retryInMs).toBe(300)

    await vi.advanceTimersByTimeAsync(300) // 失败 3：仍 300
    expect(errors[2].retryInMs).toBe(300)

    handle.stop()
  })
})

describe('subscribe · 去重与多订阅者', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.clearAllTimers()
    vi.useRealTimers()
  })

  it('同一个 key 只跑一条循环，双方都收到读数', async () => {
    const fetchMock = vi.fn().mockResolvedValue(7)
    const first: number[] = []
    const second: number[] = []
    const a = subscribe<number>('ut-dedupe', {
      poll: { fetch: fetchMock, intervalMs: 1000 },
      onValue: (value) => first.push(value),
    })
    const b = subscribe<number>('ut-dedupe', {
      // 第二个订阅者的 fetch 不会被调用：循环归先到者
      poll: { fetch: vi.fn().mockResolvedValue(-1), intervalMs: 1000 },
      onValue: (value) => second.push(value),
    })

    await vi.advanceTimersByTimeAsync(0)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(first).toEqual([7])
    expect(second).toEqual([7])
    expect(b.lastValue).toBe(7)

    a.stop()
    b.stop()
  })

  it('一个订阅者 stop 不影响另一个', async () => {
    const fetchMock = vi.fn().mockResolvedValue(1)
    const a = subscribe('ut-multi', { poll: { fetch: fetchMock, intervalMs: 1000 } })
    const b = subscribe('ut-multi', { poll: { fetch: fetchMock, intervalMs: 1000 } })

    await vi.advanceTimersByTimeAsync(0)
    expect(fetchMock).toHaveBeenCalledTimes(1)

    a.stop()
    expect(b.active).toBe(true)

    await vi.advanceTimersByTimeAsync(1000)
    expect(fetchMock).toHaveBeenCalledTimes(2)

    b.stop()
    await vi.advanceTimersByTimeAsync(5000)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('既不传 poll 也不传 stream 属于调用方写错，直接抛', () => {
    expect(() => subscribe('ut-empty', {})).toThrow()
  })
})

describe('subscribe · 推送源', () => {
  it('emit 送来的值走 onValue，并记到最后一次读数', () => {
    let emit: (value: number) => void = () => undefined
    const values: number[] = []
    const handle = subscribe<number>('ut-stream-value', {
      stream: {
        open: (onValue: (value: number) => void) => {
          emit = onValue
          return { stop: () => undefined }
        },
      },
      onValue: (value) => values.push(value),
    })

    emit(42)
    expect(values).toEqual([42])
    expect(handle.lastValue).toBe(42)
    expect(handle.active).toBe(true)

    handle.stop()
  })

  it('推送失败只报错不放弃（连接自带重连）', () => {
    let fail: (error: unknown) => void = () => undefined
    const errors: SubscribeErrorInfo[] = []
    const handle = subscribe('ut-stream-fail', {
      stream: {
        open: (_onValue, onError) => {
          fail = onError
          return { stop: () => undefined }
        },
      },
      onError: (_error, info) => errors.push(info),
    })

    fail(new Error('socket closed'))
    expect(errors).toEqual([{ fails: 1, stopped: false, retryInMs: 0 }])
    expect(handle.active).toBe(true)

    handle.stop()
  })

  it('stop() 会关掉底层流，且重复 stop 不出错', () => {
    const stop = vi.fn()
    const handle = subscribe('ut-stream-stop', {
      stream: { open: () => ({ stop }) },
    })

    handle.stop()
    handle.stop()
    expect(stop).toHaveBeenCalledTimes(1)
    expect(handle.active).toBe(false)
  })
})
