import type { Ref } from 'vue'
import { BABY_EFFICIENCY_CHECKPOINT_VERSION, type BabyEfficiencyOptions, type BabyEfficiencyResult } from '../calc/babyEfficiency'
import { SPLIT_CHECKPOINT_VERSION, rescoreSplitResult, splitDrawOptions, type SplitOptions, type SplitResult, type SplitSleep } from '../calc/splitSleep'
import { usePlanningResultCache, type PlanningResultStorage } from './usePlanningResultCache'

export function useEncounterPlanningResult(options: Ref<BabyEfficiencyOptions>, busy: Ref<boolean>, storage: PlanningResultStorage) {
  return usePlanningResultCache<BabyEfficiencyOptions, BabyEfficiencyResult>(
    'encounter-completed-v1', BABY_EFFICIENCY_CHECKPOINT_VERSION, options, busy, storage,
    value => !!value?.options && Array.isArray(value.catch?.intervals) && Array.isArray(value.candy?.intervals) &&
      Number.isFinite(value.catch.value) && Number.isFinite(value.candy.value),
    { codec: { fits: value => value.catch.intervals.length + value.candy.intervals.length <= 1500 } },
  )
}

export function useSplitPlanningResult(options: Ref<SplitOptions>, busy: Ref<boolean>, storage: PlanningResultStorage) {
  return usePlanningResultCache<SplitOptions, SplitResult>(
    'split-completed-v1', SPLIT_CHECKPOINT_VERSION, options, busy, storage,
    value => Array.isArray(value?.options?.targets) && Array.isArray(value.candidates) &&
      Array.isArray(value.individual) && Array.isArray(value.maxima) && Array.isArray(value.metrics),
    {
      drawOptions: splitDrawOptions,
      rescore: rescoreSplitResult,
      codec: {
        // Skip unusually large requests before packing or serializing them.
        fits: value => value.candidates.length * (value.metrics.length + 2) <= 16_000,
        encode: packSplitResult,
        decode: unpackSplitResult,
      },
    },
  )
}

type PackedSplit = Omit<SplitResult, 'candidates'> & {
  sleeps: SplitSleep[]
  candidates: [number[], number[], number | null][]
}

function packSplitResult(result: SplitResult): PackedSplit {
  const sleeps: SplitSleep[] = []
  const indices = new Map<string, number>()
  const { candidates, ...rest } = result
  return { ...rest, sleeps, candidates: candidates.map(({ sleeps: entries, values, score }) => [
    entries.map(sleep => {
      const key = sleep.score + ':' + sleep.sleepType
      const known = indices.get(key)
      if (known !== undefined) return known
      const index = sleeps.push(sleep) - 1
      indices.set(key, index)
      return index
    }),
    values,
    score,
  ]) }
}

function unpackSplitResult(value: unknown): SplitResult {
  const { sleeps, candidates, ...rest } = value as PackedSplit
  return { ...rest, candidates: candidates.map(([indices, values, score]) => ({
    sleeps: indices.map(index => {
      if (!sleeps[index]) throw new Error('Invalid sleep cache')
      return sleeps[index]
    }),
    values,
    score,
  })) }
}
