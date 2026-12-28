import { createCalculationWorker } from './calculationWorker'
import { createMealPlanTask, createScorePlanTask } from '../../../core/src/composables/scorePlanTask'
import type { ScoreMessage, ScoreRequest } from '../../../core/src/calc/scorePlan'
import type { MealPlanMessage, MealPlanRequest } from '../../../core/src/calc/mealPlan'
const scoreWorker = () => new Worker(new URL('../calc/scorePlan.worker.ts', import.meta.url), { type: 'module' })
export function useScorePlan(currentInput: () => ScoreRequest) {
  return createScorePlanTask(notice => createCalculationWorker<ScoreRequest, ScoreMessage>('score',
    scoreWorker, notice), currentInput)
}

export function useMealPlan(currentInput: () => MealPlanRequest) {
  return createMealPlanTask(notice =>
    createCalculationWorker<MealPlanRequest, MealPlanMessage>('score', scoreWorker, notice), currentInput)
}
