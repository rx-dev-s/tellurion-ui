import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type {
  CreateSyncJobRequest,
  DataImportRequest,
  DataSourceHealth,
  DataSourceStatus,
  SchedulerStats,
  SyncJob,
  SyncJobStatus,
  SyncSchedule,
  UpsertScheduleRequest,
  WorkerStats,
} from '@/types/sync'
import {
  cancelSyncJob,
  createSyncJob,
  createSyncSchedule,
  deleteSyncSchedule,
  getSchedulerStats,
  getDataSourceHealth,
  getDataSourceStatus,
  getSyncJob,
  getWorkerStats,
  listSyncJobs,
  listSyncSchedules,
  retrySyncJob,
  runSyncScheduleNow,
  toggleSyncSchedule,
  updateSyncSchedule,
} from '@/api/sync'
import { apiMessage } from '@/utils/apiMessage'

function isJobActive(job: SyncJob): boolean {
  return job.status === 'pending' || job.status === 'running' || job.status === 'retrying'
}

/**
 * The one place that decides whether a schedule's next run may be shown.
 *
 * The backend does not clear `next_run_at` when a schedule is toggled off
 * (measured 2026-10-14: is_active=false still carried
 * next_run_at="2026-10-15T09:00:00Z"; real fix filed as core SYNC-03). Showing
 * it anyway would put a future that can never happen on screen — so the gate
 * lives here, once, rather than in every row template.
 */
export function visibleNextRun(schedule: SyncSchedule): string | null {
  if (!schedule.is_active) return null
  return schedule.next_run_at ?? null
}

