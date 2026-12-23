import { checkoutCalculation, type CalculationLease } from './calculationWorker'
import { createPlanningTask, createScorePlanTask, type PlanningWorker, type ScoreWorker } from '../../../core/src/composables/scorePlanTask'
import type { MealPlanMessage, MealPlanRequest, MealPlanResult } from '../../../core/src/calc/mealPlan'
import type { ScoreCheckpoint, ScoreMessage, ScoreRequest } from '../../../core/src/calc/scorePlan'
import { requireWorkerSupport } from './compatibility'
import { workerErrorMessage } from './workerError'
export function useScorePlan(currentInput: () => ScoreRequest) {
  return createScorePlanTask(async notice => {
    requireWorkerSupport()
    await new Promise<void>((resolve, reject) => wx.preDownloadSubpackage({ packageType: 'workers', success: () => resolve(), fail: () => reject(new Error('规划资源下载失败，请检查网络')) }))
    let worker: CalculationLease | null = null, request: ScoreRequest | null = null, checkpoint: ScoreCheckpoint | undefined
    let disposed = false, foreground = true, retried = false
    const start = () => {
      if (disposed || worker || !request) return
      const current = checkoutCalculation('workers/score.js'); worker = current
      // A kill notification can arrive after onAppShow. Retry once from
      // the latest complete candidate and never loop on repeated failures.
      const recover = () => {
        worker = null
        current.terminate()
        if (!foreground) { notice('微信中断了规划，返回前台后续算'); return true }
        if (retried) return false
        retried = true
        try { start(); return true } catch { return false }
      }
      current.onError?.((event) => {
        if (worker !== current || disposed) return
        if (recover()) return
        adapter.onmessage?.({ data: { type: 'error', message: workerErrorMessage(event, '后台规划失败，请重新尝试') } })
      })
      current.onMessage(event => {
        if (disposed || worker !== current) return
        const data = event as unknown as ScoreMessage
        if (data.type === 'progress') checkpoint = data.checkpoint
        adapter.onmessage?.({ data })
      })
      current.onProcessKilled(() => {
        if (worker === current && !disposed && !recover()) adapter.onerror?.()
      })
      current.postMessage({ ...request, checkpoint })
    }
    const hide = () => { foreground = false; notice('微信可能暂停后台计算，返回前台后续算') }
    const show = () => { foreground = true; if (!disposed && !worker) try { start() } catch { adapter.onerror?.() } }
    wx.onAppHide?.(hide); wx.onAppShow?.(show)
    const adapter: ScoreWorker = { onmessage: null, onerror: null,
      postMessage(value) { request = value; checkpoint = value.checkpoint; if (foreground) start() },
      terminate() { disposed = true; worker?.terminate(); worker = null; wx.offAppHide?.(hide); wx.offAppShow?.(show) },
    }
    return adapter
  }, currentInput)
}

export function useMealPlan(currentInput: () => MealPlanRequest) {
  return createPlanningTask<MealPlanRequest, MealPlanResult, MealPlanMessage>(async () => {
    requireWorkerSupport()
    await new Promise<void>((resolve, reject) => wx.preDownloadSubpackage({
      packageType: 'workers', success: () => resolve(), fail: () => reject(new Error('规划资源下载失败，请检查网络')),
    }))
    const worker = checkoutCalculation('workers/score.js')
    let killed = false
    const adapter: PlanningWorker<MealPlanRequest, MealPlanMessage> = {
      onmessage: null, onerror: null,
      postMessage: request => worker.postMessage(request),
      terminate: () => { if (!killed) worker.terminate() },
    }
    worker.onMessage(data => {
      adapter.onmessage?.({ data: data as unknown as MealPlanMessage })
    })
    worker.onError?.(event => adapter.onmessage?.({ data: { type: 'error', message: workerErrorMessage(event, '后台规划失败，请重新尝试') } }))
    worker.onProcessKilled(() => { killed = true; adapter.onerror?.() })
    return adapter
  }, currentInput)
}
