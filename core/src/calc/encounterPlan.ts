import { DEFAULT_BABY_EFFICIENCY, DEFAULT_COMPLETION_EFFICIENCY, BABY_POKEMON_IDS, restoreEfficiencyOptions, validateBabyEfficiency, type BabyEfficiencyOptions } from './babyEfficiency'
import type { CatchPurpose } from './catch'
import type { CompletionSelectionMode } from './completionEfficiency'
import { newUid } from './uid'
import { resolveSleepStyleRef } from './sleepStyleIdentity'

export interface EncounterGoal {
  id: string
  purpose: CatchPurpose
  selectionMode: CompletionSelectionMode
  options: BabyEfficiencyOptions
}

export function newEncounterGoal(purpose: CatchPurpose): EncounterGoal {
  return { id: newUid(), purpose, selectionMode: 'sleepdex', options: { ...(purpose === 'sleep' ? DEFAULT_COMPLETION_EFFICIENCY : DEFAULT_BABY_EFFICIENCY) } }
}

/** This preview has its own saved list; the three existing planners stay independent. */
export function normalizeEncounterGoals(saved: unknown): EncounterGoal[] {
  if (!Array.isArray(saved)) return []
  const ids = new Set<string>()
  return saved.flatMap((row): EncounterGoal[] => {
    if (!row || !['catch', 'candy', 'sleep'].includes(row.purpose) || !row.options) return []
    const defaults = row.purpose === 'sleep' ? DEFAULT_COMPLETION_EFFICIENCY : DEFAULT_BABY_EFFICIENCY
    const options = restoreEfficiencyOptions(defaults, row.options)
    if (row.purpose !== 'sleep') {
      delete options.completionTarget
      if (!BABY_POKEMON_IDS.includes(options.pokeId)) options.pokeId = DEFAULT_BABY_EFFICIENCY.pokeId
    }
    if (row.purpose === 'sleep') options.completionTarget = resolveSleepStyleRef(options.completionTarget) ?? options.completionTarget
    if (row.purpose !== 'sleep' || (options.completionStatistic !== 'expectation' && options.completionStatistic !== 'first-hit')) delete options.completionStatistic
    // Empty/unavailable style selections must remain editable rather than dropping the goal.
    const probe = { ...options, pokeId: DEFAULT_BABY_EFFICIENCY.pokeId }
    delete probe.completionTarget
    const safeOptions = validateBabyEfficiency(probe, false) ? { ...defaults, pokeId: options.pokeId, completionTarget: options.completionTarget } : options
    const id = typeof row.id === 'string' && row.id && !ids.has(row.id) ? row.id : newUid()
    ids.add(id)
    return [{ id, purpose: row.purpose, selectionMode: row.selectionMode === 'free' ? 'free' : 'sleepdex', options: safeOptions }]
  })
}