export const useSyncStore = defineStore('sync', () => {
  // State
  const dataSourceStatus = ref<DataSourceStatus | null>(null)
  const dataSourceHealth = ref<DataSourceHealth | null>(null)
  const jobs = ref<SyncJob[]>([])
  // 与 schedulesLoaded 同一纪律：空列表是读到了「没有」，读取失败是「没读到」。
  // 队列区原先只用 store.error 区分，于是失败后 visibleJobs 为空照样渲染
  // "当前筛选条件下没有作业" —— 那是一句把故障说成空态的假话。
  const jobsLoaded = ref(false)
  const isLoading = ref(false)
  const error = ref<string | null>(null)
  const sseConnected = ref(false)
  const watchedJobId = ref<string | null>(null)

  // A-08: schedules + pool/scheduler read-outs get their OWN loading/error
  // flags. Reusing `isLoading`/`error` would make a queue poll flicker the
  // schedule table (and let a stats failure be reported as "job queue broke").
  const schedules = ref<SyncSchedule[]>([])
  const schedulesLoading = ref(false)
  const schedulesError = ref<string | null>(null)
  // 「读到空表」与「没读到」是两个不同的事实，而 `schedules.length === 0` 无法区分
  // 它们 —— 用它当代理指标，等于把一次失败读取说成「这个环境确实一条排程都没有」
  // （A-08 断言 3 的反面：不许拿合法值当占位）。只在成功回包后置真。
  const schedulesLoaded = ref(false)
  const workerStats = ref<WorkerStats | null>(null)
  const schedulerStats = ref<SchedulerStats | null>(null)
  const statsError = ref<string | null>(null)

  // 进度腿：带 token 的轮询（GET /api/sync/jobs/:id，经 api client 自动带
  // Authorization）。**不用 EventSource**：浏览器原生 EventSource 不能设请求头，
  // JWT 部署下那条 SSE 只能 401（core 的鉴权只认 Authorization header）。
  let progressTimer: ReturnType<typeof setInterval> | null = null
  let progressInFlight = false
  const PROGRESS_POLL_MS = 2000

  // Getters
  const isDataSourceEnabled = computed(() => dataSourceStatus.value?.enabled ?? false)
  const primaryDataSource = computed(() => dataSourceStatus.value?.primary ?? 'unknown')

  // Most recent active job; falls back to the most recent job overall so a
  // just-finished run stays visible.
  const activeJob = computed<SyncJob | null>(() => {
    if (jobs.value.length === 0) return null
    return jobs.value.find(isJobActive) ?? jobs.value[0]
  })

  const isSyncRunning = computed(() => activeJob.value !== null && isJobActive(activeJob.value))
  const queueLength = computed(() => jobs.value.filter((j) => j.status === 'pending').length)
  const progressPercent = computed(() => activeJob.value?.progress_percent ?? 0)

  // Rows in the schedule table that are switched on. **Not** the same number as
  // schedulerStats.active_schedules: that one counts what cron actually took.
  // The two may diverge (a schedule row can be is_active=true while the process
  // never registered it), and keeping both visible is exactly how that divergence
  // becomes a diagnosable fact instead of a silent 0.
  const enabledScheduleRows = computed(() => schedules.value.filter((s) => s.is_active))

  // Actions
  async function fetchDataSourceStatus() {
    isLoading.value = true
    error.value = null
    try {
      dataSourceStatus.value = await getDataSourceStatus()
    } catch (err) {
      error.value = apiMessage(err, 'Failed to fetch data source status')
      throw err
    } finally {
      isLoading.value = false
    }
  }

  async function fetchDataSourceHealth() {
    try {
      dataSourceHealth.value = await getDataSourceHealth()
    } catch (err) {
      error.value = apiMessage(err, 'Failed to fetch data source health')
      throw err
    }
  }

  async function fetchSyncJobs(status?: SyncJobStatus, limit?: number) {
    isLoading.value = true
    error.value = null
    try {
      const resp = await listSyncJobs(status, limit)
      // Go 侧空结果编码成 `jobs: null`（实测 `?status=pending` → `{"count":0,"jobs":null}`），
      // 而类型写的是 SyncJob[]。塌成空数组是 fail-closed：null 会让 queueLength 的
      // .filter 直接 TypeError，把整块队列面板变成白屏 —— 而这正是最常见的空态。
      jobs.value = resp.jobs ?? []
      jobsLoaded.value = true
    } catch (err) {
      error.value = apiMessage(err, 'Failed to fetch sync jobs')
      throw err
    } finally {
      isLoading.value = false
    }
  }

  /**
   * 动作后的单条回读（A-08 步骤 3「不靠乐观更新」的落点）。
   *
   * cancel/retry 之后整表重读太粗：抽屉里正看着这条作业，列表刷新不会保证
   * 抽屉内容与后端一致。回读单条 + applyJobUpdate 才让"我点了取消之后看到的
   * 状态"是后端写成的状态，而不是前端猜的。
   */
  async function refreshJob(jobId: string): Promise<SyncJob> {
    const job = await getSyncJob(jobId)
    applyJobUpdate(job)
    return job
  }

  // Upsert one job — the merge point for progress polling.
  // Exposed as an action so it is testable without any timer.
  function applyJobUpdate(job: SyncJob) {
    const idx = jobs.value.findIndex((j) => j.id === job.id)
    if (idx === -1) {
      jobs.value = [job, ...jobs.value]
    } else {
      jobs.value = jobs.value.map((j) => (j.id === job.id ? job : j))
    }
  }

  async function createJob(request: CreateSyncJobRequest): Promise<string> {
    isLoading.value = true
    error.value = null
    try {
      const resp = await createSyncJob(request)
      // 202 直接回 job 对象（键是 `id`，不是 `job_id`）。
      // 动作只回读那一条作业（见 refreshJob 的注释）。整张列表由队列面板 own：
      // 这里若重读，用户选的筛选与页宽会被静默冲掉。
      await refreshJob(resp.id).catch(() => undefined)
      watchJob(resp.id)
      return resp.id
    } catch (err) {
      error.value = apiMessage(err, 'Failed to create sync job')
      throw err
    } finally {
      isLoading.value = false
    }
  }

  // Map the import form model onto L0 job types. 'all' fans out into one
  // OHLCV job plus one fundamentals job; the door accepts both ISO
  // YYYY-MM-DD (what the form yields) and YYYYMMDD.
  async function importData(request: DataImportRequest): Promise<string[]> {
    const params: Record<string, unknown> = { symbols: request.symbols }
    if (request.start_date) params.start_date = request.start_date
    if (request.end_date) params.end_date = request.end_date
    // job_type 的取值 = connector 声明的 data_type：日线是 `ohlcv_daily`，
    // 财报是 `fundamental`（不是 ui 表单里的 ohlcv / fundamentals）。
    const jobTypes =
      request.data_type === 'all'
        ? ['ohlcv_daily', 'fundamental']
        : [request.data_type === 'fundamental' ? 'fundamental' : 'ohlcv_daily']
    const ids: string[] = []
    for (const jobType of jobTypes) {
      ids.push(await createJob({ job_type: jobType, params }))
    }
    return ids
  }

  async function cancelJob(jobId: string) {
    error.value = null
    try {
      await cancelSyncJob(jobId)
      // 后端可能拒绝（条件写没命中：那行在读写之间已经跑完了），回读的那条就是
      // 真相；不重读整张列表，免得把队列面板的筛选冲掉。
      await refreshJob(jobId).catch(() => undefined)
    } catch (err) {
      error.value = apiMessage(err, 'Failed to cancel sync job')
      throw err
    }
  }

  async function retryJob(jobId: string) {
    error.value = null
    try {
      await retrySyncJob(jobId)
      await refreshJob(jobId).catch(() => undefined)
      watchJob(jobId)
    } catch (err) {
      error.value = apiMessage(err, 'Failed to retry sync job')
      throw err
    }
  }

  // 单作业进度：经带鉴权的 GET /api/sync/jobs/:id 轮询。
  // 原来的 EventSource 在 JWT 部署下必然 401（原生 EventSource 不能带 Authorization
  // 头），进度永远不动。轮询走同一个 api client，与其它读面共享 token 刷新语义。
  async function pollJobProgress(jobId: string) {
    if (progressInFlight || watchedJobId.value !== jobId) return
    progressInFlight = true
    try {
      const job = await getSyncJob(jobId)
      if (watchedJobId.value !== jobId) return
      // 读到了才算「进度腿在通」；读不到不冒充已连接。
      sseConnected.value = true
      if (job) {
        applyJobUpdate(job)
        // 终态停止轮询：继续打只会空耗（限流桶是进程级共享的）。
        if (!isJobActive(job)) unwatchJob()
      }
    } catch {
      if (watchedJobId.value !== jobId) return
      sseConnected.value = false
    } finally {
      progressInFlight = false
    }
  }

  function watchJob(jobId: string) {
    unwatchJob()
    watchedJobId.value = jobId
    void pollJobProgress(jobId)
    progressTimer = setInterval(() => {
      void pollJobProgress(jobId)
    }, PROGRESS_POLL_MS)
  }

  function unwatchJob() {
    if (progressTimer !== null) {
      clearInterval(progressTimer)
      progressTimer = null
    }
    progressInFlight = false
    watchedJobId.value = null
    sseConnected.value = false
  }

  // ---------------------------------------------------------------------
  // Schedules (A-08 断言 2) + read-outs (A-08 断言 3).
  //
  // Mutation actions rethrow: the form must show the backend's own words
  // verbatim (an invalid cron comes back as 400 with ErrInvalidCron's
  // message), and a swallowed error there is a silent no-op.
  // ---------------------------------------------------------------------

  /**
   * Single-flight：同一批读数正在路上就复用同一条请求。
   *
   * 起因是浏览器实测（2026-10-14，页面加载的网络面板）：排程面板与读数面板都要
   * schedules + workers + scheduler/stats，同一批接口各打**两遍**。面板各自声明
   * "我要渲染这个数"是对的，重复的是请求本身——而限流桶是进程级共享的
   * （见 core 侧 OPS-01 与本地栈记忆），空耗预算会把真实请求挤成 429。
   *
   * 只对实测重复的这两条做去重；jobs 没有并发读者，不加这层。
   */
  let schedulesInFlight: Promise<void> | null = null

  async function fetchSchedules(activeOnly?: boolean) {
    if (schedulesInFlight) return schedulesInFlight
    schedulesLoading.value = true
    schedulesError.value = null
    schedulesInFlight = (async () => {
      try {
        const resp = await listSyncSchedules(activeOnly)
        schedules.value = resp.schedules ?? []
        schedulesLoaded.value = true
      } catch (err) {
        schedulesError.value = apiMessage(err, 'Failed to fetch schedules')
        throw err
      } finally {
        schedulesLoading.value = false
      }
    })().finally(() => {
      schedulesInFlight = null
    })
    return schedulesInFlight
  }

  async function createSchedule(request: UpsertScheduleRequest): Promise<number> {
    schedulesError.value = null
    try {
      const created = await createSyncSchedule(request)
      await fetchSchedules()
      // Only an active row is taken by cron, so a create can move the stats.
      await fetchStats()
      return created.id
    } catch (err) {
      schedulesError.value = apiMessage(err, 'Failed to create schedule')
      throw err
    }
  }

  async function updateSchedule(id: number, request: UpsertScheduleRequest) {
    schedulesError.value = null
    try {
      await updateSyncSchedule(id, request)
      await fetchSchedules()
      await fetchStats()
    } catch (err) {
      schedulesError.value = apiMessage(err, 'Failed to update schedule')
      throw err
    }
  }

  async function deleteSchedule(id: number) {
    schedulesError.value = null
    try {
      await deleteSyncSchedule(id)
      await fetchSchedules()
      await fetchStats()
    } catch (err) {
      schedulesError.value = apiMessage(err, 'Failed to delete schedule')
      throw err
    }
  }

  async function toggleSchedule(id: number, active: boolean) {
    schedulesError.value = null
    try {
      await toggleSyncSchedule(id, active)
      await fetchSchedules()
      await fetchStats()
    } catch (err) {
      schedulesError.value = apiMessage(err, 'Failed to toggle schedule')
      throw err
    }
  }

  /**
   * run-now is the falsifiable leg: it creates the job row synchronously and
   * returns its id, so the queue — not a toast — is where the result is shown.
   * `watchJob` then rides the same single progress-poll leg the jobs already use; the
   * schedule area does **not** get its own stream (A-08 断言 4).
   *
   * 这里**不重读整张列表**：浏览器实测（2026-10-14）原先的做法让队列从 50 行缩回
   * 20 行、用户选的筛选也一并掉了 —— 排程面板不该知道自己没有的队列筛选状态，
   * 正确形状是把新作业这一条 upsert 进去（refreshJob 走同一条 upsert 口径）。
   */
  async function runScheduleNow(id: number): Promise<string> {
    schedulesError.value = null
    try {
      const resp = await runSyncScheduleNow(id)
      await refreshJob(resp.job_id).catch(() => undefined)
      watchJob(resp.job_id)
      return resp.job_id
    } catch (err) {
      schedulesError.value = apiMessage(err, 'Failed to trigger schedule')
      throw err
    }
  }

  /**
   * Worker + scheduler read-outs, settled independently.
   *
   * Deliberately allSettled and non-throwing: these two are background gauges.
   * A dead `/workers` must not blank out a live `/scheduler/stats`, and neither
   * failure should look like "the job queue is broken" (that is `error`'s job).
   */
  let statsInFlight: Promise<void> | null = null

  async function fetchStats() {
    if (statsInFlight) return statsInFlight
    statsError.value = null
    statsInFlight = (async () => {
      const [workers, scheduler] = await Promise.allSettled([getWorkerStats(), getSchedulerStats()])
      if (workers.status === 'fulfilled') workerStats.value = workers.value
      if (scheduler.status === 'fulfilled') schedulerStats.value = scheduler.value
      const failed = [workers, scheduler].find((r) => r.status === 'rejected') as
        | PromiseRejectedResult
        | undefined
      if (failed) {
        statsError.value = apiMessage(failed.reason, 'Failed to fetch sync stats')
      }
    })().finally(() => {
      statsInFlight = null
    })
    return statsInFlight
  }

  function clearError() {
    error.value = null
  }

  return {
    // State
    dataSourceStatus,
    dataSourceHealth,
    jobs,
    jobsLoaded,
    isLoading,
    error,
    sseConnected,
    watchedJobId,
    schedules,
    schedulesLoading,
    schedulesError,
    schedulesLoaded,
    workerStats,
    schedulerStats,
    statsError,
    // Getters
    isDataSourceEnabled,
    primaryDataSource,
    activeJob,
    isSyncRunning,
    queueLength,
    progressPercent,
    enabledScheduleRows,
    // Actions
    fetchDataSourceStatus,
    fetchDataSourceHealth,
    fetchSyncJobs,
    refreshJob,
    applyJobUpdate,
    createJob,
    importData,
    cancelJob,
    retryJob,
    fetchSchedules,
    createSchedule,
    updateSchedule,
    deleteSchedule,
    toggleSchedule,
    runScheduleNow,
    fetchStats,
    watchJob,
    unwatchJob,
    clearError,
  }
})
