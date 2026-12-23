import { withResources } from '../../../core/src/resources/runtime'
import { ReviewBuffer, ScoreWorkQueue, type ReviewBatch, scoreSearchProgress, scoreSearchSteps } from '../../../core/src/calc/scoreSearch'
import { mealPlanSteps, type MealPlanRequest, type MealProgress } from '../../../core/src/calc/mealPlan'
import type { ScoreRequest } from '../../../core/src/calc/scorePlan'

function isScoreProgress(state: MealProgress): state is Parameters<ScoreWorkQueue['plan']>[0] {
  return 'policies' in state && Array.isArray(state.policies)
}

self.onmessage = ({ data }: MessageEvent<ScoreRequest | MealPlanRequest>) => {
  try {
    const reviews=new ReviewBuffer()
    const steps = 'mode' in data ? mealPlanSteps(data) : scoreSearchSteps(data,undefined,reviews)
    const queue=new ScoreWorkQueue()
    const helpers=new Map<number,Worker>()
    const failed=new Set<number>()
    const close=()=>{for(const worker of helpers.values())worker.terminate();helpers.clear()}
    const cores=typeof navigator==='undefined'?0:navigator.hardwareConcurrency??0
    const memory=typeof navigator==='undefined'?undefined:(navigator as typeof navigator & {deviceMemory?:number}).deviceMemory
    const lanes=typeof Worker==='undefined' || cores<4 || (memory!=null && memory<=2) ? 0 :
      cores>=8 && memory!=null && memory>=8 ? 2 : 1
    function start(batch:ReviewBatch,lane:number) {
      if(failed.has(lane))return
      let helper=helpers.get(lane)
      const release=()=>{
        failed.add(lane)
        if(helper && helpers.get(lane)===helper){
          helpers.delete(lane)
          helper.terminate()
        }
      }
      try {
        const initial=!helper
        if(!helper){
          helper=new Worker(new URL('./scoreReview.worker.ts',import.meta.url),{type:'module'})
          helpers.set(lane,helper)
        }
        helper.onmessage=({data:reply})=>{
          if(!helper || helpers.get(lane)!==helper)return
          if(!reply?.rows){release();return}
          const offset=reply.offset
          if(!Number.isInteger(offset) || offset<0 || offset>=batch.policies.length)return
          const length=reply.rows.policies?.length
          if(!Number.isInteger(length) || length<1 || offset+length>batch.policies.length)return
          const policies=batch.policies.slice(offset,offset+length)
          reviews.accept({...batch,first:batch.first+offset,policies},reply.rows)
        }
        helper.onerror=e=>{ e.preventDefault(); release() }
        helper.onmessageerror=release
        if(initial){
          const {box,options,settings,baseline,allGoals,timezoneOffsetMinutes}=data as ScoreRequest
          helper.postMessage(withResources({batch,request:{box,options,settings,baseline,allGoals,timezoneOffsetMinutes}}))
        }else helper.postMessage({batch})
      } catch { release() }
    }
    const tick = () => {
      try {
        const next = steps.next()
        if (next.done) { close(); self.postMessage({ type: 'result', result: next.value }) }
        else {
          const state = next.value
          if (isScoreProgress(state)) {
            if(lanes>failed.size){
              // Redistribute future pools across surviving helpers. Never
              // resubmit a failed shard of the current pool.
              const available=Array.from({length:lanes},(_,i)=>i).filter(i=>!failed.has(i))
              queue.plan(state,data as ScoreRequest,available.length).forEach((job,i)=>start(job,available[i]!))
            }
            if (state.phase==='review' && state.index>=state.trials.length) close()
            self.postMessage(scoreSearchProgress(state))
          } else self.postMessage({type:'progress',...state})
          setTimeout(tick, 0)
        }
      } catch (cause) { close(); self.postMessage({ type: 'error', message: cause instanceof Error ? cause.message : '规划失败' }) }
    }
    tick()
  } catch (cause) { self.postMessage({ type: 'error', message: cause instanceof Error ? cause.message : '规划失败' }) }
}
