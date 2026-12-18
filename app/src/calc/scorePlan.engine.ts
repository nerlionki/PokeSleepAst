import { withResources } from '../../../core/src/resources/runtime'
import { ReviewBuffer, reviewBatch, scoreSearchProgress, scoreSearchSteps } from '../../../core/src/calc/scoreSearch'
import { mealPlanSteps, type MealPlanRequest, type MealProgress } from '../../../core/src/calc/mealPlan'
import type { ScoreRequest } from '../../../core/src/calc/scorePlan'

function isScoreProgress(state: MealProgress): state is Parameters<typeof reviewBatch>[0] {
  return 'policies' in state && Array.isArray(state.policies)
}

self.onmessage = ({ data }: MessageEvent<ScoreRequest | MealPlanRequest>) => {
  try {
    const reviews=new ReviewBuffer()
    const steps = 'mode' in data ? mealPlanSteps(data) : scoreSearchSteps(data,undefined,reviews)
    let helper:Worker|undefined
    const close=()=>{helper?.terminate();helper=undefined}
    function start(batch:ReturnType<typeof reviewBatch>) {
      if (!batch || typeof Worker==='undefined' || (navigator.hardwareConcurrency??0)<4) return
      try {
        helper=new Worker(new URL('./scoreReview.worker.ts',import.meta.url),{type:'module'})
        helper.onmessage=({data})=>{
          if (data?.rows) reviews.accept(batch,data.rows)
          close()
        }
        helper.onerror=e=>{ e.preventDefault(); close() }
        helper.onmessageerror=close
        const {box,options,settings,baseline,allGoals,timezoneOffsetMinutes}=data as ScoreRequest
        helper.postMessage(withResources({batch,request:{box,options,settings,baseline,allGoals,timezoneOffsetMinutes}}))
      } catch { close() }
    }
    const tick = () => {
      try {
        const next = steps.next()
        if (next.done) { close(); self.postMessage({ type: 'result', result: next.value }) }
        else {
          const state = next.value
          if (isScoreProgress(state)) {
            start(reviewBatch(state))
            self.postMessage(scoreSearchProgress(state))
          } else self.postMessage({type:'progress',...state})
          setTimeout(tick, 0)
        }
      } catch (cause) { close(); self.postMessage({ type: 'error', message: cause instanceof Error ? cause.message : '规划失败' }) }
    }
    tick()
  } catch (cause) { self.postMessage({ type: 'error', message: cause instanceof Error ? cause.message : '规划失败' }) }
}
