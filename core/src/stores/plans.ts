
import clientDefaults from '../data/client-defaults.resource'
import { cloneData } from '../calc/dataClone'
import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import type { CandyRow } from '../calc/candyPlan'
import { migrateCandyStocks } from '../calc/candyPlan'
import type { CatchGoal } from '../calc/catch'
import { DEFAULT_BABY_EFFICIENCY, DEFAULT_COMPLETION_EFFICIENCY, normalizeBabyEfficiencyPokemonId, restoreEfficiencyOptions, validateBabyEfficiency, type BabyEfficiencyOptions, type EfficiencyPrecision } from '../calc/babyEfficiency'
import { DEFAULT_WHISTLE, normalizeWhistleOptions, type WhistleOptions } from '../calc/whistle'
import { loadMigratable, migrateStore } from './migration'
import { saveJson } from '../storage'
import { defaultSplitOptions, normalizeSplitOptions, type SplitOptions } from '../calc/splitSleep'
import type { CompletionEfficiencyOptions } from '../calc/completionEfficiency'
import { normalizeEncounterGoals, type EncounterGoal } from '../calc/encounterPlan'
import { migrateSleepStyleRefs, resolveSleepStyleRef, type SleepStyleRef } from '../calc/sleepStyleIdentity'
const stores_plans_config_clientDefaults = clientDefaults.modules.stores_plans


export type PlanCampTicketScope = 'sleep' | 'split' | 'encounter'

interface PlanState {
  snorlaxStrength: number
  sleepScore: number
  sleepPrecision: EfficiencyPrecision
  sleepType: '淺淺入夢' | '安然入睡' | '深深入眠' | '没有特征'
  campTicketOverrides?: Partial<Record<PlanCampTicketScope, boolean>>
  incense: boolean
  rank: string
  sleepdex: SleepStyleRef[]
  /** all：默认全选，sleepdexExcluded 里的是取消的。list：sleepdex 是手动记下的已发现。 */
  sleepdexMode: 'all' | 'list'
  sleepdexExcluded: SleepStyleRef[]
  rare: boolean
  shinyUp: boolean
  catchGoals: CatchGoal[]
  encounterGoals: EncounterGoal[]
  missions?: Record<string, Record<string, import('../calc/eventMissions').MissionProgress>>
  eventCandy?: Record<string, { used: Record<string,number>, budget: number | string }>
  candyRows: CandyRow[]
  candyStocks: Record<string, number>
  babyEfficiency: BabyEfficiencyOptions
  completionEfficiency: CompletionEfficiencyOptions
  whistle: WhistleOptions
  splitSleep: SplitOptions
}

const empty: PlanState = {
  snorlaxStrength: (stores_plans_config_clientDefaults["empty_snorlaxStrength"] as 0),
  sleepScore: (stores_plans_config_clientDefaults["empty_sleepScore"] as 100),
  sleepPrecision: (stores_plans_config_clientDefaults.empty_sleepPrecision as EfficiencyPrecision | undefined) ?? 'low',
  sleepType: (stores_plans_config_clientDefaults["empty_sleepType"] as "没有特征"),
  incense: (stores_plans_config_clientDefaults["empty_incense"] as false),
  rank: (stores_plans_config_clientDefaults["empty_rank"] as ""),
  sleepdex: cloneData(stores_plans_config_clientDefaults["empty_sleepdex"]),
  sleepdexMode: (stores_plans_config_clientDefaults["empty_sleepdexMode"] as "all"),
  sleepdexExcluded: cloneData(stores_plans_config_clientDefaults["empty_sleepdexExcluded"]),
  rare: (stores_plans_config_clientDefaults["empty_rare"] as true),
  shinyUp: (stores_plans_config_clientDefaults["empty_shinyUp"] as false),
  catchGoals: cloneData(stores_plans_config_clientDefaults["empty_catchGoals"]),
  encounterGoals: [],
  candyRows: cloneData(stores_plans_config_clientDefaults["empty_candyRows"]),
  candyStocks: cloneData(stores_plans_config_clientDefaults["empty_candyStocks"]),
  babyEfficiency: { ...DEFAULT_BABY_EFFICIENCY },
  completionEfficiency: { ...DEFAULT_COMPLETION_EFFICIENCY, selectionMode: 'sleepdex' },
  whistle: { ...DEFAULT_WHISTLE },
  splitSleep: defaultSplitOptions(),
}

