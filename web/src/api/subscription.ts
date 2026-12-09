/**
 * 订阅层（UI-REDESIGN-API-LAYER）：轮询与推送共用同一个入口。
 *
 * 为什么要有这一层：原来「持续看一个东西」的实现散在各处 —— `Explore.vue` 自己
 * `setInterval` + 失败计数、`sync/JobQueuePanel.vue` 自己 `setInterval` +
 * 「有活作业才打接口」、`stores/sync.ts` 自己 `new EventSource`。三处各自演化，
 * 于是同一个「失败了怎么办」有三个答案。这里把它收成一个函数，页面只声明
 * **拉什么、什么时候算结束、失败了怎么退**，不再自己管定时器。
 *
 * 三条语义硬约束（改之前先想清楚为什么）：
 *
 *  1. **终态即停**：`isTerminal(value)` 为真就停止轮询 —— 已结束的 run 再拉一万次
 *     也不会变，而限流桶是进程级共享的（core OPS-01），空转会把真实请求挤成 429。
 *  2. **失败不清空**：一次失败只报错，`lastValue` 保留最后一次成功读到的数据。
 *     界面此时显示的是「旧数据 + 错误标记」，而不是退回空白 —— 空白会被读成
 *     「本来就没有」。
 *  3. **失败退避**：连续失败按 2 的幂拉开间隔，达到 `maxFails` 才放弃；放弃同样
 *     保留 `lastValue`，由调用方决定怎么说「屏幕上这份可能已经过期」。
 *
 * 推送（SSE）仍然只有一条腿，且 `new EventSource(` 必须留在
 * `stores/sync.ts`（`a08-boundaries.test.ts` 的 fail-closed 登记集）。所以这里
 * 只接收调用方给的 `open` 回调，自己**不构造**任何 EventSource。
 */

/** 失败回调携带的进度信息：已经连续失败几次、是否已放弃、下次多久重试。 */
export interface SubscribeErrorInfo {
  /** 连续失败次数（成功一次即归零） */
  fails: number
  /** true = 已达到失败上限，本次订阅已停止 */
  stopped: boolean
  /** 下次重试的间隔毫秒；`stopped` 为 true 时无意义（记 0） */
  retryInMs: number
}

export interface SubscribeCallbacks<T> {
  onValue?: (value: T) => void
  onError?: (error: unknown, info: SubscribeErrorInfo) => void
}

/** 轮询源：自己拉、自己判断什么时候不用再拉。 */
export interface PollSource<T> {
  fetch: () => Promise<T>
  /** 终态判据。返回 true 即停止轮询（保留 lastValue） */
  isTerminal?: (value: T) => boolean
  /** 正常节奏（毫秒） */
  intervalMs: number
  /** 退避上限，默认 `intervalMs * 8` */
  maxIntervalMs?: number
  /** 连续失败到几次放弃，默认 6（与 Explore 页既有口径一致） */
  maxFails?: number
}

/** 推送源：`open` 由调用方实现，EventSource 的构造点因此留在原地。 */
export interface StreamSource<T> {
  open: (emit: (value: T) => void, fail: (error: unknown) => void) => { stop: () => void }
}

export interface SubscribeOptions<T> extends SubscribeCallbacks<T> {
  poll?: PollSource<T>
  stream?: StreamSource<T>
}

export interface SubscriptionHandle<T> {
  /** 主动停止（组件卸载 / 切换 run / 登出） */
  stop(): void
  /** 是否仍在订阅（终态、失败上限、主动 stop 之后为 false） */
  readonly active: boolean
  /** 最后一次成功读到的数据；失败与停止都不清空它 */
  readonly lastValue: T | undefined
}

const DEFAULT_MAX_FAILS = 6

interface Listener {
  onValue: (value: unknown) => void
  onError: (error: unknown, info: SubscribeErrorInfo) => void
}

interface Entry {
  key: string
  stopped: boolean
  timer: ReturnType<typeof setTimeout> | null
  fails: number
  lastValue: unknown
  listeners: Set<Listener>
  closeSource: (() => void) | null
}

/**
 * 同一个 key 只跑一条订阅循环：仪表盘一进页面会有多个面板同时要同一份读数，
 * 各起一条定时器就会把同一批接口打成「各打两遍」（`stores/sync.ts` 的
 * single-flight 注释记的是同一件事）。后到者挂到已有循环上，立刻收到
 * `lastValue`（若有），不再重复请求。
 */
const entries = new Map<string, Entry>()

function notifyValue(entry: Entry, value: unknown) {
  // 快照：订阅者在回调里 stop() 是合法用法，边遍历边改集合会漏发
  for (const listener of [...entry.listeners]) {
    try {
      listener.onValue(value)
    } catch {
      // 订阅者自己的异常不许打断循环（否则一个面板的 bug 会让所有面板停止刷新）
    }
  }
}

