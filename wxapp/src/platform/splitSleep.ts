import { checkoutCalculation, type CalculationLease } from './calculationWorker'
import { pinResearchInput } from '../../../core/src/calc/activities'
import { resourceRevision, compatibleCheckpoint } from '../../../core/src/resources/runtime'
import { onScopeDispose, shallowRef, type Ref } from 'vue'
import { useSplitPlanningResult } from '../../../core/src/composables/encounterPlanningResults'
import { planningResultStorage } from './planningResultStorage'
import { requireWorkerSupport } from './compatibility'
import { workerErrorMessage } from './workerError'
import { SPLIT_CHECKPOINT_VERSION, validateSplitOptions, type SplitCheckpoint, type SplitMessage, type SplitOptions } from '../../../core/src/calc/splitSleep'

interface SavedTask { resourceRevision?: string; options: SplitOptions, checkpoint?: SplitCheckpoint, progress: { completed: number, total: number } }
export function useSplitSleep(options: Ref<SplitOptions>) {
  const key = 'split-sleep-checkpoint-v1'
  const busy = shallowRef(false), error = shallowRef(''), notice = shallowRef('')
  const progress = shallowRef({ completed: 0, total: 0 })
  const completed = useSplitPlanningResult(options, busy, planningResultStorage)
  let task: SavedTask | null = null, worker: CalculationLease | null = null
  let generation = 0, disposed = false, foreground = true, resumeOnKill = false, persistedAt = 0
  function persist() {
    if (!task) return
    task.progress = { ...progress.value }; persistedAt = Date.now()
    try { wx.setStorageSync(key, { ...task, resourceRevision: resourceRevision() }) }
    catch { notice.value = '存储空间不足，请保持小程序在前台完成计算' }
  }
  function stop(clear = true) {
    generation++
    const current = worker
    worker = null
    busy.value = false
    if (clear) { task = null; resumeOnKill = false; try { wx.removeStorageSync(key) } catch {} }
    // WeChat can reclaim the native worker before this callback runs.
    try { current?.terminate() } catch {}
  }
  function cancel() { stop(); notice.value = '已取消计算' }
  async function launch() {
    if (!task || worker || disposed || !foreground) return
    const snapshot = task, active = ++generation
    busy.value = true
    try {
      const request = completed.prepare(snapshot.options)
      requireWorkerSupport()
      await new Promise<void>((resolve, reject) => wx.preDownloadSubpackage({ packageType: 'workers', success: () => resolve(), fail: reject }))
      if (active !== generation || disposed || !foreground) return
      const current = checkoutCalculation('workers/baby.js'); worker = current
      current.onError?.((event) => {
        if (worker !== current || active !== generation) return
        error.value = workerErrorMessage(event, '后台计算失败，请重新尝试')
        stop()
      })
      current.onMessage(event => {
        if (worker !== current || active !== generation) return
        const message = event as unknown as SplitMessage
        if (message.type === 'progress') progress.value = { completed: message.completed, total: message.total }
        else if (message.type === 'checkpoint') {
          snapshot.checkpoint = message.checkpoint
          progress.value = { completed: message.checkpoint.completed, total: snapshot.options.targets.length * 100 * (snapshot.options.sleepType === 'all' ? 4 : 1) }
          if (Date.now() - persistedAt >= 1000) persist()
        } else if (message.type === 'result') { completed.complete(message.result, request); notice.value = ''; stop() }
        else { error.value = message.message; stop() }
      })
      current.onProcessKilled(() => {
        if (worker !== current) return
        worker = null; generation++; persist()
        notice.value = '计算被微信中断，检查点已保存；返回前台后续算'
        if (foreground && resumeOnKill) { resumeOnKill = false; void launch() }
        else if (foreground) busy.value = false
      })
      current.postMessage({ splitOptions: snapshot.options, checkpoint: snapshot.checkpoint })
    } catch (cause) {
      if (active === generation) { error.value = cause instanceof Error ? cause.message : '无法启动计算，请在真机或新版微信中重试'; stop(false) }
    }
  }
  async function calculate() {
    if (busy.value) return
    error.value = validateSplitOptions(options.value) ?? ''
    if (error.value) return
    stop(); notice.value = ''
    if (completed.reuse(options.value)) return
    progress.value = { completed: 0, total: 0 }
    task = { options: pinResearchInput(JSON.parse(JSON.stringify(options.value)) as SplitOptions), progress: { ...progress.value } }; persist()
    await launch()
  }
  const hide = () => { foreground = false; resumeOnKill = true; persist(); if (task) notice.value = '检查点已保存，返回前台后继续计算' }
  const show = () => { foreground = true; if (task && !worker) { resumeOnKill = false; void launch() } }
  wx.onAppHide?.(hide); wx.onAppShow?.(show)
  try {
    const saved = wx.getStorageSync(key) as SavedTask | undefined
    if (saved?.options && compatibleCheckpoint(saved) && (!saved.checkpoint || saved.checkpoint.version === SPLIT_CHECKPOINT_VERSION)
      && !validateSplitOptions(saved.options) && JSON.stringify(saved.options) === JSON.stringify(options.value)) {
      task = saved; progress.value = saved.progress ?? { completed: 0, total: 0 }; notice.value = '正在恢复上次未完成的计算'; void launch()
    }
  } catch { /* Corrupt local records never block a new calculation. */ }
  onScopeDispose(() => { disposed = true; wx.offAppHide?.(hide); wx.offAppShow?.(show); stop() })
  void completed.restore(() => !task && !error.value && !validateSplitOptions(options.value))
  return { busy, error, notice, result: completed.result, progress, dirty: completed.dirty, calculate, cancel }
}
