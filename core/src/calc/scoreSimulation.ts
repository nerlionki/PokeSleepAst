import { selectionDraw, selectionSupply, consecutiveCoverage, coverageValue } from './scoreSelection'
import {menuSupply,supplyFactor,SupplyProjectionCache,type Outcome} from './scoreSupply'
import { gameParameter } from '../resources/gameParameters'
import { adjustedSkill, rewardModifiers, resetSkillModelState, takeSkillActivationBonus } from './skillModel'
import { itemById, itemHealEnergy, ITEM_ROLES } from './itemCatalog'
import { ingredientEnergyValue } from './activityIngredients'
import runtimeParameters from '../data/runtime-parameters.resource'
import ruleCatalogs from '../data/rule-catalogs.resource'
import ruleParameters from '../data/rule-parameters.resource'
import extracted0 from '../data/client-defaults.resource'
import { cloneData } from './dataClone'
import { activityBerrySettings, activityValues, snapshotActivity, activityRecipeCategories, assertActivitySupported, hasSkillRateBoostActivity, type ActivityValues } from './activities'
import type { BoxPokemon, ProduceInput } from '../types'
import { RECIPES, pokeById } from './data'
import { berryUnitEnergy } from './berry'
import { mealRecover, sleepRecoveredEnergy } from './energy'
import { energyMultiplier, instantInterval } from './helpSpeed'
import { exEffects } from './exEffects'
import { berriesPerHelp, findingChance, selectedIngredientDrops } from './ingredients'
import { addIngredient as add, recipeById } from './catalogIds'
import { resolveMemberSkill } from './mew'
import { effectiveSkillLevel, unlockedSubskills } from './member'
import { skillMaxFor } from './mainSkills'
import { natureStatFactor, withEffectiveNature } from './natureLabels'
import { ribbonBonus, stagesLeft } from './ribbon'
import { carryLimit, teamHelpingBonus } from './timeline'
import { FULL_INVENTORY_SKILL_HELPS, skillStorageLimit } from './specialty'
import { allocateIngredients, canCookRecipe, mealEnergy, recipeLevelOf, recipeEnergy, takeRecipeIngredients } from './cook'
import { cookingPotCapacity } from './cookingSkillState'
import { teamRestrictionError } from './teamRestrictions'
import { scoreSkill, scoreSkillRoles, type ScoreActor } from './scoreSkills'
import { createMealSupply, DAY_MINUTES, type MealSupplyOptions, type MealSupplyResult } from './mealSupply'
import { previousMealWindow, scoreMealMinute, scoreBounds, scoreCandidates, scoreSleeps, seededRandom, validateScoreOptions,
  type ScoreAction, type ScorePolicy, type ScoreRequest, type ScoreSegment, type ScoreTrace, type SleepSession } from './scorePlan'
const scoreSimulation_config_extracted0 = extracted0.modules.scoreSimulation
const scoreSimulation_simulateScore_runtimeParameters = runtimeParameters.modules.scoreSimulation.simulateScore.values
const scoreSimulation_simulateScore_ruleParameters = ruleParameters.modules.scoreSimulation.simulateScore
const scoreSimulation_config_ruleCatalogs = ruleCatalogs.modules.scoreSimulation
const scoreSimulation_sellFor_ruleParameters = ruleParameters.modules.scoreSimulation.sellFor
const scoreSimulation_creditFood_ruleParameters = ruleParameters.modules.scoreSimulation.creditFood
const scoreSimulation_help_ruleParameters = ruleParameters.modules.scoreSimulation.help
const scoreSimulation_release_runtimeParameters = runtimeParameters.modules.scoreSimulation.release.values
const scoreSimulation_release_ruleParameters = ruleParameters.modules.scoreSimulation.release
const scoreSimulation_settle_runtimeParameters = runtimeParameters.modules.scoreSimulation.settle.values
const scoreSimulation_settle_ruleParameters = ruleParameters.modules.scoreSimulation.settle
const scoreSimulation_cook_runtimeParameters = runtimeParameters.modules.scoreSimulation.cook.values
const scoreSimulation_cook_ruleParameters = ruleParameters.modules.scoreSimulation.cook
// The official v3.3.0 update confirms the throttle. The 24h window and 30/45
// thresholds come from community observations; 0.5 is the approved model factor.
// https://www.pokemonsleep.net/en/news/333730373237363430383636323236313737/
// https://www.reddit.com/r/PokemonSleep/comments/1xtk5u0/for_those_who_dont_know_there_is_a_soft_skill/
// https://www.reddit.com/r/PokemonSleep/comments/1rk5z1c/a_skill_trigger_study/
export const SCORE_SKILL_DECAY = ruleParameters.modules.scoreSimulation.skillDecay ?? {
  windowMinutes: 1440, normalThreshold: 30, boostedThreshold: 45, probabilityMultiplier: 0.5,
}

export class ScoreSkillReleaseHistory {
  private readonly times: number[] = []
  private expired = 0

  snapshot() { return { times:this.times.slice(),expired:this.expired } }
  restore(saved:ReturnType<ScoreSkillReleaseHistory['snapshot']>) {
    this.times.splice(0,this.times.length,...saved.times)
    this.expired=saved.expired
  }
  get total() { return this.times.length }

  record(minute: number) { this.times.push(minute) }

  multiplier(minute: number, threshold: number, decay: number) {
    if (decay >= 1) return 1
    const cutoff = minute - SCORE_SKILL_DECAY.windowMinutes
    while (this.expired < this.times.length && this.times[this.expired]! <= cutoff) this.expired++
    return this.times.length - this.expired >= threshold ? decay : 1
  }
}


interface Actor extends ScoreActor {
  activity: ActivityValues
  pokemon: BoxPokemon, input: ProduceInput, poke: NonNullable<ReturnType<typeof pokeById>>
  subs: string[], carry: number, drops: { id: number, amount: number }[], ingredientRate: number, berryCount: number
  extraIngredient: number, fixedDrops: [string,number][], storageLimit: number
  ribbonSpeed: number, islandSpeed: number, favoredBerry: boolean
  intervals: Map<number, Map<number, number>>
  unit: number, next: number, decay: number, heldBerries: number, heldCount: number, heldFood: Record<string, number>, stock: number
  rollbackGap?: boolean, failures: number, syncHelps: number, pity: number, fullSkillHelps: number, hours: number, dailyHours: number[], exp: number
}
export const SCORE_ASSUMPTIONS = cloneData(scoreSimulation_config_extracted0.SCORE_ASSUMPTIONS)
const sumBag = (bag: Record<string, number>) => Object.values(bag).reduce((a, b) => a + b, 0)
const foodEnergy = (name: string) => ingredientEnergyValue(name) ?? 0

/** 始终按事件顺序推进，成员状态以 UID 保存。结束边界不领取携带物。 */
type DayStats = Pick<Actor, 'intervals' | 'extraIngredient' | 'fixedDrops' | 'islandSpeed' | 'favoredBerry' | 'activity' | 'rate' | 'skillLevel' | 'unit' | 'carry' | 'berryCount'>
function simulationSetup(request: ScoreRequest, scheduled: boolean) {
  const o = request.options
  const source = snapshotActivity(request.settings, 'week')
  const bounds = scoreBounds(o)
  const settings = activityBerrySettings(source,source.activity,bounds.start)
  const invalid = validateScoreOptions(o,settings,scheduled)
  if (invalid) throw new Error(invalid)
  const sessions = scoreSleeps(o, settings)
  const sessionsStarting = new Map(sessions.map(session => [session.start, session]))
  const sessionsWaking = new Map(sessions.map(session => [session.end, session]))
  const sessionsSettling = new Map<number, SleepSession[]>()
  for (const session of sessions) {
    if (!sessionsSettling.has(session.settle)) sessionsSettling.set(session.settle, [])
    sessionsSettling.get(session.settle)!.push(session)
  }
  const mealMinutes = o.meals.map(scoreMealMinute)
  return { source,settings,bounds,sessions,sessionsStarting,sessionsWaking,sessionsSettling,mealMinutes }
}
interface BranchPoint { minute: number, group: number }

interface ScoreCache {
  compact?: boolean
  projections?: SupplyProjectionCache
  roster?: WeakMap<ScorePolicy, Actor[]>
  branchStats?: { attempts:number, hits:number, savedMinutes:number, copies:number, copyMs:number, now:()=>number }
  setup?: ReturnType<typeof simulationSetup>
  schedule?: number[]
  // Retain only the most recent immutable menu across successive seeds.
  menu?: { key: string, meals: {time:number,recipe:typeof RECIPES[number]}[],
    reserves: Map<number,Map<string,number>> }
  prefixes?: Map<string,unknown>
  prefixSources?: Set<ScorePolicy>
  supplyFactors?:Map<string,{rows:Outcome[],peak:Record<string,number>,mean:Record<string,number>}>
  prefixHits?: number
  branchPoints?: WeakMap<ScorePolicy,BranchPoint[]>
  branchHits?: number
  recipeOrder: WeakMap<ActivityValues, {recipe: typeof RECIPES[number], energy: number}[]>
  supported: Set<string>
  berries: Map<string,string[]>
  boosted: Map<number,boolean>
  teamDependent?: boolean
  activities: Map<string, ActivityValues>
  templates?: Map<string, Actor>
  bases?: Map<string, { rate: number, skillLevel: number, berryCount: number }>
  roles: Map<string, ReturnType<typeof scoreSkillRoles>>
  days: Map<string, Map<string, DayStats>>
}

// Scope derived data to a single immutable input. No actor inventory,
// counters, recovery or random state is shared between seeds.
function simulationCache(): ScoreCache {
  return { recipeOrder: new WeakMap(), supported: new Set(), berries: new Map(), boosted: new Map(), activities: new Map(), roles: new Map(), days: new Map() }
}

export function createMealSimulator(request: ScoreRequest, policy: ScorePolicy, meal: MealSupplyOptions) {
  const cache = simulationCache()
  cache.roster = new WeakMap()
  return (seed: number) => simulateScore(request, policy, seed, 1, false, undefined, meal, cache).mealSupply!
}

export function createScoreSimulator(request: ScoreRequest, shareMorning=false, now?:()=>number, compact=false) {
  const cache = simulationCache()
  if (now) cache.branchStats={attempts:0,hits:0,savedMinutes:0,copies:0,copyMs:0,now}
  if (shareMorning) cache.prefixes=new Map()
  if (compact) {
    cache.compact=true
    cache.roster=new WeakMap()
  }
  const simulate = (policy: ScorePolicy, seed: number, rollback = 1, record = true, decay?: number) =>
    simulateScore(request, policy, seed, rollback, record, decay, undefined, cache)
  return Object.assign(simulate,{
    track:(sources:ScorePolicy[])=>{ cache.prefixSources=new Set(sources) },
    // Only group policies with identical future-dependent reserves, actors
    // and controller settings. Rotations may diverge after a common prefix.
    branches:(pool:ScorePolicy[])=>{
      if (!shareMorning) return
      cache.prefixes=new Map()
      cache.branchPoints=new WeakMap()
      const groups=new Map<string,ScorePolicy[]>()
      for(const p of pool) {
        if (!p.rotation) continue
        const uids=[...new Set(Object.values(p.rotation).flat())].sort()
        const signature=JSON.stringify([{...p,rotation:undefined,responsive:undefined,responsiveFrom:undefined},uids])
        const group=groups.get(signature)??[]
        group.push(p);groups.set(signature,group)
      }
      const {start,end}=scoreBounds(request.options)
      let id=0
      // Partition by each day's decisions. At a split all children share
      // the state immediately before 04:00, including the pending night.
      let active=[...groups.values()].filter(group=>group.length>1)
      for(let day=Math.floor((start-240)/1440)*1440+240; day<end && active.length; day+=1440){
        const next:ScorePolicy[][]=[]
        for(const group of active){
          const children=new Map<string,ScorePolicy[]>()
          for(const p of group){
            const changes=Object.entries(p.rotation!).filter(([t])=>+t>=day && +t<day+1440)
            const from=p.responsive ? p.responsiveFrom??start : end
            const key=JSON.stringify([changes,from<day+1440 ? Math.max(day,from) : null])
            const child=children.get(key)??[]
            child.push(p)
            children.set(key,child)
          }
          if(children.size>1 && day>start){
            const point={minute:day,group:id++}
            for(const p of group){
              const path=cache.branchPoints.get(p)??[]
              path.push(point)
              cache.branchPoints.set(p,path)
            }
          }
          for(const child of children.values()) if(child.length>1) next.push(child)
        }
        active=next
      }
    },
    branchStats:()=>{
      const stats=cache.branchStats
      if(!stats)return
      const {attempts,hits,savedMinutes,copies,copyMs}=stats
      return {attempts,hits,savedMinutes,copies,copyMs}
    },
    branchHits:()=>cache.branchHits??0,
    prefixHits:()=>cache.prefixHits??0,
    clearPrefixes:()=>{cache.prefixes=undefined;cache.branchPoints=undefined}})

}

