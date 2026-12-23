import { babyEfficiencySteps } from '../../../core/src/calc/babyEfficiency'
import { sleepSimulationSteps, type SleepSimulationRequest } from '../../../core/src/calc/sleepSimulation'
import type { BabyEfficiencyRequest } from '../../../core/src/calc/babyEfficiencyMessages'
import { scoreSearchProgress, scoreSearchSteps, ReviewBuffer, ScoreWorkQueue, createScoreHelper, type ReviewRows, type ReviewBatch, exportProductionRows, importProductionRows } from '../../../core/src/calc/scoreSearch'
import { mealPlanSteps, type MealPlanRequest } from '../../../core/src/calc/mealPlan'
import type { ScoreRequest } from '../../../core/src/calc/scorePlan'
import { splitSleepSteps, type SplitRequest } from '../../../core/src/calc/splitSleep'
let splitSteps: ReturnType<typeof splitSleepSteps> | null = null
let splitTotal = 0
let reviews=new ReviewBuffer()
let scoreInput:ScoreRequest|undefined
let batch:ReviewBatch|undefined
let queue=new ScoreWorkQueue()
let helper:ReturnType<typeof createScoreHelper>|undefined
export {exportProductionRows,importProductionRows}
export function computeReviews(job:ReviewBatch) {
  if (!scoreInput) throw Error('Missing task')
  helper??=createScoreHelper(scoreInput)
  return JSON.stringify(helper(job))
}
export function acceptReviews(rows:ReviewRows) {
  if (batch) reviews.accept(batch,rows)
  batch=undefined
}
let scoreSteps: ReturnType<typeof scoreSearchSteps> | null = null
let mealSteps: ReturnType<typeof mealPlanSteps> | null = null
let steps: ReturnType<typeof babyEfficiencySteps> | null = null
let progress: unknown = null
let sleepSteps: ReturnType<typeof sleepSimulationSteps> | null = null
let total = 0, iterations = 0
export function beginTask(kind: 'baby' | 'sleep' | 'score', request: BabyEfficiencyRequest | SleepSimulationRequest | ScoreRequest | SplitRequest | MealPlanRequest) {
  reviews=new ReviewBuffer(); queue=new ScoreWorkQueue(); helper=undefined; batch=undefined; scoreInput=undefined
  steps = null; sleepSteps = null; scoreSteps = null; mealSteps = null; splitSteps = null; progress = null
  if (kind === 'baby') {
    if ('splitOptions' in request) {
      splitSteps = splitSleepSteps(request)
      splitTotal = request.splitOptions.targets.length * 100 * (request.splitOptions.sleepType === 'all' ? 4 : 1)
      return
    }
    const baby = request as BabyEfficiencyRequest
    steps = babyEfficiencySteps(baby.options, (value) => { progress = value }, undefined, baby.checkpoint)
  } else if (kind === 'score') {
    if ('mode' in request && request.mode === 'meal') mealSteps = mealPlanSteps(request as MealPlanRequest)
    else {
      scoreInput=request as ScoreRequest
      scoreSteps=scoreSearchSteps(scoreInput,undefined,reviews)
    }
  } else {
    const sleep = request as SleepSimulationRequest
    sleepSteps = sleepSimulationSteps(sleep); total = sleep.iterations * sleep.powers.length; iterations = sleep.iterations
  }
}
export function nextTask(): string {
  try {
    if (splitSteps) {
      const next = splitSteps.next()
      return JSON.stringify(next.done ? { type: 'result', result: next.value } : { type: 'progress', completed: next.value.completed, total: splitTotal })
    }
    if (scoreSteps) {
      const next = scoreSteps.next()
      if (next.done) return JSON.stringify({ type: 'result', result: next.value })
      const state = next.value
      const work=queue.plan(state,scoreInput!,1)[0]
      if (work) batch=work
      return JSON.stringify({...scoreSearchProgress(state),__reviewBatch:work?JSON.stringify(work):undefined})
    }
    if (mealSteps) {
      const next = mealSteps.next()
      return JSON.stringify(next.done ? { type: 'result', result: next.value } : { type: 'progress', ...next.value })
    }
    if (steps) {
      const next = steps.next()
      return JSON.stringify(next.done ? { type: 'result', result: next.value } : { type: 'progress', progress })
    }
    if (sleepSteps) {
      const next = sleepSteps.next()
      return JSON.stringify(next.done ? { type: 'result', result: next.value } : { type: 'progress', completed: next.value.powerIndex * iterations + (next.value.session?.completed ?? 0), total })
    }
    return JSON.stringify({ type: 'error', message: '没有可运行的计算任务' })
  } catch (cause) {
    return JSON.stringify({ type: 'error', message: cause instanceof Error ? cause.message : '计算失败' })
  }
}
