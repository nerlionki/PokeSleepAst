
import clientDefaults from '../data/client-defaults.resource'
import { cloneData } from '../calc/dataClone'
import { computed, onScopeDispose, shallowRef, watch } from 'vue'
import { clearKey, loadJson, saveJson } from '../storage'
import { SCORE_RULE_VERSION, type ScoreCheckpoint } from '../calc/scorePlan'
import { scoreFingerprint, scoreSearchProgress } from '../calc/scoreSearch'
import type { ScoreMessage, ScoreRequest, ScoreResult } from '../calc/scorePlan'
import type { MealPlanMessage, MealPlanRequest, MealPlanResult } from '../calc/mealPlan'
import { resourceRevision } from '../resources/runtime'
const composables_scorePlanTask_config_clientDefaults = clientDefaults.modules.composables_scorePlanTask

export interface PlanningWorker<Request, Message> {
  onmessage: ((event: { data: Message }) => void) | null
  onerror: ((error?: unknown) => void) | null
  postMessage(request: Request): void
  terminate(): void
}
export type ScoreWorker = PlanningWorker<ScoreRequest, ScoreMessage>
type MealWorker = PlanningWorker<MealPlanRequest, MealPlanMessage>
type PlanningMessage<Result> = { type: 'progress'; completed: number; total: number }
  | { type: 'result'; result: Result } | { type: 'error'; message: string } | { type: 'checkpoint' }

const scoreKey = 'score-plan-checkpoint-v2'
let pendingWrite = Promise.resolve()
// A complete result includes every action and roster. Keep just the latest in
// this session without charging those traces against the WeChat storage quota.
let lastCompleted: { fingerprint: string, result: ScoreResult } | undefined

export function createScorePlanTask(createWorker: (notice: (message: string) => void) => ScoreWorker | Promise<ScoreWorker>,
  currentInput: () => ScoreRequest) {
  const saved = shallowRef<ScoreCheckpoint | null>(null)
  const preview = shallowRef<ScoreResult | null>(null)
  const fingerprint = computed(() => scoreFingerprint(currentInput()))
  const canResume = computed(() => !!saved.value && saved.value.fingerprint === fingerprint.value)
  let disposed = false
  let flushTimer: ReturnType<typeof setTimeout> | undefined
  function stopTimer() {
    if (flushTimer != null) clearTimeout(flushTimer)
    flushTimer = undefined
  }
  onScopeDispose(() => {
    disposed = true
    if (flushTimer != null && saved.value) persist(saved.value)
  })
  // Serialize Preferences writes across page changes so a late save cannot resurrect a finished task.
  function persist(checkpoint: ScoreCheckpoint | null, paused = false) {
    stopTimer()
    saved.value = checkpoint
    pendingWrite = pendingWrite.then(() => checkpoint ? saveJson(scoreKey, { checkpoint, paused }) : clearKey(scoreKey))
      .catch(() => { task.notice.value = '存储空间不足，请保持前台完成规划' })
  }
  const task = createPlanningTask<ScoreRequest, ScoreResult, ScoreMessage>(createWorker, currentInput, scoreFingerprint,
    message => {
      if (message.type === 'progress') {
        if (message.preview) preview.value = message.preview
        const previous = saved.value
        saved.value = message.checkpoint
        if (!previous || previous.phase !== message.checkpoint.phase) persist(message.checkpoint)
        else if (flushTimer == null) flushTimer = setTimeout(() => persist(saved.value), 750)
      }
      if (message.type === 'result') {
        lastCompleted = { fingerprint: task.startedWith(), result: message.result }
        persist(null)
      }
      if (message.type === 'error' && saved.value) persist(saved.value, true)
    })
  const result = computed(() => task.result.value ?? preview.value)
  watch(task.busy, busy => { if (!busy) preview.value = null }, { flush: 'sync' })
  // A field change can still be queued when the user taps Start. Only cancel
  // if the running worker actually received different inputs.
  watch(() => task.busy.value ? fingerprint.value : null, key => {
    if (key !== null && task.busy.value && key !== task.startedWith()) cancel()
  })
  function calculate() {
    if (task.busy.value) return
    persist(null)
    return task.calculate()
  }
  function cancel() {
    task.cancel()
    persist(null)
  }
  function pause() {
    if (!task.busy.value) return
    task.cancel()
    if (saved.value) {
      persist(saved.value, true)
      task.notice.value = ''
    }
  }
  function resume() {
    const checkpoint = saved.value
    if (!checkpoint || task.busy.value) return
    const request = currentInput()
    if (scoreFingerprint(request) !== checkpoint.fingerprint) {
      task.error.value = '规划参数或规则已变化，请重新规划'
      persist(null)
      return
    }
    const { completed, total } = scoreSearchProgress(checkpoint)
    persist(checkpoint)
    return task.calculate({ ...request, checkpoint }, { completed, total })
  }
  async function restore() {
    await pendingWrite
    const entry = await loadJson<{ checkpoint: ScoreCheckpoint, paused: boolean } | null>(scoreKey, null)
      .catch(() => null)
    if (disposed || task.busy.value || task.result.value) return
    const checkpoint = entry?.checkpoint
    // A newer paused or interrupted run takes precedence over an older result.
    if (!entry || checkpoint?.version !== SCORE_RULE_VERSION || checkpoint.fingerprint !== fingerprint.value) {
      if (lastCompleted?.result.version === SCORE_RULE_VERSION) task.restoreResult(lastCompleted)
      return
    }
    stopTimer()
    saved.value = checkpoint
    const { completed, total } = scoreSearchProgress(checkpoint)
    task.progress.value = { completed, total }
    if (!entry.paused) await resume()
  }
  return { ...task, result, calculate, cancel, pause, resume, restore, canResume }
}