export const usePlanStore = defineStore('plans', () => {
  const plan = ref<PlanState>({ ...empty, babyEfficiency: { ...DEFAULT_BABY_EFFICIENCY }, completionEfficiency: { ...DEFAULT_COMPLETION_EFFICIENCY, selectionMode: 'sleepdex' }, whistle: { ...DEFAULT_WHISTLE }, splitSleep: defaultSplitOptions() })
  const ready = ref(stores_plans_config_clientDefaults["readyInitial"])

  async function hydrate() {
    const original = await loadMigratable<Partial<PlanState> & { migrationVersion?: number, undiscoveredBoost?: boolean, undiscoveredPreference?: boolean }>('plans')
    if (original && (typeof original !== 'object' || Array.isArray(original) || (original.migrationVersion ?? 1) > 2)) throw new Error('Invalid plans')
    const { undiscoveredBoost: _legacyBoost, undiscoveredPreference: _legacyPreference, ...saved } = original ? cloneData(original) : {}
    const babyEfficiency = restoreEfficiencyOptions(DEFAULT_BABY_EFFICIENCY, saved.babyEfficiency)
    babyEfficiency.pokeId = normalizeBabyEfficiencyPokemonId(babyEfficiency.pokeId)
    const selectionMode = saved.completionEfficiency?.selectionMode === 'free' ? 'free' : 'sleepdex'
    const completionEfficiency: CompletionEfficiencyOptions = { ...restoreEfficiencyOptions(DEFAULT_COMPLETION_EFFICIENCY, saved.completionEfficiency), selectionMode }
    completionEfficiency.completionTarget = resolveSleepStyleRef(completionEfficiency.completionTarget) ?? completionEfficiency.completionTarget
    plan.value = {
      ...empty,
      ...saved,
      sleepPrecision: saved.sleepPrecision === 'medium' || saved.sleepPrecision === 'high' || saved.sleepPrecision === 'low' ? saved.sleepPrecision : empty.sleepPrecision,
      sleepdex: migrateSleepStyleRefs(saved.sleepdex),
      sleepdexMode: saved.sleepdexMode ?? ((saved.sleepdex?.length ?? 0) > 0 ? 'list' : 'all'),
      sleepdexExcluded: migrateSleepStyleRefs(saved.sleepdexExcluded),
      catchGoals: saved.catchGoals ?? [],
      encounterGoals: normalizeEncounterGoals(saved.encounterGoals),
      candyRows: saved.candyRows ?? [],
      candyStocks: migrateCandyStocks(saved.candyStocks ?? {}),
      whistle: normalizeWhistleOptions(saved.whistle),
      splitSleep: normalizeSplitOptions(saved.splitSleep),
      babyEfficiency: validateBabyEfficiency(babyEfficiency, false) ? { ...DEFAULT_BABY_EFFICIENCY } : babyEfficiency,
      completionEfficiency: validateBabyEfficiency(completionEfficiency, false) ? { ...DEFAULT_COMPLETION_EFFICIENCY, selectionMode } : completionEfficiency,
    }
    if (original && original.migrationVersion !== 2) {
      await migrateStore('plans', original, { ...plan.value, migrationVersion: 2 })
    }
    ready.value = true
  }

  let saving = Promise.resolve()
  watch(plan, (v) => {
    if (!ready.value) return
    const snapshot = cloneData({ ...v, migrationVersion: 2 })
    saving = saving.catch(() => {}).then(() => saveJson('plans', snapshot))
  }, { deep: true })

  function toggleStyle(ref: SleepStyleRef) {
    const key = resolveSleepStyleRef(ref)
    if (key == null) return
    if (plan.value.sleepdexMode === 'list') {
      const set = new Set(plan.value.sleepdex)
      if (set.has(key)) set.delete(key)
      else set.add(key)
      plan.value.sleepdex = [...set]
      return
    }
    const set = new Set(plan.value.sleepdexExcluded)
    if (set.has(key)) set.delete(key)
    else set.add(key)
    plan.value.sleepdexExcluded = [...set]
  }

  return { plan, ready, hydrate, toggleStyle }
})
