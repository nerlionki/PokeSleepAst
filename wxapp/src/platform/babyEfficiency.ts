import { checkoutCalculation, type CalculationLease } from './calculationWorker'
import { pinResearchInput } from '../../../core/src/calc/activities'
import { resourceRevision, compatibleCheckpoint } from '../../../core/src/resources/runtime'
import { requireWorkerSupport } from './compatibility'
import { workerErrorMessage } from './workerError'
import { onScopeDispose, shallowRef, type Ref } from 'vue'
import { useEncounterPlanningResult } from '../../../core/src/composables/encounterPlanningResults'
import { planningResultStorage } from './planningResultStorage'
import { researchActivity, sameResearchAvailability } from '../../../core/src/calc/activities'
import { pendingResearchPokemon } from '../../../core/src/calc/researchAvailability'
import { BABY_EFFICIENCY_CHECKPOINT_VERSION, validateBabyEfficiency, type BabyEfficiencyCheckpoint, type BabyEfficiencyOptions, type EfficiencyProgress } from '../../../core/src/calc/babyEfficiency'
import type { BabyEfficiencyMessage } from '../../../core/src/calc/babyEfficiencyMessages'
interface SavedTask { resourceRevision?: string; options: BabyEfficiencyOptions, checkpoint?: BabyEfficiencyCheckpoint, progress: EfficiencyProgress }
export function useBabyEfficiency(options: Ref<BabyEfficiencyOptions>, taskKey?: string) {
  const STORAGE_KEY = taskKey ? `encounter-efficiency-${taskKey}-v1` : options.value.completionTarget != null ? 'completion-efficiency-checkpoint-v1' : 'baby-efficiency-checkpoint-v1'
  const busy = shallowRef(false), error = shallowRef(''), notice = shallowRef('')
  const completed = useEncounterPlanningResult(options, busy, planningResultStorage)
  const progress = shallowRef<EfficiencyProgress>({ percent: 0, island: '', evaluatedStates: 0 })
  let worker: CalculationLease | null = null, generation = 0, foreground = true
  let task: SavedTask | null = null, disposed = false, resumeOnKill = false, persistedAt = 0
  function persist() {
    if (!task) return
    task.progress = { ...progress.value }
    persistedAt = Date.now()
    try { wx.setStorageSync?.(STORAGE_KEY, { ...task, resourceRevision: resourceRevision() }) }
    catch { notice.value = '存储空间不足，计算继续运行；请保持小程序在前台' }
  }
  function stop(clear = true) {
    generation++
    const current = worker
    worker = null
    if (clear) { resumeOnKill = false; task = null; try { wx.removeStorageSync?.(STORAGE_KEY) } catch {} }
    busy.value = false
    // A Worker already reclaimed by WeChat can reject termination. The UI and
    // checkpoint must stay canceled even if the native cleanup fails.
    try { current?.terminate() } catch {}
  }
  function cancel() { stop(); notice.value = '已取消计算' }
  async function launch() {
    if (!task || worker || disposed) return
    const availability = researchActivity(task.options.activity, pendingResearchPokemon())
    if (!sameResearchAvailability(task.options.activity, availability)) {
      task.options = { ...task.options, activity: availability }
      task.checkpoint = undefined
      progress.value = { percent: 0, island: '', evaluatedStates: 0 }
    }
    const snapshot = task, active = ++generation
    busy.value = true
    try {
      const request = completed.prepare(snapshot.options)
      requireWorkerSupport()
      await new Promise<void>((resolve, reject) => wx.preDownloadSubpackage({ packageType: 'workers', success: () => resolve(), fail: reject }))
      if (active !== generation || disposed || !foreground) return
      const current = checkoutCalculation('workers/baby.js')
      worker = current
      current.onError?.((event) => {
        if (worker !== current || active !== generation) return
        error.value = workerErrorMessage(event, '后台计算失败，请重新尝试')
        stop()
      })
      current.onMessage((event) => {
        if (worker !== current || active !== generation) return
        const message = event as unknown as BabyEfficiencyMessage
        if (message.type === 'progress') progress.value = message.progress
        else if (message.type === 'checkpoint') {
          snapshot.checkpoint = message.checkpoint
          if (Date.now() - persistedAt >= 1000) persist()
        }
        else if (message.type === 'result') { completed.complete(message.result, request); notice.value = ''; stop() }
        else { error.value = message.message; stop() }
      })
      current.onProcessKilled(() => {
        if (worker !== current) return
        worker = null; generation++; persist()
        notice.value = '计算被微信中断，已保存检查点；返回前台后自动续算'
        // Recover one delayed kill after app show, without looping on foreground failures.
        if (foreground && resumeOnKill) { resumeOnKill = false; void launch() }
        else if (foreground) busy.value = false
      })
      current.postMessage({ options: snapshot.options, checkpoint: snapshot.checkpoint })
    } catch (cause) {
      if (active === generation) { error.value = cause instanceof Error ? cause.message : '无法启动计算，请在真机或新版微信中重试'; stop(false) }
    }
  }
  async function calculate() {
    if (busy.value) return
    error.value = validateBabyEfficiency(options.value) ?? ''
    if (error.value) return
    stop(); notice.value = ''
    if (completed.reuse(options.value)) return
    progress.value = { percent: 0, island: '', evaluatedStates: 0 }
    task = { options: pinResearchInput(JSON.parse(JSON.stringify(options.value)) as BabyEfficiencyOptions), progress: { ...progress.value } }; persist()
    await launch()
  }
  const hide = () => { foreground = false; resumeOnKill = true; persist(); notice.value = task ? '微信可能暂停后台计算，返回前台后自动续算' : '' }
  const show = () => {
    foreground = true
    if (task && !worker) { resumeOnKill = false; notice.value = '正在从已保存的检查点续算'; void launch() }
  }
  wx.onAppHide?.(hide); wx.onAppShow?.(show)
  try {
    const saved = wx.getStorageSync?.(STORAGE_KEY) as SavedTask | undefined
    if (saved?.options && compatibleCheckpoint(saved) && !validateBabyEfficiency(saved.options)
      && (!saved.checkpoint || saved.checkpoint.version === BABY_EFFICIENCY_CHECKPOINT_VERSION)
      && Boolean(saved.options.activity?.includeUnreleasedPokemon) === Boolean(options.value.activity?.includeUnreleasedPokemon)
      && Boolean(saved.options.campTicket) === Boolean(options.value.campTicket)
      && saved.options.objective === options.value.objective
      && (options.value.completionTarget == null || (saved.options.completionTarget === options.value.completionTarget
        && (saved.options.completionStatistic ?? 'first-hit') === (options.value.completionStatistic ?? 'first-hit')))) {
      task = saved; progress.value = saved.progress ?? { percent: 0, island: '', evaluatedStates: 0 }; notice.value = '正在恢复上次未完成的计算'; void launch()
    }
  } catch { /* A corrupt or unavailable local record must not block new calculations. */ }
  onScopeDispose(() => { disposed = true; wx.offAppHide?.(hide); wx.offAppShow?.(show); stop() })
  void completed.restore(() => !task && !error.value && !validateBabyEfficiency(options.value))
  return { busy, error, notice, result: completed.result, progress, dirty: completed.dirty, calculate, cancel }
}