function notifyError(entry: Entry, error: unknown, info: SubscribeErrorInfo) {
  for (const listener of [...entry.listeners]) {
    try {
      listener.onError(error, info)
    } catch {
      // 同上
    }
  }
}

function stopEntry(entry: Entry) {
  if (entry.stopped) return
  entry.stopped = true
  if (entry.timer !== null) {
    clearTimeout(entry.timer)
    entry.timer = null
  }
  if (entry.closeSource) {
    try {
      entry.closeSource()
    } catch {
      // 关闭失败不影响「已停止」这个事实
    }
    entry.closeSource = null
  }
  entry.listeners.clear()
  if (entries.get(entry.key) === entry) entries.delete(entry.key)
}

function startPolling<T>(entry: Entry, source: PollSource<T>) {
  const interval = Math.max(1, source.intervalMs)
  const maxInterval = Math.max(interval, source.maxIntervalMs ?? interval * 8)
  const maxFails = Math.max(1, source.maxFails ?? DEFAULT_MAX_FAILS)

  const tick = async () => {
    entry.timer = null
    if (entry.stopped) return

    let value: T
    try {
      value = await source.fetch()
    } catch (error) {
      if (entry.stopped) return
      entry.fails += 1
      // 2 的幂退避，封顶 maxInterval：抖动时不要把重试也变成一种 429 来源
      const retryInMs = Math.min(interval * 2 ** entry.fails, maxInterval)
      const stopped = entry.fails >= maxFails
      notifyError(entry, error, { fails: entry.fails, stopped, retryInMs })
      if (stopped) {
        stopEntry(entry)
        return
      }
      entry.timer = setTimeout(tick, retryInMs)
      return
    }

    if (entry.stopped) return
    entry.fails = 0
    entry.lastValue = value
    notifyValue(entry, value)

    if (source.isTerminal?.(value)) {
      stopEntry(entry)
      return
    }
    entry.timer = setTimeout(tick, interval)
  }

  void tick()
}

function startStreaming<T>(entry: Entry, source: StreamSource<T>) {
  try {
    const handle = source.open(
      (value: T) => {
        if (entry.stopped) return
        entry.fails = 0
        entry.lastValue = value
        notifyValue(entry, value)
      },
      (error: unknown) => {
        if (entry.stopped) return
        entry.fails += 1
        // 推送自带重连（EventSource 会自己重试），所以这里只报失败、不放弃
        notifyError(entry, error, { fails: entry.fails, stopped: false, retryInMs: 0 })
      },
    )
    entry.closeSource = () => handle.stop()
  } catch (error) {
    entry.fails += 1
    notifyError(entry, error, { fails: entry.fails, stopped: true, retryInMs: 0 })
    stopEntry(entry)
  }
}

function createEntry<T>(key: string, options: SubscribeOptions<T>): Entry {
  const entry: Entry = {
    key,
    stopped: false,
    timer: null,
    fails: 0,
    lastValue: undefined,
    listeners: new Set(),
    closeSource: null,
  }
  entries.set(key, entry)
  if (options.stream) startStreaming(entry, options.stream)
  else if (options.poll) startPolling(entry, options.poll)
  return entry
}

/**
 * 订阅一份会变化的数据。`key` 是去重键（同一个资源要用同一个 key）。
 *
 * 返回的 handle 是**幂等**的：重复 `stop()` 不会出错；停止之后 `lastValue` 仍可读。
 */
export function subscribe<T>(key: string, options: SubscribeOptions<T>): SubscriptionHandle<T> {
  if (!options.poll && !options.stream) {
    throw new Error(`subscribe(${key}) 至少需要 poll 或 stream 之一`)
  }

  const entry = entries.get(key) ?? createEntry(key, options)
  const listener: Listener = {
    onValue: (value) => options.onValue?.(value as T),
    onError: (error, info) => options.onError?.(error, info),
  }
  entry.listeners.add(listener)

  // 迟到的订阅者立刻拿到最后一次成功读到的数据（失败后不清空的那一份）
  if (entry.lastValue !== undefined) {
    try {
      listener.onValue(entry.lastValue)
    } catch {
      // 同 notifyValue：订阅者自己的异常不外溢
    }
  }

  return {
    stop: () => {
      entry.listeners.delete(listener)
      // 最后一个订阅者走了才真正停循环：别人还在看的时候不该替他们停掉
      if (entry.listeners.size === 0) stopEntry(entry)
    },
    get active() {
      return !entry.stopped && entry.listeners.has(listener)
    },
    get lastValue() {
      return entry.lastValue as T | undefined
    },
  }
}
