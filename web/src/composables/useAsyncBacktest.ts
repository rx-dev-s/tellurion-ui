import { ref, type Ref } from 'vue'
import {
  createBacktestJob,
  getBacktestJob,
  getBacktestReport,
  type JobResponse,
} from '@/api/backtest'
import { serverBodyText } from '@/api/client'
import type { BacktestResult, LockedParams } from '@/types/api'

export type JobStatus = 'idle' | 'submitting' | 'pending' | 'running' | 'completed' | 'failed' | 'cancelled' | 'timeout'

interface AsyncBacktestState {
  status: JobStatus
  jobId: string | null
  progress: number
  error: string | null
  /**
   * 提交被拒时的 wire code（core 的 `{"error","code"}` 体）。
   *
   * V-40.P2 起提交阶段会出现三种可分支的拒绝码（`params_unlocked` /
   * `locked_params_invalid` / `locked_params_drift`）：只留一句 error 文案，
   * 页面就没法按 code 给出各自的读法（drift 还要点名键与两个值）。
   */
  errorCode: string | null
  result: BacktestResult | null
}

const POLL_INTERVAL_MS = 2000
const TIMEOUT_MS = 5 * 60 * 1000
const MAX_POLL_ATTEMPTS = 150

export function useAsyncBacktest() {
  const state = ref<AsyncBacktestState>({
    status: 'idle',
    jobId: null,
    progress: 0,
    error: null,
    errorCode: null,
    result: null,
  })

  let pollTimer: ReturnType<typeof setInterval> | null = null
  let aborted = false
  let pollAttempts = 0
  let startTime = 0

  async function pollJob(jobId: string) {
    if (aborted) return

    pollAttempts++

    if (startTime && Date.now() - startTime > TIMEOUT_MS) {
      console.warn('[AsyncBacktest] Polling timeout reached', { jobId, elapsed: Date.now() - startTime })
      stopPolling()
      state.value.status = 'timeout'
      state.value.error = '回测超时（5分钟），请检查后端服务状态'
      state.value.progress = 0
      return
    }

    if (pollAttempts > MAX_POLL_ATTEMPTS) {
      console.warn('[AsyncBacktest] Max poll attempts reached', { jobId, attempts: pollAttempts })
      stopPolling()
      state.value.status = 'timeout'
      state.value.error = '轮询次数超限，请刷新页面重试'
      return
    }

    try {
      const job = await getBacktestJob(jobId)

      if (!job || !job.id) {
        console.warn('[AsyncBacktest] Job not found or invalid response', { jobId, job })
        if (pollAttempts < 3) {
          return
        }
        stopPolling()
        state.value.status = 'failed'
        state.value.error = '任务未找到，可能已被删除'
        return
      }

      state.value.jobId = job.id
      state.value.status = job.status as JobStatus

      switch (job.status) {
        case 'completed':
          if (!state.value.result && job.result) {
            try {
              const report = await getBacktestReport(jobId)
              state.value.result = report
            } catch (e) {
              console.warn('[AsyncBacktest] Failed to get report, using job result', e)
              state.value.result = job.result
            }
          }
          // S7-P2-6: removed dead `else if (job.result && !state.value.result)`
          // branch — its condition was the logical inverse of the `if` above
          // (just operands swapped), so it could never execute. The catch
          // block already sets state.value.result = job.result on failure.
          // CR-44 (ODR-012): the old code jumped progress from 90 (the
          // cap in the 'running' branch) directly to 100 here. The
          // user-visible "90% → 100%" hop is jarring, especially for
          // jobs that take 30s. We now interpolate:
          //   90 → 95 the moment the status flips to 'completed'
          //   95 → 100 once the report (or job.result) is loaded
          // The 95 is the "we know the job is done, waiting for
          // report payload" state. The actual report fetch is fast
          // (cached on the backend for hot reports) so the 95→100
          // window is typically <500ms.
          if (state.value.result) {
            state.value.progress = 100
          } else {
            // job reported completed but no result payload yet —
            // bump from 90 to 95 to signal "finalising".
            state.value.progress = Math.max(state.value.progress, 95)
          }
          stopPolling()
          break

        case 'failed':
          stopPolling()
          state.value.status = 'failed'
          state.value.error = job.error || '回测执行失败，请查看后端日志'
          state.value.progress = 0
          console.error('[AsyncBacktest] Job failed', { jobId, error: job.error })
          break

        case 'running':
          if (startTime > 0) {
            const elapsed = Date.now() - startTime
            const estimatedProgress = Math.min(90, Math.floor((elapsed / 120000) * 85) + 5)
            state.value.progress = Math.max(state.value.progress, estimatedProgress)
          } else {
            state.value.progress = Math.min(state.value.progress + 2, 20)
          }

          if (startTime && Date.now() - startTime > 180000) {
            console.warn('[AsyncBacktest] Job running for >3min', {
              jobId,
              elapsed: Date.now() - startTime,
              progress: state.value.progress
            })
          }
          break

        case 'pending':
          if (state.value.progress < 10) {
            state.value.progress = 5 + Math.min(5, Math.floor(pollAttempts / 2))
          }

          if (startTime && Date.now() - startTime > 30000) {
            console.warn('[AsyncBacktest] Job still pending after 30s', {
              jobId,
              elapsed: Date.now() - startTime,
              attempts: pollAttempts
            })
          }
          break

        default:
          console.warn('[AsyncBacktest] Unknown job status', { status: job.status, jobId })
      }
    } catch (e: unknown) {
      const errorMessage = e instanceof Error ? e.message : String(e)
      const errorStatus = (e as { status?: number })?.status

      if (!aborted && errorStatus !== 404) {
        console.error('[AsyncBacktest] Poll error', {
          jobId,
          attempt: pollAttempts,
          error: errorMessage,
          status: errorStatus
        })

        if (pollAttempts % 10 === 0) {
          state.value.error = `网络请求失败 (${errorStatus || 'unknown'})，正在重试...`
        }
      }
    }
  }

  async function submit(req: {
    strategy_id: string
    universe: string
    start_date: string
    end_date: string
    initial_capital?: number
    commission_rate?: number
    slippage_rate?: number
    locked_params: LockedParams
  }) {
    reset()

    state.value.status = 'submitting'
    state.value.progress = 1

    try {
      const res: JobResponse = await createBacktestJob(req)

      state.value.jobId = res.job_id
      state.value.status = res.status as JobStatus
      state.value.progress = 5

      startTime = Date.now()
      pollAttempts = 0

      await pollJob(res.job_id)

      if (!aborted && state.value.status !== 'completed' && state.value.status !== 'failed') {
        pollTimer = setInterval(() => {
          if (!aborted) {
            pollJob(res.job_id).catch((e) => {
              console.error('[AsyncBacktest] Interval poll error', e)
            })
          }
        }, POLL_INTERVAL_MS)
      }
    } catch (e: unknown) {
      console.error('[AsyncBacktest] Submit error', e)
      state.value.status = 'failed'
      const body = (e as { body?: Record<string, unknown> })?.body
      /**
       * 503 的原话必须留下（UI-REDESIGN-BACKTEST 断言 2）：`api/client` 对 5xx
       * 一律落状态码模板（信息泄露收口），但「异步回测需要 ORCHESTRATION_URL」
       * 这类点名配置的文案正是用户唯一能据此改配置的线索，模板会把它们抹掉。
       * 所以这里从 `body` 里把后端原文取回来，只在确实有原文时前置它。
       */
      const serverText = serverBodyText(body)
      const status = (e as { status?: number })?.status
      const fallback = e instanceof Error ? e.message : '提交回测任务失败'
      state.value.error = status === 503 && serverText ? `${serverText}（503）` : fallback
      // 提交被拒的 code 留在 state 上：页面按 code 分读（drift 要点名键与两值），
      // 不只是把一句文案塞进进度条。
      state.value.errorCode = typeof body?.code === 'string' ? body.code : null
      state.value.progress = 0
    }
  }

  function cancel() {
    aborted = true
    stopPolling()
    if (state.value.status === 'pending' || state.value.status === 'running' || state.value.status === 'submitting') {
      state.value.status = 'cancelled'
      state.value.error = '用户取消'
    }
  }

  function stopPolling() {
    if (pollTimer) {
      clearInterval(pollTimer)
      pollTimer = null
    }
  }

  function reset() {
    cancel()
    state.value = {
      status: 'idle',
      jobId: null,
      progress: 0,
      error: null,
      errorCode: null,
      result: null,
    }
    aborted = false
    pollAttempts = 0
    startTime = 0
  }

  return { state, submit, cancel, reset }
}