export function simulateScore(request: ScoreRequest, policy: ScorePolicy, seed: number, rollback = 1, record = true,
  skillDecayMultiplier: number = SCORE_SKILL_DECAY.probabilityMultiplier, meal?: MealSupplyOptions, cache?: ScoreCache): ScoreTrace & { mealSupply?: MealSupplyResult } {
  const { options: o } = request
  // Only internal search samples use compact traces. Recorded seed zero
  // and all public/default simulations retain the full accounting.
  const compact=cache?.compact && !record && !meal
  const setup = cache?.setup ?? simulationSetup(request,!meal)
  if (cache) cache.setup = setup
  // rotate() replaces the activity context. Keep those references seed-local.
  const sourceSettings = { ...setup.source }
  let settings = { ...setup.settings }
  const { start, end } = setup.bounds
  const random = seededRandom(seed)
  // A search fixes the island, overrides, catalog and activity start date.
  // Mirrored skills still need the effective skill name in the lookup key.
  const teamDependent = cache?.teamDependent ?? (!!cache && settings.activity.catalog.activities.some(event =>
    [event, ...(event.phases ?? [])].some(phase => phase.rules.some(rule => !!rule.conditions?.teamPokemonIdsAny?.length))))
  if (cache) cache.teamDependent = teamDependent
  let activityTeam = teamDependent ? (settings.activity.teamPokemonIds ?? []).join(',') : ''
  const resetMinute = gameParameter(1001, 240)
  function effectsAt(minute: number, poke?: Actor['poke'], mainSkill = poke?.mainSkill) {
    const key = Math.floor((minute - resetMinute) / DAY_MINUTES) + '/' + (poke?.id ?? '') + '/' + (mainSkill ?? '') + '/' + activityTeam
    const cached = cache?.activities.get(key)
    if (cached) return cached
    const target = poke && mainSkill != null && mainSkill !== poke.mainSkill ? { ...poke, mainSkill } : poke
    const effects = activityValues(sourceSettings.activity, settings.island, target, minute)
    cache?.activities.set(key, effects)
    return effects
  }
  const templates = cache?.templates ?? new Map<string, Actor>()
  if (!cache?.templates) for (const original of scoreCandidates(request.box).candidates) {
    const pokemon = withEffectiveNature(original)
    const poke = pokeById(pokemon.pokeId)!
    const selected = resolveMemberSkill(poke, pokemon)
    const subs = unlockedSubskills(pokemon.level, pokemon.subskills)
    const ex = exEffects(settings, poke.berry, poke.specialty)
    const ribbon = ribbonBonus(pokemon.tune?.ribbonHours ?? 0, stagesLeft(poke.id))
    const input: ProduceInput = { ...pokemon, ribbonHours: pokemon.tune?.ribbonHours ?? 0 }
    const drops = selectedIngredientDrops(poke.ingredients, pokemon.ingredientSlots, pokemon.level)
    templates.set(pokemon.uid, { activity: effectsAt(start, poke), uid: pokemon.uid, pokemon, input, poke, subs, pokeId: poke.id, berry: poke.berry, skillId: selected.id, skill: selected.name,
      extraIngredient: ex.ingredientExtra, fixedDrops: [], storageLimit: skillStorageLimit(poke.specialty),
      ribbonSpeed: ribbon.speedCut, islandSpeed: ex.speed, favoredBerry: settings.berries.includes(poke.berry),
      intervals: new Map(),
      skillLevel: Math.min(skillMaxFor(selected.name), effectiveSkillLevel(pokemon.level, pokemon.skillLevel, pokemon.subskills, selected.name) + ex.skillLevels),
      rate: selected.rate * natureStatFactor(pokemon.nature, 'skill') * (1 + (subs.includes('skillS') ? scoreSimulation_simulateScore_ruleParameters.findingS : 0) + (subs.includes('skillM') ? scoreSimulation_simulateScore_ruleParameters.findingM : 0)) * ex.skillMultiplier,
      energy: (scoreSimulation_simulateScore_runtimeParameters.p003 as 100), factor: natureStatFactor(pokemon.nature, 'energy'), disguise: o.initialDisguise[pokemon.uid] ?? true, stockpile: 0,
      firstFood: drops.length ? String(drops[0]!.id) : '', drops, ingredientRate: Math.min(1, findingChance(poke.ingredientRate, pokemon.nature, 'ingredient',
        subs.includes('ingS'), subs.includes('ingM'), scoreSimulation_simulateScore_ruleParameters.findingS, scoreSimulation_simulateScore_ruleParameters.findingM)),
      carry: carryLimit(poke.carry, subs, settings.goodCamp, 'preset', ribbon.carry, ex.carryExtra + effectsAt(start, poke).carryCapacityBonus, effectsAt(start, poke).carryCapacityMultiplier), berryCount: berriesPerHelp(poke.specialty, subs, ruleParameters.modules.scoreSimulation.berryCount.berryS),
      unit: berryUnitEnergy(poke.berry, pokemon.level, settings.areaBonus, ex.berryMultiplier), next: Infinity, decay: start,
      heldBerries: 0, heldCount: 0, heldFood: {}, stock: 0, failures: 0, syncHelps: 0, fullSkillHelps: 0,
      pity: scoreSimulation_config_ruleCatalogs.simulateScoreList1.values.includes(poke.specialty) ? Math.ceil(scoreSimulation_simulateScore_ruleParameters.skillSpecialistPitySeconds / poke.interval) : scoreSimulation_simulateScore_ruleParameters.otherPityHelps,
      hours: 0, dailyHours: Array((scoreSimulation_simulateScore_runtimeParameters.p004 as 7)).fill(0), exp: 0 })
  }
  const actors = cache ? new Map<string, Actor>() : templates
  if (cache) {
    cache.templates = templates
    // Only capped-crit substitution and the five-self-healers fallback can
    // draw outside a policy's rosters. Preserve full Box order for those cases.
    let roster=cache.roster?.get(policy)
    if (!roster) {
      const needed = new Set([...policy.day,...policy.sleep,...policy.settle,...policy.dayAlternates ?? [],
        ...policy.foodTeamByMeal ?? [],...policy.sleepAfterCollect ?? [],...Object.values(policy.rotation ?? {})].flat())
      let healers = 0, external = false
      if (policy.dayAlternates) for (const uid of needed) {
        const m = templates.get(uid)
        if (!m) continue
        const role = cache.roles.get(uid) ?? scoreSkillRoles(m.skill,m.pokeId)
        cache.roles.set(uid,role)
        if (role.selfHeal) healers++
        if (role.crit || healers >= 5) { external = true; break }
      }
      roster=[]
      for (const [uid,m] of templates) if (external || needed.has(uid)) roster.push(m)
      cache.roster?.set(policy,roster)
    }
    for (const m of roster) {
      actors.set(m.uid, { ...m, heldFood: {}, dailyHours: compact ? m.dailyHours : [...m.dailyHours] })
    }
  }
  const bases = cache?.bases ?? new Map([...templates].map(([uid, m]) => [uid, {
    rate: m.rate / exEffects(settings, m.berry, m.poke.specialty).skillMultiplier,
    skillLevel: effectiveSkillLevel(m.pokemon.level, m.pokemon.skillLevel, m.pokemon.subskills, m.skill),
    berryCount: m.berryCount,
  }]))
  if (cache) cache.bases = bases
  const warnings = new Set<string>()
  const actions: ScoreAction[] = []
  const segments: ScoreSegment[] = []
  const bag = { ...o.bag }, received: Record<string, number> = {}, consumed: Record<string, number> = {}, sold: Record<string, number> = {}
  const supply = meal && createMealSupply(bag, scoreSimulation_creditFood_ruleParameters.bagCapacity, meal)
  const items: Record<number, ScoreTrace['juice']> = {}
  const stock = (id: number) => items[id] ??= { initial: 0, received: 0, used: 0, lost: 0, remain: 0 }
  const juice = items[ITEM_ROLES.berryJuice] = { initial: o.initialJuice, received: 0, used: 0, lost: 0, remain: o.initialJuice }
  const pillowId = ITEM_ROLES.energyPillow
  const pillowEffect = pillowId == null ? undefined : itemById(pillowId)?.useEffect
  if (pillowEffect) {
    const count = o.initialPillows ?? 0
    items[pillowId] = { initial: count, received: 0, used: 0, lost: 0, remain: count }
  }
  let berry = 0, zoneEnergy = 0, skill = 0, cooking = 0, zone = o.initialZone / 100, extraPot = o.initialPot, crit = o.initialCrit / 100
  let active: Actor[] = [], currentKey = '', lastRotation = start, currentMinute = start, depth = 0
  let activeHelping = teamHelpingBonus([], settings.helpingBonus)
  let usedRecoveryAt = -1
  let restingHealer: { healer: Actor, original: Actor[], substitute: Actor, full: boolean } | undefined
  let fiveSelfHealFallback: { source: string, team: Actor[], healer: Actor } | undefined
  const roles = new Map<Actor, ReturnType<typeof scoreSkillRoles>>()
  for (const [uid, actor] of actors) {
    const role = cache?.roles.get(uid) ?? scoreSkillRoles(actor.skill, actor.pokeId)
    cache?.roles.set(uid, role)
    roles.set(actor, role)
  }
  const selfHealProcs = new Set<Actor>()
  const skillReleases = new ScoreSkillReleaseHistory()
  let releaseThreshold = SCORE_SKILL_DECAY.normalThreshold
  let suppressedSkillRolls = 0
  let decayApplied = false, rollbackSensitive = false
  const { sessions, sessionsStarting, sessionsWaking, sessionsSettling, mealMinutes } = setup
  const lookahead = policy.lookaheadNodes ?? 1
  const sleepProducers = new Map<SleepSession, Set<Actor>>()
  const mealClock = (minute: number) => minute % 1440 < 240 ? minute % 1440 + 1440 : minute % 1440
  const carry = o.carryMeals && !supply
  const offset = request.timezoneOffsetMinutes ?? (carry ? new Date().getTimezoneOffset() : 0)
  const pending: { slot: number, start: number, end: number }[] = []
  function nextMealIndex(minute:number) {
    const clock=mealClock(minute)
    for(let i=0;i<mealMinutes.length;i++)if(mealMinutes[i]!>=clock)return i
    return 0
  }
  const settled = new Set<SleepSession>()
  const dayScores = new Map<number, number>()
  const configuredRecipe = (minute: number) => {
    if (policy.weeklyRecipes) {
      const slot = nextMealIndex(minute)
      const day = Math.floor((minute - 240) / 1440) + Number(mealClock(minute) > mealMinutes[2]!)
      const id = policy.weeklyRecipes[day * 1440 + mealMinutes[slot]!]
      return id == null ? undefined : recipeById(id)
    }
    if (!policy.mealRecipeIds) return recipeById(policy.recipeId)
    return recipeById(policy.mealRecipeIds[nextMealIndex(minute)])
  }
  let targetRecipe = configuredRecipe(start)
  let recipeCategories: readonly string[] = [o.category]
  const cookedByDay: Record<number, Record<number, number>> = {}
  const note = (action: ScoreAction) => { if (record) actions.push(action) }
  // Arrays selected from a policy are immutable. Actor objects still belong
  // to this seed, and all substitutions create a new roster array.
  const chosenTeams=new Map<string[],Actor[]>()
  const bonuses=new WeakMap<readonly Actor[],number>()
  const keys=new WeakMap<readonly Actor[],string>()
  function helpingOf(team:readonly Actor[]) {
    const prior=bonuses.get(team)
    if (prior!=null) return prior
    const n=teamHelpingBonus(team.map(a=>a.pokemon),settings.helpingBonus)
    bonuses.set(team,n)
    return n
  }
  const select = (uids: string[]) => {
    const prior=chosenTeams.get(uids)
    if (prior) return prior
    if (uids.length > (scoreSimulation_simulateScore_runtimeParameters.p005 as 5) || new Set(uids).size !== uids.length) throw new Error('规划队伍存在重复个体或超过 5 只')
    const members = uids.map(uid => actors.get(uid))
    if (members.some(m => !m)) throw new Error('规划队伍包含无效个体')
    const valid = members as Actor[]
    const error = teamRestrictionError(valid.map(m => m.pokemon))
    if (error) throw new Error(error)
    chosenTeams.set(uids,valid)
    return valid
  }
  const interval = (m: Actor, team = active, energy = m.energy) => {
    const helping = team === active ? activeHelping : helpingOf(team)
    let byEnergy = m.intervals.get(helping)
    if (!byEnergy) m.intervals.set(helping, byEnergy = new Map())
    const multiplier = energyMultiplier(energy)
    let result = byEnergy.get(multiplier)
    if (result === undefined) {
      result = instantInterval(m.poke.interval, m.pokemon.level, m.pokemon.nature, m.subs, helping, energy, settings.goodCamp,
        settings.island, m.favoredBerry, m.ribbonSpeed, m.islandSpeed) / 60 * m.activity.helpIntervalMultiplier
      byEnergy.set(multiplier, result)
    }
    return result
  }
  function checkActivity(domain: 'production' | 'cooking', minute: number) {
    const key = domain + '/' + Math.floor((minute-resetMinute)/DAY_MINUTES) + '/' + activityTeam
    if (cache?.supported.has(key)) return
    assertActivitySupported(settings.activity,domain,minute,settings.island)
    cache?.supported.add(key)
  }
  function refreshActivities(minute: number) {
    checkActivity('production',minute)
    const globalActivity = effectsAt(minute)
    recipeCategories = activityRecipeCategories(globalActivity, o.category)
    const configured = configuredRecipe(minute)
    targetRecipe = configured && recipeCategories.some(category => category === configured.category) ? configured : undefined
    const intervals = new Map<string, number>()
    for (const [uid, m] of actors) if (Number.isFinite(m.next) && m.next > minute) intervals.set(uid, interval(m))
    const statsKey = minute + '/' + activityTeam
    const stats = cache?.days.get(statsKey) ?? new Map<string, DayStats>()
    cache?.days.set(statsKey, stats)
    // Always derive from the user's berries so an expired event does not remain favored.
    const berries = cache?.berries.get(statsKey)
    settings = berries ? { ...sourceSettings, berries } : activityBerrySettings(sourceSettings, sourceSettings.activity, minute)
    if (!berries) cache?.berries.set(statsKey,settings.berries)
    for (const [uid, m] of actors) {
      const before = intervals.get(uid)!
      // Shared only for this request, activity context, day and individual.
      // The inner keys still distinguish team bonuses and energy tiers.
      const cached = stats.get(uid)
      if (cached) Object.assign(m, cached)
      else {
        m.intervals = new Map()
        const base = bases.get(uid)!
        const ex = exEffects(settings, m.berry, m.poke.specialty)
        m.islandSpeed = ex.speed
        m.favoredBerry = settings.berries.includes(m.berry)
        m.activity = effectsAt(minute, m.poke)
        m.extraIngredient = ex.ingredientExtra
        m.fixedDrops = Object.entries(m.activity.fixedIngredientDrops)
        const adjusted = adjustedSkill(base.rate, base.skillLevel, skillMaxFor(m.skill), ex, m.activity)
        m.rate = adjusted.rate
        m.skillLevel = adjusted.level
        m.unit = berryUnitEnergy(m.berry, m.pokemon.level, settings.areaBonus, ex.berryMultiplier) * m.activity.berryEnergyMultiplier
        m.carry = carryLimit(m.poke.carry, m.subs, settings.goodCamp, 'preset', ribbonBonus(m.input.ribbonHours ?? 0, stagesLeft(m.pokeId)).carry, ex.carryExtra + m.activity.carryCapacityBonus, m.activity.carryCapacityMultiplier)
        m.berryCount = base.berryCount + m.activity.berryCountBonus
        if (cache) stats.set(uid, { intervals: m.intervals, extraIngredient: m.extraIngredient, fixedDrops: m.fixedDrops, islandSpeed: m.islandSpeed, favoredBerry: m.favoredBerry, activity: m.activity,
          rate: m.rate, skillLevel: m.skillLevel, unit: m.unit, carry: m.carry, berryCount: m.berryCount })
      }
      if (Number.isFinite(m.next) && m.next > minute) m.next = minute + (m.next - minute) * interval(m) / before
    }
    const boosted = cache?.boosted.get(minute) ?? hasSkillRateBoostActivity(settings.activity, settings.island, minute)
    cache?.boosted.set(minute,boosted)
    releaseThreshold = boosted ? SCORE_SKILL_DECAY.boostedThreshold : SCORE_SKILL_DECAY.normalThreshold
  }
  const creditBerries = (m: Actor, count: number) => {
    const base = count * m.unit
    berry += base
    if (m.poke.berryType === '超能') zoneEnergy += base * zone
  }
  // An alternative meal may use surplus ingredients without spending tomorrow's breakfast.
  const rolling = !!(policy.mealFallback || policy.rollingReserve)
  const menuKey = rolling && policy.mealRecipeIds && cache && !teamDependent
    ? JSON.stringify([policy.weeklyRecipes,policy.mealRecipeIds,policy.reserveMeals]) : undefined
  const prior = menuKey && cache?.menu?.key===menuKey ? cache.menu : undefined
  const plannedMeals: { time: number, recipe: typeof RECIPES[number] }[] = prior?.meals ?? []
  if (rolling && policy.mealRecipeIds && !prior) {
    if (menuKey && cache) cache.menu={key:menuKey,meals:plannedMeals,reserves:new Map()}
    for (let day = Math.floor((start - 240) / 1440) * 1440; day < end; day += 1440) {
      for (const meal of mealMinutes) {
        const time = day + meal
        if (time < start || time >= end) continue
        const recipe = configuredRecipe(time)
        if (!recipe) continue
        const activity = effectsAt(time)
        if (activityRecipeCategories(activity, o.category).includes(recipe.category)) plannedMeals.push({ time, recipe })
      }
    }
  }
  const computeReserve = (name: string, includeCurrent: boolean) => {
    if (!policy.mealRecipeIds) return (targetRecipe?.ingredients.find(i => String(i.id) === name)?.count ?? 0) * policy.reserveMeals
    if (rolling) {
      const limit = Math.max(includeCurrent ? 1 : 0, policy.reserveMeals)
      let total = 0, planned = 0
      for (const { time, recipe } of plannedMeals) {
        if (planned >= limit) break
        if (time < currentMinute || (!includeCurrent && time === currentMinute)) continue
        total += recipe.ingredients.find(i => String(i.id) === name)?.count ?? 0
        planned++
      }
      return total
    }
    return mealMinutes.reduce((total, meal) => {
      const time = Math.floor((currentMinute - 240) / 1440) * 1440 + meal
      if (time < currentMinute || !includeCurrent && time === currentMinute || time >= end) return total
      return total + (configuredRecipe(time)?.ingredients.find(ingredient => String(ingredient.id) === name)?.count ?? 0)
    }, 0)
  }
  // Reserve demand changes only when a meal boundary is crossed.
  const reserveMaps = [new Map<string,number>(),new Map<string,number>()]
  const menuReserves = menuKey ? cache?.menu?.reserves : undefined
  let lastBoundary = -1
  function reserve(name: string, includeCurrent = true) {
    if (!policy.mealRecipeIds) return computeReserve(name,includeCurrent)
    const clock = mealClock(currentMinute)
    const boundary = Math.floor((currentMinute-240)/1440)*8 +
      Number(clock > mealMinutes[0]!) + Number(clock > mealMinutes[1]!) + Number(clock > mealMinutes[2]!) +
      (mealMinutes.includes(clock) ? 4 : 0)
    if (boundary !== lastBoundary) {
      for (let i=0;i<2;i++) {
        if (menuReserves) {
          const key=boundary*2+i
          const entries=menuReserves.get(key) ?? new Map<string,number>()
          menuReserves.set(key,entries)
          reserveMaps[i]=entries
        } else reserveMaps[i]!.clear()
      }
      lastBoundary = boundary
    }
    const entries = reserveMaps[Number(includeCurrent)]!
    let n = entries.get(name)
    if (n === undefined) { n = computeReserve(name,includeCurrent); entries.set(name,n) }
    return n
  }
  let bagCount = sumBag(bag)
  function sellFor(inventory: Record<string, number>, amount: number, inventoryCount = sumBag(inventory)) {
    let shortage = Math.max(0, inventoryCount + amount - scoreSimulation_sellFor_ruleParameters.bagCapacity)
    const sales: Record<string, number> = {}
    if (!shortage) return sales
    const names = Object.keys(inventory).sort((a, b) => foodEnergy(a) - foodEnergy(b))
    for (const protectReserve of [true, false]) {
      for (const name of names) {
        const free = Math.max(0, (inventory[name] ?? 0) - (protectReserve ? reserve(name) : 0))
        const count = Math.min(shortage, free)
        if (!count) continue
        inventory[name]! -= count
        shortage -= count
        add(sales, name, count)
        if (!shortage) return sales
      }
    }
    return sales
  }
  function creditFood(name: string, amount: number, uid: string, natural = true) {
    amount = Math.max(0, Math.floor(amount))
    if (!amount) return
    if (supply) { supply.credit(name, amount, uid, currentMinute - start, natural); return }
    // 调用仅发生在可操作节点；先卖出，再接收，单批大于上限时分批处理。
    for (let left = amount; left > 0;) {
      const part = Math.min(scoreSimulation_creditFood_ruleParameters.bagCapacity, left)
      if (bagCount + part > scoreSimulation_sellFor_ruleParameters.bagCapacity) {
        const sales = sellFor(bag, part, bagCount)
        if (!compact) for (const [food, count] of Object.entries(sales)) add(sold, food, count)
        const soldCount = sumBag(sales)
        bagCount -= soldCount
        if (record && soldCount) note({ minute: currentMinute, kind: 'sell', text: `卖出 ${soldCount} 个食材腾出空间`, foods: sales })
      }
      bagCount += part
      add(bag, name, part)
      if (!compact) add(received, name, part)
      left -= part
    }
  }
  function skillRollMultiplier() {
    const multiplier = skillReleases.multiplier(currentMinute, releaseThreshold, skillDecayMultiplier)
    if (multiplier < 1) decayApplied = true
    return multiplier
  }
  function help(m: Actor, extra = false) {
    const full = m.heldBerries + m.heldCount >= m.carry
    const canRollSkill = !full || m.fullSkillHelps < FULL_INVENTORY_SKILL_HELPS
    if (!extra && full) {
      creditBerries(m, m.berryCount)
      m.fullSkillHelps = Math.min(FULL_INVENTORY_SKILL_HELPS, m.fullSkillHelps + 1)
    }
    else if (m.drops.length && random() < m.ingredientRate) {
      const drop = m.drops[Math.floor(random() * m.drops.length)]!
      const bonus = !extra && m.extraIngredient ? 1 + Number(m.extraIngredient > 1 && random() < scoreSimulation_help_ruleParameters.fractionalExExtraChance) : 0
      const count = extra ? drop.amount : Math.min(drop.amount + bonus + m.activity.ingredientCountBonus, Math.max(0, m.carry - m.heldBerries - m.heldCount))
      if (extra) creditFood(String(drop.id), count, m.uid, false); else {
        add(m.heldFood, drop.id, count)
        m.heldCount += count
        for (const [name, bonus] of m.fixedDrops) {
          const received = Math.min(bonus, Math.max(0, m.carry - m.heldBerries - m.heldCount))
          add(m.heldFood, name, received)
          m.heldCount += received
        }
      }
    } else if (extra) creditBerries(m, m.berryCount)
    else m.heldBerries += m.berryCount
    if (!extra && canRollSkill && m.stock < m.storageLimit) {
      m.syncHelps++
      const pity = m.failures + m.syncHelps >= m.pity
      // A larger rollback can only lower the failure counter. The first
      // observable divergence requires pity before the next natural trigger.
      if (pity && m.rollbackGap) rollbackSensitive = true
      const multiplier = pity ? 1 : skillRollMultiplier()
      if (multiplier < 1) suppressedSkillRolls++
      if (pity || random() < m.rate * multiplier) {
        m.stock++; m.failures = 0; m.syncHelps = 0; m.rollbackGap = false
        if (roles.get(m)?.selfHeal) selfHealProcs.add(m)
      }
    }
  }
  function release(m: Actor) {
    if (depth > (scoreSimulation_release_runtimeParameters.p001 as 8)) { warnings.add('技能连锁截断'); return }
    depth++
    const previous = record ? new Map(active.map(a => [a.uid, a.energy])) : undefined
    if (record) note({ minute: currentMinute, kind: 'skill', text: `${m.pokemon.name || m.poke.name}发动${m.skill}`, members: [m.uid] })
    scoreSkill(m, active, {
      random,
      modifiers: skillName => {
        const effects = effectsAt(currentMinute, m.poke, skillName)
        return rewardModifiers(effects)
      },
      heal: (target, amount) => { const a = target as Actor; a.energy = Math.min(scoreSimulation_release_ruleParameters.energyCap, a.energy + amount); a.decay = currentMinute },
      charge: amount => { skill += amount * (1 + settings.areaBonus) * m.activity.skillStrengthMultiplier },
      berries: (target, amount) => creditBerries(target as Actor, amount), ingredient: (name, amount) => creditFood(name, amount, m.uid, false),
      helps: (target, count, only) => {
        const a = target as Actor
        if (only) { for (let i = 0; i < count; i++) if (random() < a.rate) { release(a); break } }
        else for (let i = 0; i < count; i++) help(a, true)
      },
      pot: amount => { extraPot = Math.min(scoreSimulation_release_ruleParameters.extraPotCap, extraPot + amount) }, crit: amount => { crit = Math.min(scoreSimulation_release_ruleParameters.skillCritCap, crit + amount) },
      zone: amount => { zone = Math.min(scoreSimulation_release_ruleParameters.berryZoneCap, zone + amount) },
      giveItem: (id, amount) => {
        const item = itemById(id), held = stock(id)
        const accepted = Math.max(0, Math.min(amount, (item?.maxHeld ?? Infinity) - held.remain))
        held.remain += accepted; held.received += accepted; held.lost += amount - accepted
      },
      warning: text => warnings.add(text),
    })
    if (previous) {
      const changed = active.filter(a => Math.abs(a.energy - previous.get(a.uid)!) > (scoreSimulation_release_runtimeParameters.p003 as 0.01))
      if (changed.length) note({ minute: currentMinute, kind: 'energy', text: `活力：${changed.map(a => `${a.pokemon.name || a.poke.name} ${previous.get(a.uid)!.toFixed(1)}→${a.energy.toFixed(1)}`).join('；')}`, members: changed.map(a => a.uid) })
    }
    depth--
  }
  function releaseStock(members: readonly Actor[]) {
    for (const m of members) {
      const stock = m.stock
      const bonus = m.activationBonus
      m.stock = 0
      for (let i = 0; i < stock; i++) {
        skillReleases.record(currentMinute)
        release(m)
      }
      if (bonus && takeSkillActivationBonus(m, stock > 0)) release(m)
    }
  }
  function collect(members: readonly Actor[], beforeRotation = false) {
    if (!members.length) return
    if (beforeRotation) releaseStock(members)
    const food: Record<string, number> | undefined = record ? {} : undefined
    let fruits = 0
    for (const m of members) {
      fruits += m.heldBerries; creditBerries(m, m.heldBerries); m.heldBerries = 0
      if (m.heldCount) {
        for (const name in m.heldFood) {
          const count=m.heldFood[name]!
          if (food) add(food,name,count)
          creditFood(name,count,m.uid)
        }
        m.heldCount = 0
        m.heldFood = {}
      }
      m.fullSkillHelps = 0
      if (!beforeRotation) {
        m.failures = Math.min(m.pity - 1, m.failures + m.syncHelps); m.syncHelps = 0
      }
    }
    if (food) note({ minute: currentMinute, kind: 'collect', text: `收取树果 ${fruits} 颗、食材 ${sumBag(food)} 个`, members: members.map(m => m.uid), foods: food })
    if (!beforeRotation) releaseStock(members)
  }
  const teamKey = (team: readonly Actor[]) => {
    const prior=keys.get(team)
    if (prior) return prior
    const id=JSON.stringify(team.map(m=>m.uid).sort())
    keys.set(team,id)
    return id
  }
  const dailySwaps = new Map<number, number>()
  const switchLimit = Math.min(o.maxSwaps ?? Infinity, policy.switchCap ?? Infinity)
  const fixed = new Set(o.fixed)
  let reliefUsed=false
  function rotate(team: Actor[], purpose: string) {
    if (fixed.size && [...fixed].some(uid => !team.some(m => m.uid === uid))) {
      // Healer rest and capped-crit substitutions are optional. Fall back
      // to the unmodified legal roster rather than removing a pinned member.
      team = select(sleep ? policy.sleep[sleep.slot]! : policy.day[0]!)
      if ([...fixed].some(uid => !team.some(m => m.uid === uid))) throw new Error('固定成员不可用，请重新选择')
    }
    const key = teamKey(team)
    if (key === currentKey) return false
    const day = Math.floor((currentMinute - 240) / 1440)
    const swaps = dailySwaps.get(day) ?? 0
    if (active.length) {
      if (swaps >= switchLimit || currentMinute - lastRotation < (o.minStay ?? 0)) return false
      dailySwaps.set(day, swaps + 1)
    }
    const leaving = active.filter(member => !team.includes(member))
    const entering = team.filter(member => !active.includes(member))
    const energyBefore = record && active.length ? Object.fromEntries(active.map(member => [member.uid, member.energy])) : undefined
    const reason = active.length && entering.some(member => roles.get(member)?.teamHeal) ? '换入奶妈'
      : leaving.some(member => roles.get(member)?.teamHeal) ? '换下奶妈'
        : crit >= scoreSimulation_release_ruleParameters.skillCritCap && leaving.some(member => roles.get(member)?.crit) ? '料理暴击加成已满' : undefined
    if (active.length) {
      collect(leaving.filter(m => m.stock || m.heldBerries || m.heldCount || m.activationBonus === 'collection'), true)
      segments[segments.length - 1]!.end = currentMinute
      for (const m of new Set([...active, ...team])) {
        m.stock = 0
        m.failures = Math.max(0, m.failures + m.syncHelps - rollback)
        m.rollbackGap = m.failures > 0
        m.syncHelps = 0
      }
    }
    sourceSettings.activity = { ...sourceSettings.activity, teamPokemonIds: team.map(m => m.pokeId) }
    settings.activity = sourceSettings.activity
    if (teamDependent) activityTeam = team.map(m => m.pokeId).join(',')
    for (const m of team) if (!active.includes(m)) { m.next = currentMinute; m.decay = currentMinute }
    if (policy.relief && !sleep && team === select(policy.day[1]!)) reliefUsed=true
    active = team; currentKey = key
    activeHelping = helpingOf(active)
    for (const m of active) if (m.next <= currentMinute) m.next = currentMinute + interval(m)
    segments.push({ start: currentMinute, end, members: compact ? [] : team.map(m => m.uid), purpose })
    if (record) note({ minute: currentMinute, kind: 'team', text: `上场：${purpose}`, members: team.map(m => m.uid), reason, energyBefore })
    return true
  }
  function estimatedProduction(m: Actor, minutes: number, team: Actor[], energy = m.energy) {
    return minutes / interval(m, team, energy) * (m.berryCount * m.unit * (1 - m.ingredientRate) +
      m.ingredientRate * Math.max(0, ...m.drops.map(drop => drop.amount * foodEnergy(String(drop.id)))))
  }
  function estimatedTeamProduction(team: Actor[], minutes: number, recoveryMinutes = minutes, collectionMinutes = o.collectMinutes) {
    const recovery = new Map<Actor, number>()
    const multiplier = skillRollMultiplier()
    for (const m of team.filter(actor => roles.get(actor)?.teamHeal)) {
      const sampleTeam = team.map(actor => ({ ...actor }))
      const healer = sampleTeam[team.indexOf(m)]!
      const storage = skillStorageLimit(m.poke.specialty) * Math.ceil(minutes / collectionMinutes)
      const triggers = Math.min(storage, m.rate * multiplier * minutes / interval(m, team))
      scoreSkill(healer, sampleTeam, {
        random: () => 0.5,
        heal(target, amount) {
          const actor = team.find(member => member.uid === target.uid)!
          recovery.set(actor, (recovery.get(actor) ?? 0) + amount * triggers * m.activity.skillHealingMultiplier)
        },
        charge() {}, berries() {}, ingredient() {}, helps() {}, pot() {}, crit() {}, zone() {}, giveItem() {}, warning() {},
      })
    }
    return team.reduce((sum, m) => {
      const energy = Math.min(scoreSimulation_release_ruleParameters.energyCap, m.energy + (recovery.get(m) ?? 0))
      return sum + estimatedProduction(m, minutes, team) +
        estimatedProduction(m, recoveryMinutes, team, energy) - estimatedProduction(m, recoveryMinutes, team)
    }, 0)
  }
  const legalTeam = (members: Actor[]) => !teamRestrictionError(members.map(m => m.pokemon))
  function replaceCappedCrit(team: Actor[], preferred: Actor[]) {
    if (crit < scoreSimulation_release_ruleParameters.skillCritCap - Number.EPSILON) return team
    const updated = [...team]
    const candidates = [...new Set([...preferred, ...actors.values()])]
    for (const m of team.filter(member => roles.get(member)?.crit && !roles.get(member)?.teamHeal)) {
      const position = updated.indexOf(m)
      const substitute = candidates.find(member => !updated.includes(member) && !roles.get(member)?.crit &&
        legalTeam(updated.map((actor, index) => index === position ? member : actor)))
      if (substitute) updated[position] = substitute
    }
    return updated
  }
  // Re-evaluate one production slot at a collection boundary. Keep support roles
  // and compare only legal replacements from the plan's own day/night rosters.
  function adaptDay(team: Actor[], minutes: number) {
    if (!policy.adaptiveDay || !team.length || minutes <= 0) return team
    const candidates = new Set([...policy.day, ...(policy.dayAlternates ?? []), ...policy.sleep].flatMap(select))
    const deficits = new Map<number, number>()
    for (const i of targetRecipe?.ingredients ?? []) {
      const available = (bag[i.id] ?? 0) + active.reduce((n, m) => n + (m.heldFood[i.id] ?? 0), 0)
      deficits.set(i.id, Math.max(0, Math.max(i.count, reserve(String(i.id))) - available))
    }
    const value = (m: Actor) => {
      const helps = minutes / interval(m, team)
      // Repeated slots compete for one deficit, even on an AAA producer.
      const income = new Map<number,number>()
      for (const drop of m.drops) if (deficits.has(drop.id)) {
        income.set(drop.id,(income.get(drop.id) ?? 0) + helps * m.ingredientRate * drop.amount / m.drops.length)
      }
      let food = 0
      for (const [id,n] of income) food += Math.min(deficits.get(id)!,n) * foodEnergy(String(id))
      return helps * m.berryCount * m.unit * (1 - m.ingredientRate) + food
    }
    const activity = effectsAt(currentMinute)
    const pot = cookingPotCapacity(settings.potSize + activity.potCapacityBonus, Math.floor((currentMinute - 240) / 1440) === 6,
      settings.goodCamp, extraPot, activity.potSizeMultiplier)
    const flexible = (m: Actor) => {
      const role = roles.get(m)!
      return !role.teamHeal && (!role.pot || !!(policy.planMeals && targetRecipe && pot >= targetRecipe.pot)) && !role.crit
    }
    const outgoing = team.filter(m => !fixed.has(m.uid) && flexible(m)).sort((a, b) => value(a) - value(b))[0]
    if (!outgoing) return team
    let best = value(outgoing)
    let chosen = team
    for (const m of candidates) {
      if (team.includes(m) || !flexible(m)) continue
      const score = value(m)
      if (score <= best) continue
      const swap = team.map(a => a === outgoing ? m : a)
      if (legalTeam(swap)) { best = score; chosen = swap }
    }
    return chosen
  }
  // Revisit the planned roster only on actual daytime collection nodes.
  // Use observed stock, live energy and bonuses. Sleep transitions, hard
  // limits and fixed members still pass through the regular rotate gate.
  function respond(planned:Actor[]) {
    const minutes=Math.min(end-currentMinute,o.collectMinutes)
    const a=effectsAt(currentMinute)
    const pot=cookingPotCapacity(settings.potSize+a.potCapacityBonus,Math.floor((currentMinute-240)/1440)===6,
      settings.goodCamp,extraPot,a.potSizeMultiplier)
    const dish=targetRecipe??rankedRecipes(a).find(x=>x.recipe.pot<=pot)?.recipe
    const value=dish?recipeEnergy(dish,settings,a.recipeEnergyModifiers)*(1+settings.areaBonus):0
    function score(team:Actor[]) {
      let gain=estimatedTeamProduction(team,minutes)
      for (const item of dish?.ingredients??[]) {
        const gap=Math.max(item.count,reserve(String(item.id)))-(bag[item.id]??0)
        if (gap<=0) continue
        let supply=0
        for (const m of team) for (const drop of m.drops) if (drop.id===item.id)
          supply+=minutes/interval(m,team)*m.ingredientRate*drop.amount/m.drops.length
        gain+=value*Math.min(gap,supply)/(dish!.ingredients.length*item.count)
      }
      // A filled pot/crit bonus has no marginal value until cooking.
      for (const m of team) {
        const role=roles.get(m)!
        if (!dish || !(role.pot && pot<dish.pot || role.crit && crit<scoreSimulation_release_ruleParameters.skillCritCap)) continue
        // Marginal support for ranking rosters only. Never roll the live RNG
        // or credit a hypothetical skill to the inventory or meal planner.
        const chance=1-Math.pow(1-Math.min(1,m.rate*skillRollMultiplier()),minutes/interval(m,team))
        const sample=team.map(actor=>({...actor}))
        scoreSkill(sample[team.indexOf(m)]!,sample,{
          random:()=>0.5, heal(){}, charge(){}, berries(){}, ingredient(){}, helps(){}, zone(){}, giveItem(){}, warning(){},
          pot(amount){
            const expanded=cookingPotCapacity(settings.potSize+a.potCapacityBonus,Math.floor((currentMinute-240)/1440)===6,
              settings.goodCamp,Math.min(scoreSimulation_release_ruleParameters.extraPotCap,extraPot+amount),a.potSizeMultiplier)
            gain+=chance*value*Math.max(0,Math.min(expanded,dish.pot)-pot)/dish.pot
          },
          crit(amount){
            gain+=chance*value*Math.max(0,Math.min(amount,scoreSimulation_release_ruleParameters.skillCritCap-crit))
          },
        })
      }
      return gain
    }
    let best=planned, top=score(best)
    for (const team of [active,...policy.day.map(select)]) {
      const gain=score(team)
      if (gain>top || gain===top && team===active) {best=team;top=gain}
    }
    return best
  }
  // This comparison only chooses the roster. It never modifies the bag,
  // forecasts a future menu or advances the simulation's random stream.
  function reliefTeam(relief:NonNullable<ScorePolicy['relief']>) {
    const main=select(policy.day[0]!)
    const dish=targetRecipe
    if (!dish || canCookRecipe(dish,bag,Infinity)) return main
    const clock=mealClock(currentMinute)
    const meal=mealMinutes.find(t=>t>=clock)
    if (meal==null || meal===clock || currentMinute+meal-clock>=end) return main
    const nextCollect=o.collectMinutes-(currentMinute-start)%o.collectMinutes
    const horizon=meal-clock
    const stay=nextCollect+Math.max(0,Math.ceil(((o.minStay??0)-nextCollect)/o.collectMinutes))*o.collectMinutes
    const sleepIn=(sessions.find(s=>s.start>currentMinute)?.start??end)-currentMinute
    if (nextCollect>horizon || stay>=sleepIn || currentMinute+stay>=end) return main
    const alternate=select(policy.day[1]!)
    const switching=active.length>0 && currentKey!==teamKey(alternate)
    const day=Math.floor((currentMinute-240)/1440)
    const remaining=switchLimit-(dailySwaps.get(day)??0)
    // Keep a legal way back. Starting the week on relief costs no switch.
    if (remaining < (switching ? 2 : 1) || (switching && currentMinute-lastRotation<(o.minStay??0))) return main
    const a=effectsAt(currentMinute)
    const pot=cookingPotCapacity(settings.potSize+a.potCapacityBonus,Math.floor((currentMinute-240)/1440)===6,
      settings.goodCamp,extraPot,a.potSizeMultiplier)
    if (dish.pot>pot) return main
    // Limit to consecutive, feasible target meals before the next sleep.
    // A collected pot bonus is spendable once. Re-evaluate after any change.
    const windows:number[]=[]
    for (const time of mealMinutes) {
      const ahead=time-clock
      if (ahead<horizon) continue
      if (ahead>=sleepIn || currentMinute+ahead>=end || configuredRecipe(currentMinute+ahead)?.id!==dish.id) break
      if (windows.length && dish.pot>cookingPotCapacity(settings.potSize+a.potCapacityBonus,day===6,
        settings.goodCamp,0,a.potSizeMultiplier)) break
      windows.push(nextCollect+Math.floor((ahead-nextCollect)/o.collectMinutes)*o.collectMinutes)
    }
    if (!windows.length) return main
    const producer=alternate.find(m=>m.uid===relief.uid)!
    const draw=selectionDraw(producer.pokeId,producer.skill,producer.skillId,producer.skillLevel,
      rewardModifiers(effectsAt(currentMinute,producer.poke,producer.skill)).ingredient)
    if (!draw.some(row=>dish.ingredients.some(x=>row.food[x.id] && (bag[x.id]??0)<x.count*windows.length))) return main
    function projected(team:Actor[],duration:number,food:Record<string,number>) {
      for (const m of team) {
        if (!m.drops.length) continue
        const hits=duration/interval(m,team)*m.ingredientRate
        const bonus=m.extraIngredient>1 ? 1+scoreSimulation_help_ruleParameters.fractionalExExtraChance : Number(!!m.extraIngredient)
        for(const drop of m.drops) add(food,String(drop.id),hits/m.drops.length*(drop.amount+bonus+m.activity.ingredientCountBonus))
        for(const [id,count] of m.fixedDrops) add(food,id,hits*count)
      }
      return food
    }
    const plain=[{food:{},p:1}]
    const normal=consecutiveCoverage(dish.ingredients,bag,windows.map(t=>projected(main,t,{})),plain)
    if (normal.complete>=windows.length) return main
    const expected=windows.map(minutes=>{
      const food=projected(alternate,Math.min(minutes,stay),{})
      return minutes>stay ? projected(main,minutes-stay,food) : food
    })
    const batch=selectionSupply(draw,nextCollect/interval(producer,alternate),
      producer.rate*skillRollMultiplier(),producer.storageLimit)
    const improved=consecutiveCoverage(dish.ingredients,bag,expected,batch)
    const fallback=rankedRecipes(a).find(r=>r.recipe.id!==dish.id && canCookRecipe(r.recipe,bag,pot))?.energy??0
    const value=Math.max(0,recipeEnergy(dish,settings,a.recipeEnergyModifiers)-fallback)*
      (1+settings.areaBonus)*a.cookingEnergyMultiplier
    const cookingGain=coverageValue(improved,value)-coverageValue(normal,value)
    if (cookingGain<=0) return main
    // Charge the work abandoned by outgoing members, plus the direct skill
    // production displaced during this stay. Hard caps are enforced by rotate.
    function cost(team:Actor[]) {
      let lost=0
      for (const m of active) if (!team.includes(m)) {
        const progress=Math.max(0,interval(m)-(m.next-currentMinute))
        lost+=estimatedProduction(m,progress,active)
      }
      const berry=team.reduce((total,m)=>total+stay/interval(m,team)*m.berryCount*m.unit*(1-m.ingredientRate),0)
      return lost-berry
    }
    // An incoming helper starts a fresh cycle. Charge the unfinished
    // fraction on return, including the actual favourite-berry multiplier.
    const cycle=interval(producer,alternate)
    const progress=active.includes(producer) ? Math.max(0,cycle-(producer.next-currentMinute)) : 0
    const returnLoss=estimatedProduction(producer,(progress+stay)%cycle,alternate)
    const extraCost=cost(alternate)-cost(main)+returnLoss+relief.lostSkillPerDay*stay/1440
    return cookingGain>extraCost ? alternate : main
  }
  function daytime() {
    if (policy.relief) return reliefTeam(policy.relief)
    const stockedForMeals = (inventory: Record<string, number>) => mealMinutes.every(time =>
      configuredRecipe(Math.floor((currentMinute - 240) / 1440) * 1440 + time)?.ingredients
        .every(ingredient => (inventory[ingredient.id] ?? 0) >= reserve(String(ingredient.id))) ?? true)
    let stocked = policy.day.length === 1 || (policy.mealRecipeIds ? stockedForMeals(bag)
      : !targetRecipe || canCookRecipe(targetRecipe, bag, Infinity, Math.max(1, policy.reserveMeals)))
    if (stocked && policy.day.length > 1 && policy.mealRecipeIds) {
      const planned = policy.day[0]!
      const projected = { ...bag }
      for (const member of active) if (!planned.includes(member.uid)) {
        for (const [name, count] of Object.entries(member.heldFood)) {
          sellFor(projected, count)
          add(projected, name, count)
        }
      }
      stocked = stockedForMeals(projected)
    }
    if (policy.foodWindow && policy.day.length > 1) {
      const clock = mealClock(currentMinute)
      stocked = clock < policy.foodWindow[0] || clock >= policy.foodWindow[1]
    }
    const preferred = select(stocked ? policy.day[0]! : policy.foodTeamByMeal?.[nextMealIndex(currentMinute)] ?? policy.day[1]!)
    if (!policy.dayAlternates) return preferred
    const cap = scoreSimulation_release_ruleParameters.energyCap
    const low = 80
    const nextSleepStart = sessions.find(session => session.start > currentMinute)?.start ?? end
    const decisionInterval = Math.ceil(policy.rotateMinutes / o.collectMinutes) * o.collectMinutes
    const minutes = Math.min(decisionInterval * lookahead, nextSleepStart - currentMinute, end - currentMinute)
    const alternatives = select(policy.dayAlternates[stocked ? 0 : 1]!)
    const team = adaptDay(replaceCappedCrit(preferred, alternatives), minutes)
    if (fixed.size && [...fixed].some(uid => !team.some(m => m.uid === uid))) return preferred
    const healer = team.find(m => roles.get(m)?.teamHeal)
    if (!healer && team.length === 5 && team.every(m => roles.get(m)?.selfHeal)) {
      const key = teamKey(team)
      if (fiveSelfHealFallback?.source === key && active.includes(fiveSelfHealFallback.healer)) {
        const fallback = fiveSelfHealFallback
        if (fallback.team.some(m => m !== fallback.healer && m.energy < cap) ||
            estimatedTeamProduction(fallback.team, minutes) >= estimatedTeamProduction(team, minutes)) return fallback.team
        fiveSelfHealFallback = undefined
        selfHealProcs.clear()
        return team
      }
      const needsRecovery = team.filter(m => active.includes(m) && m.energy <= low && !selfHealProcs.has(m))
      if (needsRecovery.length) {
        const replaceable = needsRecovery.length === team.length ? team : team.filter(m => !needsRecovery.includes(m))
        const best = [...actors.values()].filter(m => !team.includes(m) && roles.get(m)?.teamHeal)
          .flatMap(member => replaceable.map(out => ({
            healer: member, team: team.map(m => m === out ? member : m),
          }))).filter(candidate => legalTeam(candidate.team))
          .map(candidate => ({ ...candidate, value: estimatedTeamProduction(candidate.team, minutes) }))
          .sort((a, b) => b.value - a.value)[0]
        if (best) {
          fiveSelfHealFallback = { source: key, team: best.team, healer: best.healer }
          return best.team
        }
      }
    }
    fiveSelfHealFallback = undefined
    if (!policy.allowHealerRest || !healer || team.length !== 5) return team
    const others = team.filter(m => m !== healer)
    if (restingHealer) {
      const rest = restingHealer
      const newcomers = others.filter(m => !rest.original.includes(m))
      const critical = rest.original.filter(m => others.includes(m) && m.energy <= low)
      const forceReturn = rest.full && newcomers.some(m => m.energy < cap)
      const replacementTeam = [...others, rest.substitute]
      if (healer === rest.healer && !forceReturn && legalTeam(replacementTeam) && !others.includes(rest.substitute)) {
        if (!critical.length) return replacementTeam
        const target = critical[0]!
        if (critical.length === 1 && active.includes(target)) {
          const replaceScore = estimatedTeamProduction(replacementTeam, minutes)
          const healerScore = estimatedTeamProduction(team, minutes)
          const initial = estimatedProduction(target, minutes, replacementTeam)
          const available = [
            ...(o.useJuice && juice.remain > 0 ? [ITEM_ROLES.berryJuice] : []),
            ...(o.usePillows && pillowEffect && stock(pillowId).remain > 0 ? [pillowId] : []),
          ]
          const best = available.map(id => {
            const energy = itemHealEnergy(itemById(id)!.useEffect!, target.energy, target.factor)
            const score = replaceScore + estimatedProduction(target, minutes, replacementTeam, energy) - initial
            return { id, energy, score }
          }).filter(option => option.energy > low && option.score > healerScore)
            .sort((a, b) => b.score - a.score || a.energy - b.energy)[0]
          if (best) {
            useRecoveryItem(target, best.id)
            return replacementTeam
          }
        }
      }
      restingHealer = undefined
      return team
    }
    const full = others.every(m => m.energy >= cap)
    const mixedRecovery = others.some(m => m.factor < 1) && others.some(m => m.factor >= 1)
    if ((!full && !mixedRecovery) || others.some(m => m.energy <= low)) return team
    const keep = estimatedTeamProduction(team, minutes)
    const replacement = alternatives.filter(m => !team.includes(m) && legalTeam([...others, m]))
      .map(m => ({ member: m, value: estimatedTeamProduction([...others, m], minutes) }))
      .sort((a, b) => b.value - a.value).find(candidate => candidate.value > keep)?.member
    if (!replacement) return team
    restingHealer = { healer, original: others, substitute: replacement, full }
    return [...others, replacement]
  }
  function useRecoveryItem(member: Actor, id: number) {
    const item = itemById(id)!
    const held = stock(id)
    const energy = itemHealEnergy(item.useEffect!, member.energy, member.factor)
    if (held.remain <= 0 || energy <= member.energy) return
    const recovered = energy - member.energy
    member.energy = energy
    member.decay = currentMinute
    held.remain--
    held.used++
    usedRecoveryAt = currentMinute
    note({ minute: currentMinute, kind: id === ITEM_ROLES.berryJuice ? 'juice' : 'item', text: item.name,
      itemId: id, energyRecovered: recovered, members: [member.uid] })
  }
  function settle(session: SleepSession, afterEnd = false) {
    if (settled.has(session)) return
    settled.add(session)
    const score = Math.max(0, Math.min(session.score, (gameParameter(1005, scoreSimulation_settle_runtimeParameters.p001) as 100) - (dayScores.get(session.day) ?? 0)))
    dayScores.set(session.day, (dayScores.get(session.day) ?? 0) + score)
    const team = Number.isFinite(switchLimit) || o.minStay ? active :
      select(o.device ? policy.settle[session.slot]! : policy.sleep[session.slot]!)
    const bonuses = team.filter(m => m.subs.includes('energyRecover')).length
    const expBonus = 1 + team.filter(m => m.subs.includes('sleepExp')).length * scoreSimulation_settle_ruleParameters.sleepExpBonus
    for (const m of team) {
      m.energy = sleepRecoveredEnergy(m.energy, score, m.input, settings.incense, bonuses)
      m.decay = currentMinute
      if (!compact) m.exp += score * expBonus * natureStatFactor(m.pokemon.nature, 'exp') * effectsAt(session.start, m.poke).sleepExpMultiplier
    }
    const sleepTeam = [...(sleepProducers.get(session) ?? select(policy.sleep[session.slot]!))]
    for (const m of actors.values()) resetSkillModelState(m, 'sleepResearch')
    for (const m of sleepTeam) resetSkillModelState(m, 'sleepStart')
    for (const m of actors.values()) if (!team.includes(m) && !sleepTeam.includes(m) && !active.includes(m)) {
      m.energy = sleepRecoveredEnergy(m.energy, Math.ceil(score * scoreSimulation_settle_ruleParameters.inactiveRecoveryShare), m.input, settings.incense, 0)
    }
    note({ minute: session.settle, kind: 'settle', text: `${afterEnd ? '周期外' : ''}睡眠研究结算 ${score} 分；经验与活力分配给结算队`, members: team.map(m => m.uid) })
  }
  // The active recipe categories and bonuses are fixed per activity context.
  // Stable sorting preserves the catalog tie break. Pot and bag are per meal.
  function rankedRecipes(activity: ActivityValues) {
    const hit = cache?.recipeOrder.get(activity)
    if (hit) return hit
    const categories = activityRecipeCategories(activity,o.category)
    const ranked = RECIPES.filter(r => !r.mix && categories.includes(r.category))
      .map(recipe => ({ recipe,energy: recipeEnergy(recipe,settings,activity.recipeEnergyModifiers) }))
      .sort((a,b) => b.energy-a.energy)
    cache?.recipeOrder.set(activity,ranked)
    return ranked
  }
  // Compare two consecutive meals using only stock already collected. Expansion
  // is consumed on cooking, while the crit bonus survives only on a miss.
  function planPair(now: ActivityValues, sunday: boolean, pot: number, later: number, canDefer: boolean) {
    const next = effectsAt(later)
    const nextSunday = Math.floor((later - 240) / 1440) === 6
    const nextPot = (extra: number) => cookingPotCapacity(settings.potSize + next.potCapacityBonus,
      nextSunday, settings.goodCamp, extra, next.potSizeMultiplier)
    const chance = (a: ActivityValues, sun: boolean, bonus: number) => Math.min(1,
      (sun ? scoreSimulation_cook_ruleParameters.sundayCritChance : scoreSimulation_cook_ruleParameters.normalCritChance) + bonus + a.cookingCritBonus)
    const factor = (a: ActivityValues, sun: boolean, bonus: number) => a.cookingEnergyMultiplier *
      (1 + chance(a, sun, bonus) * ((sun ? scoreSimulation_cook_ruleParameters.sundayCritMultiplier :
        scoreSimulation_cook_ruleParameters.normalCritMultiplier) * a.cookingCritMultiplier - 1))
    const hit = chance(now, sunday, crit)
    const after = hit * factor(next, nextSunday, 0) + (1 - hit) * factor(next, nextSunday, crit)
    const expanded = nextPot(extraPot)
    const future = rankedRecipes(next).filter(row => canCookRecipe(row.recipe,bag,expanded))
    const capacity = nextPot(0)
    const available = activityRecipeCategories(now, o.category)
    let best = canDefer && future.length ? future[0]!.energy * factor(next, nextSunday, crit) : 0
    let chosen: typeof RECIPES[number] | undefined
    let keep: typeof RECIPES[number] | undefined
    for (const recipe of RECIPES) {
      if (recipe.mix || !available.includes(recipe.category) || !canCookRecipe(recipe, bag, pot)) continue
      const { remain } = takeRecipeIngredients(recipe, bag)
      const following = future.find(row => canCookRecipe(row.recipe, remain, capacity))
      const score = recipeEnergy(recipe, settings, now.recipeEnergyModifiers) * factor(now, sunday, crit) + (following?.energy ?? 0) * after
      if (score > best) { best = score; chosen = recipe; keep = following?.recipe }
    }
    return { chosen, keep, defer: !chosen && best > 0 }
  }
  // Re-plan after each collection from observed stock. No speculative
  // production. A pending meal is an opportunity now, never a future credit.
  function rollingChoice(canDefer:boolean) {
    const high = o.precision==='high'
    const times = [currentMinute]
    for (let day = Math.floor((currentMinute-240)/1440); day*1440+240<end && times.length<(high?4:3); day++) {
      for (const offset of mealMinutes) {
        const t=day*1440+offset
        if (t<=currentMinute || t>=end || sessions.some(s=>t>=s.start && t<s.end && !s.collect)) continue
        times.push(t)
        if (times.length===(high?4:3)) break
      }
    }
    const rules = scoreSimulation_cook_ruleParameters
    // Forecast natural deliveries to the next meal. Skills already collected
    // are in bag. Neither future skill rolls nor responsive choices are known.
    const factors:Outcome[][]=[]
    const highSupply:Record<string,number>={}, expected:Record<string,number>={}
    const future=times[1]
    // Preserve the inventory-only baseline for fixed menus. Extend it
    // only across an actual scheduled change before the next meal.
    const responsiveNow=policy.responsive && currentMinute>=(policy.responsiveFrom??start)
    const day=Math.floor((currentMinute-240)/1440)
    const until=Math.min(future??currentMinute,(day+1)*1440+239)
    const upcoming=policy.rotation && Object.keys(policy.rotation).some(t=>+t>currentMinute && +t<=until)
    if (future && (policy.jointMeals || responsiveNow || upcoming) && (policy.collectMode??'all')==='all') {
      const table:NonNullable<ScoreCache['supplyFactors']>=cache ? cache.supplyFactors??=new Map():new Map()
      const known:Record<string,number>={}
      const pendingRolls=new Map<Actor,{next:number,rolls:number,initial:boolean}>()
      for(const m of active)pendingRolls.set(m,{next:m.next,rolls:0,initial:true})
      function deliver(m:Actor) {
        const state=pendingRolls.get(m)!
        const room=state.initial?Math.max(0,m.carry-m.heldBerries-m.heldCount):m.carry
        if(state.initial)for(const id in m.heldFood)add(known,id,m.heldFood[id]!)
        state.initial=false
        const rolls=state.rolls
        state.rolls=0
        if(!rolls || !room || !m.drops.length || !m.ingredientRate)return
        const key=JSON.stringify([m.uid,rolls,room,m.berryCount,m.extraIngredient,m.activity.ingredientCountBonus,m.fixedDrops])
        let factor=table.get(key)
        if(!factor){
          const rows=supplyFactor(m,rolls,scoreSimulation_help_ruleParameters.fractionalExExtraChance,room)
          const peak:Record<string,number>={},mean:Record<string,number>={}
          for(const row of rows)for(const id in row.food){
            peak[id]=Math.max(peak[id]??0,row.food[id]!)
            add(mean,id,row.p*row.food[id]!)
          }
          factor={rows,peak,mean}
          if(table.size>=256)table.clear()
          table.set(key,factor)
        }
        factors.push(factor.rows)
        for(const id in factor.peak){
          add(highSupply,id,factor.peak[id]!)
          add(expected,id,factor.mean[id]!)
        }
      }
      // Keep fixed current energy tiers and today's activity modifiers.
      // Re-plan after the 04:00 refresh instead of crossing a cache fork.
      let team=active,night=sleep,last=lastRotation,swaps=dailySwaps.get(day)??0
      for(let i=cursor;i<schedule.length && schedule[i]!<=until;i++){
        const at=schedule[i]!
        if(at<=currentMinute)continue
        const enter=sessionsStarting.get(at),wake=sessionsWaking.get(at)
        if(enter || wake)night=enter
        const collectNow=!!wake || !enter && (night ? night.collect && (at-night.start)%o.sleeps[night.slot]!.collectMinutes===0 :
          (at-start)%o.collectMinutes===0)
        const planned=policy.rotation?.[at]
        if(!planned && !collectNow)continue
        const responsive=policy.responsive && at>=(policy.responsiveFrom??start) && collectNow && !wake && !night
        let next=team
        if(planned && !responsive && swaps<switchLimit && at-last>=(o.minStay??0) && (!o.fixed || o.fixed.every(uid=>planned.includes(uid)))){
          const candidate=select(planned)
          if(teamKey(candidate)!==teamKey(team))next=candidate
        }
        // Tick and collect before changing the roster, exactly as in the
        // simulator. Leaving members deliver even outside a collection.
        for(const m of team){
          const state=pendingRolls.get(m)!
          const delta=interval(m,team)
          while(state.next<=at){state.rolls++;state.next+=delta}
          if(collectNow || !next.includes(m))deliver(m)
        }
        if(next!==team){
          for(const m of next)if(!team.includes(m))pendingRolls.set(m,{next:at+interval(m,next),rolls:0,initial:false})
          team=next;last=at;swaps++
        }
      }
      if(!policy.jointMeals && !responsiveNow && last===lastRotation){
        factors.length=0
      }else if(Object.keys(known).length){
        factors.push([{food:known,p:1}])
        for(const id in known){add(highSupply,id,known[id]!);add(expected,id,known[id]!)}
      }
    }
    const uncertain=factors.length>0
    const plus=(stock:typeof bag,income:Record<string,number>)=>{
      const sum={...stock}
      for (const id in income) add(sum,id,income[id]!)
      return sum
    }
    const steps = times.map(t=>{
      const a = effectsAt(t)
      const sun = Math.floor((t-240)/1440)===6
      const capacity = (extra:number)=>cookingPotCapacity(settings.potSize+a.potCapacityBonus,sun,settings.goodCamp,extra,a.potSizeMultiplier)
      const expanded = capacity(extraPot)
      const possible=t===currentMinute || !uncertain ? bag : plus(bag,highSupply)
      const feasible = rankedRecipes(a).filter(x=>canCookRecipe(x.recipe,possible,expanded))
      // Rank the limited menu using typical supply, not the physically
      // impossible simultaneous maximum of mutually exclusive drops.
      const typical=t===currentMinute || !uncertain?bag:plus(bag,expected)
      const options = feasible.filter(x=>canCookRecipe(x.recipe,typical,expanded)).slice(0,high?4:3)
      if (!options.length && feasible.length)options.push(feasible[0]!)
      const base = capacity(0)
      const regular = extraPot && feasible.find(x=>x.recipe.pot<=base)
      if (regular && !options.includes(regular)) options.push(regular)
      // Keep one fallback that survives a missed delivery. The joint
      // distribution determines when a richer menu can actually be cooked.
      if (uncertain && t!==currentMinute) {
        const fallback=feasible.find(x=>canCookRecipe(x.recipe,bag,base))
        if (fallback && !options.includes(fallback)) options.push(fallback)
      }
      const desired = configuredRecipe(t)
      const target = feasible.find(x=>x.recipe===desired)
      if (target && !options.includes(target)) options.push(target)
      return {options,base,multiplier:a.cookingEnergyMultiplier,
        chance:(sun?rules.sundayCritChance:rules.normalCritChance)+a.cookingCritBonus,
        hit:(sun?rules.sundayCritMultiplier:rules.normalCritMultiplier)*a.cookingCritMultiplier}
    })
    if(!steps[0]!.options.length)return {chosen:undefined,keep:undefined,defer:false}
    const distribution=uncertain ? menuSupply(steps,bag,highSupply,factors,undefined,
      cache ? cache.projections??=new SupplyProjectionCache() : undefined) : undefined
    const ids = [...new Set(steps.flatMap(s=>s.options.flatMap(x=>x.recipe.ingredients.map(n=>n.id))))]
    type Decision = { score:number, chosen?:typeof RECIPES[number], keep?:typeof RECIPES[number] }
    const memo = new Map<string,Decision>()
    function solve(i:number,stock:typeof bag,expanded:boolean,bonus:number):Decision {
      if (i===steps.length) return {score:0}
      const key = [i,+expanded,bonus,...ids.map(id=>stock[id]??0)].join(',')
      const cached=memo.get(key)
      if (cached) return cached
      const step=steps[i]!
      function later(stock:typeof bag,extra:boolean,bonus:number):Decision {
        if (i!==0 || !distribution) return solve(i+1,stock,extra,bonus)
        let score=0, keep:typeof RECIPES[number]|undefined
        const weights=new Map<typeof RECIPES[number],number>()
        for(const {food,p} of distribution){
          const next=solve(i+1,plus(stock,food),extra,bonus)
          score+=p*next.score
          const dish=next.chosen??next.keep
          if(dish)weights.set(dish,(weights.get(dish)??0)+p)
        }
        for(const [dish,p] of weights)if(!keep || p>weights.get(keep)!)keep=dish
        return {score,keep}
      }
      const chance=Math.min(1,step.chance+bonus)
      let best:Decision={score:0}
      if (i || canDefer) {
        const deferred=later(stock,expanded,bonus)
        best={score:deferred.score,keep:deferred.chosen??deferred.keep}
      }
      for (const {recipe,energy} of step.options) {
        if (!canCookRecipe(recipe,stock,expanded?Infinity:step.base)) continue
        const {remain}=takeRecipeIngredients(recipe,stock)
        const hit=later(remain,false,0)
        const miss=bonus ? later(remain,false,bonus) : hit
        const score=energy*step.multiplier*(1+chance*(step.hit-1))+chance*hit.score+(1-chance)*miss.score
        const next=chance>=0.5?hit:miss
        if (score>best.score) best={score,chosen:recipe,keep:next.chosen??next.keep}
      }
      memo.set(key,best)
      return best
    }
    const result=solve(0,bag,!!extraPot,crit)
    return {...result,defer:!result.chosen && result.score>0}
  }
  function cook(carriedSlot?: number) {
    checkActivity('cooking',currentMinute)
    const activity = effectsAt(currentMinute)
    const sunday = Math.floor((currentMinute - (scoreSimulation_cook_runtimeParameters.p001 as 240)) / 1440) === (scoreSimulation_cook_runtimeParameters.p002 as 6)
    const pot = cookingPotCapacity(settings.potSize + activity.potCapacityBonus, sunday, settings.goodCamp, extraPot, activity.potSizeMultiplier)
    const can = (r: typeof RECIPES[number]) => canCookRecipe(r, bag, pot)
    const categories = activityRecipeCategories(activity, o.category)
    const dayStart = currentMinute - mealClock(currentMinute)
    const desired = carriedSlot == null ? targetRecipe : configuredRecipe(dayStart - (policy.weeklyRecipes ? 1440 : 0) + mealMinutes[carriedSlot]!)
    let chosen = desired && categories.includes(desired.category) && can(desired) ? desired : undefined
    const later = Math.min(...mealMinutes.map(time => {
      const today = dayStart + time
      return today > currentMinute ? today : today + 1440
    }))
    const hasLaterMeal = later < end
    let keep: typeof RECIPES[number] | undefined
    if ((policy.planMeals || policy.rollingPlan) && hasLaterMeal) {
      const canDefer = carriedSlot != null || (carry === true && canCarryCurrent())
      const pair = policy.rollingPlan ? rollingChoice(canDefer) : planPair(activity, sunday, pot, later, canDefer)
      if (pair.defer) {
        if (carriedSlot == null) note({ minute: currentMinute, kind: 'skip', text: '跳餐：保留下一餐所需食材' })
        return false
      }
      if (pair.chosen) { chosen = pair.chosen; keep = pair.keep }
    }
    function canCarryCurrent() {
      const window = previousMealWindow(Math.floor((currentMinute - 240) / 1440), mealMinutes.indexOf(mealClock(currentMinute)), offset)
      return window.start < Math.min(window.end, end)
    }
    if (!chosen) {
      // Keep stable catalog order on ties. Evaluate only meals we can actually cook.
      const protect = hasLaterMeal && policy.mealFallback === 'surplus'
      for (const {recipe} of rankedRecipes(activity)) {
        if (!can(recipe)) continue
        if (protect && recipe.ingredients.some(i => (bag[i.id] ?? 0) - i.count < reserve(String(i.id), false))) continue
        chosen = recipe
        break
      }
    }
    if (carriedSlot != null && !chosen) return false
    const missing = record && desired && Object.fromEntries(desired.ingredients
      .map(ingredient => [String(ingredient.id), Math.max(0, ingredient.count - (bag[ingredient.id] ?? 0))] as const)
      .filter(([, count]) => count > 0))
    const reason = missing && Object.keys(missing).length ? '目标料理食材不足'
      : desired && desired.pot > pot ? '目标料理锅容量不足' : undefined
    const waitForTarget = !policy.planMeals && carriedSlot == null && !policy.mealFallback && targetRecipe && chosen !== targetRecipe && policy.reserveMeals > 0
    if ((!chosen || waitForTarget) && hasLaterMeal) {
      note({ minute: currentMinute, kind: 'skip', text: `跳餐：为${targetRecipe?.name ?? '后续料理'}保留食材、扩锅 ${extraPot} 与技能暴击 ${(crit * 100).toFixed(0)}%`,
        foods: missing || undefined, reason }); return
    }
    if (!bagCount) { note({ minute: currentMinute, kind: 'skip', text: '跳餐：没有可用食材' }); return }
    const required = takeRecipeIngredients(chosen, bag)
    const requiredCount = sumBag(required.consumed)
    const filler = allocateIngredients(required.remain, !chosen || policy.fill ? pot - requiredCount : 0,
      0, activity.extraIngredientEnergyMultipliers, { reserve: key => Math.max(
        keep?.ingredients.find(i => String(i.id) === key)?.count ?? 0,
        hasLaterMeal && (policy.reserveMeals > 0 || policy.mealRecipeIds) ? reserve(key, false) : 0) })
    const foods = required.consumed
    for (const [key, count] of Object.entries(filler.consumed)) add(foods, key, count)
    const used = requiredCount + filler.used
    const raw = (chosen ? recipeEnergy(chosen, settings, activity.recipeEnergyModifiers) : 0) + filler.energy
    Object.assign(bag, filler.remain)
    if (!used) { note({ minute: currentMinute, kind: 'skip', text: '跳餐：保留下一餐所需食材' }); return }
    bagCount -= used
    const chance = Math.min(1, (sunday ? scoreSimulation_cook_ruleParameters.sundayCritChance : scoreSimulation_cook_ruleParameters.normalCritChance) + crit + activity.cookingCritBonus)
    const hit = chance >= 1 || random() < chance
    const energy = mealEnergy(raw, settings.areaBonus, (hit ? (sunday ? scoreSimulation_cook_ruleParameters.sundayCritMultiplier : scoreSimulation_cook_ruleParameters.normalCritMultiplier) * activity.cookingCritMultiplier : 1) * activity.cookingEnergyMultiplier)
    cooking += energy; extraPot = 0; if (hit) crit = 0
    if (chosen?.id != null) {
      const day = Math.floor((currentMinute - 240) / 1440)
      const counts = cookedByDay[day] ??= {}
      counts[chosen.id] = (counts[chosen.id] ?? 0) + 1
    }
    if (!compact) for (const [name, amount] of Object.entries(foods)) add(consumed, name, amount)
    for (const m of active) { m.energy = Math.min(scoreSimulation_cook_ruleParameters.energyCap, m.energy + mealRecover(m.energy, activity.mealRecoveryBonus, activity.mealRecoveryMultiplier)); m.decay = currentMinute }
    if (record) note({ ...(carriedSlot != null ? { carriedSlot } : {}), minute: currentMinute, kind: 'cook', text: `${chosen?.name ?? '拌拌料理'}${chosen ? ` Lv.${recipeLevelOf(settings, chosen.id)}` : ''} · ${used}/${pot} 个食材 · 暴击率 ${(chance * 100).toFixed(0)}%${hit ? ' · 暴击' : ''}`, foods, energy, recipeId: chosen?.id, reason })
    return true
  }
  const initialSleep = sessions.find(s => start >= s.start && start < s.end)
  let sleep = initialSleep
  refreshActivities(start)
  rotate(policy.rotation?.[start] ? select(policy.rotation[start]!) : initialSleep ? select(policy.sleep[initialSleep.slot]!) : daytime(), initialSleep ? `睡眠生产队 ${initialSleep.slot + 1}` : '白天生产队')
  if (initialSleep) sleepProducers.set(initialSleep, new Set(active))
  supply?.prepare(0)
  // Discrete minute semantics are unchanged. A fractional help becomes due
  // on the next whole minute. Roster changes can add a help on the next tick.
  function scheduledMinutes() {
    const times = new Set<number>([end])
    const addSeries = (from: number, step: number, until = end) => {
      if (!(step > 0)) return
      for (let t = from; t < until; t += step) if (t > start && t < end) times.add(t)
    }
    const day = Math.floor((start - 240) / 1440) * 1440
    addSeries(day + scoreSimulation_simulateScore_runtimeParameters.p006, DAY_MINUTES)
    if (supply) {
      // Supply is collected at each help. Only the first-day snapshot,
      // activity resets and sleep transitions interrupt that event stream.
      times.add(Math.min(start + DAY_MINUTES, end))
    } else {
      addSeries(start + o.collectMinutes, o.collectMinutes)
      addSeries(day + 240, DAY_MINUTES)
      for (const minute of mealMinutes) {
        addSeries(day + minute, DAY_MINUTES)
        // The target recipe advances one minute after each scheduled meal.
        addSeries(day + minute + 1, DAY_MINUTES)
      }
    }
    for (const session of sessions) {
      for (const t of [session.start, session.end, session.settle]) if (t > start && t < end) times.add(t)
      if (!supply && session.collect) addSeries(session.start, o.sleeps[session.slot]!.collectMinutes, session.end)
    }
    return [...times].sort((a, b) => a - b)
  }
  const schedule = cache?.schedule ?? scheduledMinutes()
  if (cache) cache.schedule = schedule
  let cursor = 0
  // In between scheduled boundaries the only effects are natural helps
  // and decay. Process ties in roster order, preserving the RNG stream.
  const decayStep=scoreSimulation_simulateScore_runtimeParameters.p007
  const perTick=ruleParameters.modules.scoreSimulation.energyDecay.perTick
  function decayTo(m:Actor,t:number) {
    while(t-m.decay>=decayStep){
      m.energy=Math.max(0,m.energy-perTick)
      m.decay+=decayStep
    }
  }
  function nextMinute(t: number) {
    if (!active.length || (supply && (supply.finished || t >= end || policy.rotation || policy.mealRecipeIds))) return t + 1
    while (schedule[cursor]! <= t) cursor++
    const boundary=schedule[cursor]!
    let earliest=boundary
    for (const m of active) if(m.next<earliest)earliest=m.next
    if (supply) {
      // Supply reserves a healer slot and skips energy decay. Collect each
      // help in the main loop before advancing the rest of the roster.
      return Math.max(t + 1, Math.ceil(earliest))
    }
    while (earliest<=boundary-1) {
      const minute=Math.ceil(earliest)
      earliest=boundary
      currentMinute=minute
      for (let i=0;i<active.length;i++) {
        const m=active[i]!
        if (m.next<=minute) {
          decayTo(m,minute)
          do {help(m);m.next+=interval(m)} while(m.next<=minute)
        }
        if(m.next<earliest)earliest=m.next
      }
    }
    // Refresh at the boundary precedes that minute's energy tick.
    for(const m of active)decayTo(m,boundary-1)
    return boundary
  }
  let mealIndex = -1
  // planMeals first affects an ordinary (non-adaptive) policy at cooking.
  // Fork before the first scheduled meal tick, never after a skipped meal.
  // Sessions and static templates belong to the same immutable simulator.
  const branch=!record && !supply ? cache?.branchPoints?.get(policy):undefined
  const morning = !policy.relief && cache?.prefixes && !record && !supply && (policy.planMeals || !cache.prefixSources || cache.prefixSources.has(policy)) && !policy.adaptiveDay && !policy.responsive &&
    start%1440===240 && mealMinutes[0]!>240 ? start-240+mealMinutes[0]! : -1
  const stats=branch && cache?.branchStats
  if(stats) stats.attempts++
  const branchKey=(point:BranchPoint)=>JSON.stringify([point.group,seed,rollback,skillDecayMultiplier])
  // Prefer the longest available prefix. An evicted snapshot or an
  // interrupted earlier trial can still leave a valid shorter prefix.
  let index=branch?.length??0
  while(branch && index>0 && !cache!.prefixes!.has(branchKey(branch[index-1]!))) index--
  const match=branch?.[index-1]
  const fork=match?.minute??morning
  const prefixKey = match ? branchKey(match) : !branch && fork>0 ? JSON.stringify([seed,rollback,skillDecayMultiplier,{...policy,planMeals:undefined}]) : ''
  let captureAt=branch ? branch[index]?.minute : !policy.planMeals ? morning : undefined
  const cloneActor = (a:Actor):Actor=>({...a,heldFood:{...a.heldFood},dailyHours:[...a.dailyHours]})
  function capture() {
    return { pending:pending.map(x=>({...x})),consumed:{...consumed},
      cooked:Object.entries(cookedByDay).map(([day,counts])=>[+day,{...counts}] as const),
      resting:restingHealer && {healer:restingHealer.healer.uid,original:restingHealer.original.map(m=>m.uid),substitute:restingHealer.substitute.uid,full:restingHealer.full},
      fallback:fiveSelfHealFallback && {source:fiveSelfHealFallback.source,team:fiveSelfHealFallback.team.map(m=>m.uid),healer:fiveSelfHealFallback.healer.uid},
      rng:random.position(), cursor, mealIndex, currentMinute, currentKey, lastRotation, activeHelping,
      releaseThreshold, suppressedSkillRolls, decayApplied, rollbackSensitive, usedRecoveryAt,
      berry, zoneEnergy, skill, cooking, zone, extraPot, crit, bagCount, bag:{...bag}, received:{...received},
      sold:{...sold}, items:Object.entries(items).map(([id,v])=>[+id,{...v}] as const), history:skillReleases.snapshot(),
      team:active.map(a=>a.uid), actors:[...actors.values()].map(cloneActor), segments:segments.map(x=>({...x})),
      sleep, settled:[...settled], dayScores:[...dayScores],
      producers:[...sleepProducers].map(([session,members])=>[session,[...members].map(a=>a.uid)] as const),
      dailySwaps:[...dailySwaps], warnings:[...warnings], self:[...selfHealProcs].map(a=>a.uid),
      activityTeam, activity:sourceSettings.activity, settings:{...settings}, targetRecipe, recipeCategories }
  }
  const prefix = prefixKey && (match || policy.planMeals) ? cache?.prefixes?.get(prefixKey) as ReturnType<typeof capture>|undefined : undefined
  if (prefix) {
    const copyStart=stats?.now()
    cache!.prefixHits=(cache!.prefixHits??0)+1
    if(branch)cache!.branchHits=(cache!.branchHits??0)+1
    pending.push(...prefix.pending.map(x=>({...x})))
    Object.assign(consumed,prefix.consumed)
    for(const [day,counts] of prefix.cooked)cookedByDay[day]={...counts}
    const actor=(uid:string)=>actors.get(uid)!
    const rest=prefix.resting, fallback=prefix.fallback
    restingHealer=rest && {healer:actor(rest.healer),original:rest.original.map(actor),substitute:actor(rest.substitute),full:rest.full}
    fiveSelfHealFallback=fallback && {source:fallback.source,team:fallback.team.map(actor),healer:actor(fallback.healer)}
    random.restore(prefix.rng)
    ;({cursor,mealIndex,currentMinute,currentKey,lastRotation,activeHelping,releaseThreshold,suppressedSkillRolls,
      decayApplied,rollbackSensitive,usedRecoveryAt,berry,zoneEnergy,skill,cooking,zone,extraPot,crit,bagCount,
      activityTeam,targetRecipe,recipeCategories}=prefix)
    sourceSettings.activity=prefix.activity
    settings={...prefix.settings}
    for (const a of prefix.actors) Object.assign(actors.get(a.uid)!,cloneActor(a))
    active=prefix.team.map(uid=>actors.get(uid)!)
    segments.splice(0,segments.length,...prefix.segments.map(x=>({...x})))
    sleep=prefix.sleep
    sleepProducers.clear()
    for (const [session,uids] of prefix.producers) sleepProducers.set(session,new Set(uids.map(uid=>actors.get(uid)!)))
    for (const session of prefix.settled) settled.add(session)
    for (const [day,score] of prefix.dayScores) dayScores.set(day,score)
    for (const [day,n] of prefix.dailySwaps) dailySwaps.set(day,n)
    for (const uid of prefix.self) selfHealProcs.add(actors.get(uid)!)
    for (const warning of prefix.warnings) warnings.add(warning)
    for (const [id,v] of prefix.items) Object.assign(stock(id),v)
    Object.assign(bag,prefix.bag)
    Object.assign(received,prefix.received)
    Object.assign(sold,prefix.sold)
    skillReleases.restore(prefix.history)
    if(stats){
      stats.hits++
      stats.savedMinutes+=fork-start
      stats.copyMs+=stats.now()-copyStart!
    }
  }
  for (let t = prefix ? fork : start; t < end + Number(Boolean(supply)) && !supply?.finished; t = nextMinute(t)) {
    if (t===captureAt && cache?.prefixes) {
      const copyStart=stats?.now()
      if (cache.prefixes.size>=(branch?24:96)) cache.prefixes.delete(cache.prefixes.keys().next().value!)
      cache.prefixes.set(branch ? branchKey(branch[index++]!) : prefixKey,capture())
      captureAt=branch?.[index]?.minute
      if(stats){
        stats.copies++
        stats.copyMs+=stats.now()-copyStart!
      }
    }
    currentMinute = t
    if (t !== start && t % 1440 === (scoreSimulation_simulateScore_runtimeParameters.p006 as 240)) refreshActivities(t)
    const entering = sessionsStarting.get(t)
    const waking = sessionsWaking.get(t)
    if (waking || entering) sleep = entering
    const canCollect = !sleep || sleep.collect
    if (policy.mealRecipeIds) {
      const index = nextMealIndex(t)
      if (index !== mealIndex) {
        mealIndex = index
        const recipe = policy.weeklyRecipes ? configuredRecipe(t) : recipeById(policy.mealRecipeIds[index])
        targetRecipe = recipe && recipeCategories.some(category => category === recipe.category) ? recipe : undefined
      }
    }
    // 同刻顺序：衰减、研究、完成帮忙、收菜/技能、换队、道具、料理。
    // 料理规划预留一位回复活力的队员，模拟按活力不衰减计算。
    if (!supply) {
      for (const m of active) {
        if (t - m.decay >= (scoreSimulation_simulateScore_runtimeParameters.p007 as 10)) { m.energy = Math.max(0, m.energy - ruleParameters.modules.scoreSimulation.energyDecay.perTick); m.decay = t }
      }
    }
    if (t > start) for (const s of sessionsSettling.get(t) ?? []) settle(s)
    for (const m of active) while (m.next <= t && (supply || m.next < end) && !supply?.finished) {
      help(m); m.next += interval(m)
      if (supply) collect([m])
    }
    if (supply && t === start + DAY_MINUTES) supply.captureFirstDay()
    const collection = !supply && t > start && (Boolean(waking) || Boolean(entering) || canCollect && (sleep ? (t - sleep.start) % o.sleeps[sleep.slot]!.collectMinutes === 0 : (t - start) % o.collectMinutes === 0))
    if (collection) {
      if (waking || sleep && !entering) collect(active)
      else if (!entering && (policy.collectMode ?? 'all') === 'all') collect(active)
      else if (!entering && policy.collectMode === 'targeted') collect(active.filter(m =>
        m.stock > 0 || m.activationBonus === 'collection' || m.drops.some(drop => (bag[drop.id] ?? 0) < reserve(String(drop.id)))))
      else if (!entering) collect(active.filter(m => (m.stock > 0 || m.activationBonus === 'collection') &&
        (roles.get(m)?.teamHeal || roles.get(m)?.crit || roles.get(m)?.pot)))
    }
    const nightNode = sleep && !entering && collection
    const nightAlternative = sleep && nightNode ? policy.sleepAfterCollect?.[sleep.slot] : undefined
    let nextSleep: Actor[] | undefined
    if (sleep && nightAlternative) {
      const team = select(policy.sleep[sleep.slot]!)
      const alternate = select(nightAlternative)
      const collectionMinutes = o.sleeps[sleep.slot]!.collectMinutes
      const minutes = Math.min(collectionMinutes * lookahead, sleep.end - t, end - t)
      const recoveryMinutes = Math.min(o.collectMinutes * lookahead, end - t - minutes)
      const chosen = estimatedTeamProduction(alternate, minutes, recoveryMinutes, collectionMinutes) > estimatedTeamProduction(team, minutes, recoveryMinutes, collectionMinutes)
        ? alternate : team
      nextSleep = teamKey(chosen) === currentKey ? active : chosen
    }
    if (nightNode && policy.dayAlternates) nextSleep = replaceCappedCrit(nextSleep ?? active, active)
    const scheduledTeam = policy.rotation?.[t]
    const respondNow=policy.responsive && t>=(policy.responsiveFrom??start) && collection && !sleep && !waking && t-lastRotation>=(o.minStay??0)
    if (policy.rotation ? respondNow || scheduledTeam && t !== start || entering || waking :
      !active.length || entering || waking || nextSleep || !sleep && collection && t - lastRotation >= policy.rotateMinutes) {
      if (waking) { restingHealer = undefined; fiveSelfHealFallback = undefined; selfHealProcs.clear() }
      const chosen = policy.rotation ? scheduledTeam ? select(scheduledTeam) : active :
        sleep ? nextSleep ?? select(policy.sleep[sleep.slot]!) : daytime()
      const changed = rotate(respondNow ? respond(chosen) : chosen, sleep ? `睡眠生产队 ${sleep.slot + 1}` : '白天生产队')
      if (changed) lastRotation = t
      if (sleep && (entering || changed)) {
        const producers = sleepProducers.get(sleep) ?? new Set<Actor>()
        for (const member of active) producers.add(member)
        sleepProducers.set(sleep, producers)
      }
    }
    if (o.useJuice && usedRecoveryAt !== t && (collection || t === start && !sleep) && juice.remain > 0) {
      const target = [...active].filter(m => m.energy < Math.min((scoreSimulation_simulateScore_runtimeParameters.p010 as 100), policy.juiceAt)).sort((a, b) => a.energy - b.energy)[0]
      if (target) {
        useRecoveryItem(target, ITEM_ROLES.berryJuice)
      }
    }
    if (!supply && canCollect) {
      const slot = mealMinutes.indexOf(mealClock(t))
      if (slot >= 0 && !cook() && carry) {
        const window = previousMealWindow(Math.floor((t - 240) / 1440), slot, offset)
        if (window.start < window.end && window.start < end) pending.push({ slot, ...window })
      }
      // Today's scheduled meal goes first. Retry missed slots as inventory becomes available.
      if (pending.length && (collection || slot >= 0 || t % 1440 === 240)) {
        for (let i = 0; i < pending.length;) {
          const missed = pending[i]!
          if (t >= missed.end || (t >= missed.start && bagCount > 0 && cook(missed.slot))) pending.splice(i, 1)
          else i++
        }
      }
    }
  }
  // 分钟边界之后、结束之前完成的帮忙仍计生产；不产生末尾领取事件。
  if (!supply) for (const m of active) while (m.next < end) { currentMinute = m.next; help(m); m.next += interval(m) }
  // 最后一段睡眠允许延迟结算；仅恢复与经验，没有结束后的帮忙/收菜/技能/料理。
  if (!supply) for (const s of sessions) if (s.settle >= end && s.start >= start && s.start < end) { currentMinute = s.settle; settle(s, true) }
  if (segments.length) segments[segments.length - 1]!.end = end
  // At a rotation minute the outgoing roster has already produced for that tick.
  if (!compact) for (const segment of segments) {
    const from = segment.start === start ? start : segment.start + 1
    const to = segment.end === end ? end : segment.end + 1
    for (const uid of segment.members) {
      const actor = actors.get(uid)!
      actor.hours += (to - from) / 60
      for (let minute = from; minute < to;) {
        const day = Math.floor((minute - scoreSimulation_simulateScore_runtimeParameters.p008) / 1440)
        const next = Math.min(to, (day + 1) * 1440 + scoreSimulation_simulateScore_runtimeParameters.p008)
        if (day >= 0 && day < actor.dailyHours.length) actor.dailyHours[day]! += (next - minute) / 60
        minute = next
      }
    }
  }
  const members = compact ? [] : [...actors.values()].filter(m => m.hours || m.exp).map(m => ({ uid: m.uid, hours: m.hours, dailyHours: m.dailyHours,
    energy: m.energy, exp: m.exp, heldBerries: m.heldBerries, heldFood: m.heldFood, stock: m.stock }))
  const total = berry + zoneEnergy + skill + cooking
  return { ...(policy.relief ? {reliefUsed} : {}), berry, zone: zoneEnergy, skill, cooking, total, bag, received, consumed, sold, items, juice, members, actions, segments,
    cookedByDay, rollbackSensitive, skillReleases: skillReleases.total, suppressedSkillRolls, decayApplied, warnings: [...warnings],
    ...(supply ? { mealSupply: supply.result() } : {}) }
}