// Selecting team members does not invalidate the Box recommendation. Keep
// one completed result per scope, in memory only, keyed by the worker input.
const lastMeals: Partial<Record<MealPlanRequest['scope'], { fingerprint: string, result: MealPlanResult }>> = {}
const mealFingerprint = (request: MealPlanRequest) => JSON.stringify([resourceRevision(), request])

export function createMealPlanTask(createWorker: (notice: (message: string) => void) => MealWorker | Promise<MealWorker>,
  currentInput: () => MealPlanRequest) {
  const task = createPlanningTask<MealPlanRequest, MealPlanResult, MealPlanMessage>(createWorker, currentInput, mealFingerprint,
    message => {
      if (message.type === 'result') {
        lastMeals[message.result.scope] = { fingerprint: task.startedWith(), result: message.result }
      }
    })
  function restore() {
    const cached = lastMeals[currentInput().scope]
    if (!cached || !task.restoreResult(cached)) return false
    task.error.value = ''
    task.notice.value = ''
    return true
  }
  async function calculate() {
    if (!task.busy.value && !restore()) await task.calculate()
  }
  return { ...task, restore, calculate }
}

export function createPlanningTask<Request, Result, Message extends PlanningMessage<Result>>(
  createWorker: (notice: (message: string) => void) => PlanningWorker<Request, Message> | Promise<PlanningWorker<Request, Message>>,
  currentInput: () => Request, fingerprint: (request: Request) => string = JSON.stringify,
  receive?: (message: Message) => void,
) {
  const busy = shallowRef(composables_scorePlanTask_config_clientDefaults["busyInitial"]), error = shallowRef(composables_scorePlanTask_config_clientDefaults["errorInitial"]), notice = shallowRef(composables_scorePlanTask_config_clientDefaults["noticeInitial"])
  const result = shallowRef<Result | null>((composables_scorePlanTask_config_clientDefaults["resultInitial"] as unknown as Result | null)), progress = shallowRef(cloneData(composables_scorePlanTask_config_clientDefaults["progressInitial"]))
  let worker: PlanningWorker<Request, Message> | null = null, generation = composables_scorePlanTask_config_clientDefaults["generation"], lastFingerprint = composables_scorePlanTask_config_clientDefaults["lastFingerprint"]
  const dirty = computed(() => Boolean(result.value && lastFingerprint !== fingerprint(currentInput())))
  function restoreResult(cached: { fingerprint: string, result: Result }) {
    if (busy.value || cached.fingerprint !== fingerprint(currentInput())) return false
    lastFingerprint = cached.fingerprint
    result.value = cached.result
    return true
  }
  function stop() {
    generation++
    const previous = worker
    worker = null
    busy.value = false
    previous?.terminate()
  }
  function cancel() { stop(); notice.value = '已取消规划' }
  async function calculate(restored?: Request, initialProgress = { completed: 0, total: 1 }) {
    if (busy.value) return
    const active = ++generation
    busy.value = true; error.value = ''; notice.value = ''; result.value = null; progress.value = initialProgress
    try {
      const snapshot: Request = JSON.parse(JSON.stringify(restored ?? currentInput()))
      lastFingerprint = fingerprint(snapshot)
      const current = await createWorker(message => { if (active === generation) notice.value = message })
      if (active !== generation) { current.terminate(); return }
      worker = current
      current.onmessage = ({ data }) => {
        if (worker !== current || generation !== active) return
        receive?.(data)
        if (data.type === 'progress') progress.value = { completed: data.completed, total: data.total }
        else if (data.type === 'result') { result.value = data.result; stop() }
        else if (data.type === 'error') { error.value = data.message; stop() }
      }
      current.onerror = () => { if (worker === current) { error.value = '规划中断，请重新规划'; stop() } }
      current.postMessage(snapshot)
    } catch (cause) { if (active === generation) { error.value = cause instanceof Error ? cause.message : '无法启动规划'; stop() } }
  }
  onScopeDispose(stop)
  return { busy, error, notice, result, progress, dirty, calculate, cancel, restoreResult, startedWith: () => lastFingerprint }
}
