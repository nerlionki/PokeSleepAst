import { closingBonusPair, closingTeam } from './scoreRoster'
import { allocateWeek, proposalBudget, weekPotential, type ParentEvidence } from './scoreWeek'
import { clearShortlistGap, hasSampledRotation, fastRoster, orderChallengers, rotationSeats, screeningKey } from './scoreScreening'
import { selectedIngredientDrops } from './ingredients'
import type { SelectFoodTeam } from './scoreRotation'
import { optimizer, percentile10, rankPlans, rankedSolutions, rosterError, scoreDistribution, scoreVariance,
  annealingStarts, type FastProfile, type RankedPlan } from './scoreOptimizer'
export { rankedSolutions } from './scoreOptimizer'
import { allocateReview, boundaryBudget, finalistPairs, easyBoundaryReview, combineReviews, reviewBlock } from './scoreExtraReview'
import { variancePairs } from './scoreVarianceReview'
import runtimeParameters from '../data/runtime-parameters.resource'
import ruleCatalogs from '../data/rule-catalogs.resource'
import { activityBerrySettings, activityValues, snapshotActivity, activityRecipeCategories } from './activities'
import { RECIPES, pokeById } from './data'
import { addIngredient } from './catalogIds'
import { produce } from './produce'
import { recipeEnergy, recipeLevelMult, recipeLevelOf } from './cook'
import { cookingPotCapacity } from './cookingSkillState'
import { teamRestrictionError } from './teamRestrictions'
import { createTeamSelector, foodTeamCandidate } from './ingredientTeam'
import { SCORE_ASSUMPTIONS, createScoreSimulator } from './scoreSimulation'
import { breakdownProduceIngredients } from './produceDisplay'
import { sha256, utf8 } from '../resources/sha256'
import { resourceRevision } from '../resources/runtime'
import { SCORE_RULE_VERSION, scoreMealMinute, scoreBounds, scoreSleeps, scoreCandidates, seededRandom, validateScoreOptions,
  type ScoreTrial, type ScoreCheckpoint, type ScorePolicy, type ScoreRequest, type ScoreResult, type ScoreTrace, type ScoreSolution } from './scorePlan'
const scoreSearch_policyPool_runtimeParameters = runtimeParameters.modules.scoreSearch.policyPool.values
const scoreSearch_config_ruleCatalogs = ruleCatalogs.modules.scoreSearch
const scoreSearch_scoreSearchSteps_runtimeParameters = runtimeParameters.modules.scoreSearch.scoreSearchSteps.values
const policyKinds = ['berry', 'targeted', 'ingredients', 'mixed'] as const
const defaultLookaheadNodes = 1
const candidateProductionRevision = 4


export function scoreFingerprint(request: ScoreRequest, lookaheadNodes = defaultLookaheadNodes): string {
  return sha256(utf8(JSON.stringify({ timezoneOffsetMinutes: request.options.carryMeals ? request.timezoneOffsetMinutes ?? new Date().getTimezoneOffset() : undefined, version: SCORE_RULE_VERSION, searchRevision:22, candidateProductionRevision, resource: resourceRevision(), activityRuleVersion: 3, lookaheadNodes,
    settings: snapshotActivity(request.settings, 'week'), box: request.box, allGoals: request.allGoals, options: request.allGoals ? { ...request.options,goal: undefined } : request.options, baseline: request.baseline })))
}
/** Rank candidates using the actual planning interval, including midweek event phases. */
// Individual traits affect production, but the calendar, berries and resolved
// species bonuses are shared. Group equal environments without changing the
// summation order of the original daily weights.
function candidateCalendar(request: ScoreRequest) {
  const settings = snapshotActivity(request.settings, 'week')
  const { start, end } = scoreBounds(request.options)
  const days: { minute:number, weight:number, settings:typeof settings }[] = []
  for (let minute = start; minute < end;) {
    const next = Math.min(end, (Math.floor((minute - 240) / 1440) + 1) * 1440 + 240)
    days.push({ minute, weight: (next - minute) / (end - start),
      settings: activityBerrySettings(settings, settings.activity, minute) })
    minute = next
  }
  function resolve(pokeId:number) {
    const poke = pokeById(pokeId)!
    return days.map(day => {
      const activity = activityValues(settings.activity, settings.island, poke, day.minute)
      const environment = { ...day.settings, period: 'day' as const,
        meals: false, whistleHelps: 0, dailySkillHeal: 0,
        activity: { ...settings.activity, catalog: { schemaVersion: 1 as const, version: settings.activity.catalog.version, activities: [] }, overrides: activity } }
      return { environment, weight: day.weight, key: JSON.stringify([environment.berries, activity]) }
    })
  }
  const bySpecies = new Map<number, ReturnType<typeof resolve>>()
  return (pokeId:number) => {
    const found = bySpecies.get(pokeId)
    if (found) return found
    const days = resolve(pokeId)
    bySpecies.set(pokeId,days)
    return days
  }
}
export function scoreCandidateProduction(request: ScoreRequest, pokemon: ScoreRequest['box'][number], calendar = candidateCalendar(request)) {
  const total = { helps:0, skillProcs:0, berryEnergy: 0, skillEnergy: 0, ingredients: {} as Record<string, number>, naturalIngredients: {} as Record<string, number> }
  const cache = new Map<string, ReturnType<typeof produce>>()
  for (const {environment, weight, key} of calendar(pokemon.pokeId)) {
    let result = cache.get(key)
    if (!result) {
      result = produce(environment, { ...pokemon, ribbonHours: pokemon.tune?.ribbonHours ?? 0, wakeEnergy: (scoreSearch_policyPool_runtimeParameters.p001 as 100) }, 0)
      cache.set(key, result)
    }
    total.helps += result.helps * weight
    total.skillProcs += result.skillProcs * weight
    total.berryEnergy += result.berryEnergy * weight
    total.skillEnergy += result.skillEnergy * weight
    for (const [name, amount] of Object.entries(result.ingredients)) addIngredient(total.ingredients, name, amount * weight)
    for (const [name, amount] of Object.entries(breakdownProduceIngredients(result)?.natural ?? {})) addIngredient(total.naturalIngredients, name, amount * weight)
  }
  return total
}
// Only derived production is retained. A request's seeds, bag and live actors
// never cross the task boundary. Bound the combined LRU across environments.
const productionLimit = 512
const productionFormat = `production-lru-${SCORE_RULE_VERSION}-${candidateProductionRevision}`
const productionRows = new Map<string,ReturnType<typeof scoreCandidateProduction>>()
// Android destroys the JS isolate after every task. Transfer a bounded,
// process-local table keyed by hashes, without keeping the Box itself.
export function exportProductionRows() {
  return JSON.stringify([productionFormat,[...productionRows]])
}
export function importProductionRows(serialized:string) {
  let input:unknown
  try { input=JSON.parse(serialized) } catch { return }
  if (!Array.isArray(input) || input[0]!==productionFormat) return
  const rows=input[1]
  const amounts=(v:unknown)=>v && typeof v==='object' && !Array.isArray(v) && Object.values(v).every(Number.isFinite)
  if (!Array.isArray(rows) || rows.length>productionLimit || !rows.every(entry=>{
    if (!Array.isArray(entry) || entry.length!==2) return false
    const [key,row]=entry
    return typeof key==='string' && /^[a-f0-9]{64}$/i.test(key) && row &&
      Number.isFinite(row.helps) && Number.isFinite(row.skillProcs) &&
      Number.isFinite(row.berryEnergy) && Number.isFinite(row.skillEnergy) &&
      amounts(row.ingredients) && amounts(row.naturalIngredients)
  })) return
  productionRows.clear()
  for (const [key,row] of rows) productionRows.set(key,row)
}
export function resetScoreProduction() { productionRows.clear() }
export function memberProduction(request:ScoreRequest) {
  const {start,end}=scoreBounds(request.options)
  // scoreCandidateProduction fixes period and disables cooking. Recipe
  // edits invalidate the search fingerprint, but not individual yields.
  const productionSettings={...snapshotActivity(request.settings,'week'),mealCategory:undefined,
    potSize:undefined,recipeLevels:undefined,defaultRecipeLevel:undefined,meals:false,
    period:'day',whistleHelps:0,dailySkillHeal:0}
  const context=sha256(utf8(JSON.stringify([resourceRevision(),SCORE_RULE_VERSION,candidateProductionRevision,start,end,productionSettings])))
  let calendar: ReturnType<typeof candidateCalendar> | undefined
  return (member:ScoreRequest['box'][number])=>{
    const key=sha256(utf8(context+JSON.stringify(member)))
    const hit=productionRows.get(key)
    const value=hit ?? scoreCandidateProduction(request,member,calendar ??= candidateCalendar(request))
    if (hit) productionRows.delete(key)
    else if (productionRows.size>=productionLimit) productionRows.delete(productionRows.keys().next().value!)
    productionRows.set(key,value)
    return value
  }
}

// Metadata cannot affect a simulated action. Keep roster order: it can
// change random draw consumption and skill targets.
export function actionKey(p:ScorePolicy, request:ScoreRequest) {
  const limit=request.options.maxSwaps??Infinity
  return JSON.stringify({...p,kind:undefined,lowSwitchVariant:undefined,
    switchCap:(p.switchCap??Infinity)>=limit?undefined:p.switchCap,
    juiceAt:request.options.useJuice?p.juiceAt:undefined,
    collectMode:p.collectMode??'all',lookaheadNodes:p.lookaheadNodes??1,
    foodWindow:p.day.length>1 && !p.rotation?p.foodWindow:undefined,
    recipeId:p.mealRecipeIds?undefined:p.recipeId})
}
// A JSON checkpoint drops undefined properties. A reconstructed spread
// may then insert rotation at the end. Compare named actions independently
// of property insertion order while keeping every roster in its original order.
function checkpointActionKey(policy:ScorePolicy,request:ScoreRequest) {
  const actions=JSON.parse(actionKey(policy,request)) as Record<string,unknown>
  return JSON.stringify(Object.keys(actions).sort().map(key=>[key,actions[key]]))
}
const sharedVariants = 22
const steadyLimit = (precision: ScoreRequest['options']['precision']) => precision==='high' ? 2 : 0
const menuLimit = (precision: ScoreRequest['options']['precision']) => precision==='high' ? 3 : 2
const sharedParents = (precision: ScoreRequest['options']['precision']) => precision === 'high' ? 12 : 6
const firstVariants = 5
function secondLimit(options: Pick<ScoreRequest['options'], 'goal' | 'maxSwaps'>) {
  return options.goal === 'easy' ? 13 : options.maxSwaps === 0 ? 8 : 7
}
function parentCount(precision: ScoreRequest['options']['precision']) {
  return precision === 'high' ? 8 : 4
}
function initialLimit(precision: ScoreRequest['options']['precision']) {
  const count = precision === 'high' ? (scoreSearch_policyPool_runtimeParameters.p003 as 96) : (scoreSearch_policyPool_runtimeParameters.p004 as 48)
  return count * 2
}

export function scoreSearchLimit(precision: ScoreRequest['options']['precision'], options: Pick<ScoreRequest['options'], 'goal' | 'maxSwaps'> = {}, allGoals = false) {
  const replacements=precision==='high'?4:2
  // A fixed menu (shared only) two optional finalists and a medium-only reserve comparison.
  if (allGoals) return initialLimit(precision) + sharedParents(precision)*(firstVariants+sharedVariants+replacements) + menuLimit(precision) + 2*steadyLimit(precision) + (precision==='medium'?4:3)
  if (options.goal === 'stable') options = { ...options, goal: 'easy' }
  return initialLimit(precision) + parentCount(precision) * (firstVariants + secondLimit(options)+replacements) + (options.goal==='easy'?2:0)
}

// Keep parents in the race. After the larger sample, also try a pair of
// replacements in the berry team and a rolling, cross-day ingredient reserve.
const adjustSeats = true
const reduceAttempts = true
type Allocation = { evidence:ParentEvidence, week:ReturnType<typeof weekPotential>, digest:string, anchorStart:number }
function neighbours(request: ScoreRequest, pool: ScorePolicy[], parents: number[], optimize: ReturnType<typeof optimizer>, second = false, allocation?:Allocation) {
  const high=request.options.precision==='high'
  const budgets=allocation && reduceAttempts ? proposalBudget(parents,pool,allocation.evidence,high) : new Map<number,number>()
  const seats:number[]=[]
  const box = new Map(request.box.map(p => [p.uid, p]))
  const seen = new Set(pool.map(p => actionKey(p,request)))
  const variants: ScorePolicy[] = []
  const add = (p: ScorePolicy) => {
    const key = actionKey(p,request)
    if (seen.has(key)) return false
    seen.add(key)
    variants.push(p)
    return true
  }
  const rankedParents = parents.map(id => pool[id]!)
  const starts = second ? annealingStarts(rankedParents.map(p => p.day[0]!)) : []
  const bySlot = new Map<number,string[]>()
  for (const id of parents) {
    const parent = pool[id]!
    if (!second) {
      add({ ...parent, adaptiveDay: true })
      add({ ...parent, planMeals: true })
      add({ ...parent, adaptiveDay: true, planMeals: true })
    } else if (parent.mealRecipeIds?.some(id => id != null)) {
      const reserveMeals = request.options.meals.length
      if (!parent.mealFallback) add({ ...parent, rollingReserve: true, reserveMeals })
      else add({ ...parent, reserveMeals, mealFallback: parent.mealFallback === 'surplus' ? 'available' : 'surplus' })
    }
    const slot = second ? 0 : parent.day.length - 1
    const primary = parent.day[slot]!
    let prior = bySlot.get(slot)
    if (!prior) {
      prior = [...new Set([...rankedParents, ...pool].flatMap(p => p.day[slot] ?? p.day[0]!))]
      bySlot.set(slot,prior)
    }
    const { preferred, shortlist } = optimize.pools(parent.recipeId)
    // Preserve parent order within the pools. Keep the other donors as
    // fallbacks for restricted teams and pairs that cannot be split up.
    const donors = new Set([...prior.filter(uid => preferred.has(uid)), ...shortlist, ...prior])
    if (second) {
      for (const variant of optimize(parent, id, !!request.allGoals && parents.indexOf(id)<2, starts,budgets.get(id))) {
        add(variant)
        if (request.allGoals && variant.responsive && id===parents[0]) {
          const {start,end}=scoreBounds(request.options)
          const weekend=5*1440+240
          if(start<weekend && weekend<end)add({...variant,responsiveFrom:weekend})
        }
      }
      if (request.allGoals || request.options.goal === 'easy') {
        // Try both the original and the cross-day reserve under a tighter
        // schedule. User limits remain hard upper bounds in the simulator.
        const reserved = parent.mealRecipeIds && !parent.mealFallback
          ? { ...parent, rollingReserve: true, reserveMeals: request.options.meals.length } : parent
        if ((request.options.maxSwaps ?? Infinity) > 1) {
          add({ ...parent, switchCap: 1 })
          add({ ...reserved, switchCap: 1 })
        }
        if ((request.options.maxSwaps ?? Infinity) > 2) add({ ...reserved, switchCap: 2 })
        if (parent.day.length > 1) add({ ...reserved, lowSwitchVariant: true, day: [parent.day.at(-1)!], foodTeamByMeal: undefined })
      }
      const incoming = [...donors].filter(uid => !primary.includes(uid))
      // Prefer pairs drawn together from the strongest schedules. Try a
      // different pair if the species restriction prevents this pairing.
      pairs: for (let i = primary.length - 1; i > 0; i--) {
        if (request.options.fixed?.some(uid => uid === primary[i] || uid === primary[i-1])) continue
        for (let j = 1; j < incoming.length; j++) {
          const team = [...primary]
          team[i - 1] = incoming[j - 1]!
          team[i] = incoming[j]!
          if (teamRestrictionError(team.map(member => box.get(member)!))) continue
          if (add({ ...parent, day: [team, ...parent.day.slice(1)],
            foodTeamByMeal: parent.foodTeamByMeal?.map(row => row === primary ? team : row) })) {
            if (allocation && !allocation.evidence.leaders.includes(id) && !parent.rotation && !parent.relief &&
              !parent.lowSwitchVariant && parent.switchCap==null && !parent.weeklyRecipes &&
              parents.some(other=>other!==id && pool[other]!.kind===parent.kind)) seats.push(variants.length-1)
            break pairs
          }
        }
      }
      continue
    }
    let swaps = 0
    for (let i = primary.length - 1; i >= 0 && swaps < 2; i--) {
      if (request.options.fixed?.includes(primary[i]!)) continue
      // The second crossover keeps a donor from a proven parent, even if
      // its support role is weak in both individual production rankings.
      for (const uid of swaps === 0 ? donors : prior) {
        if (primary.includes(uid)) continue
        const team = primary.map((member, j) => j === i ? uid : member)
        if (teamRestrictionError(team.map(member => box.get(member)!))) continue
        const day = parent.day.map((row, j) => j === slot ? team : row)
        const foodTeamByMeal = parent.foodTeamByMeal?.map(row => row === primary ? team : row)
        if (add({ ...parent, day, foodTeamByMeal })) { swaps++; break }
      }
    }
  }
  if(second)for(const policy of optimize.explore(rankedParents))add(policy)
  if (second && request.allGoals) {
    const limit=sharedParents(request.options.precision)
    for (const policy of optimize.crossSlot(pool,limit)) add(policy)
    for (const policy of optimize.relief(rankedParents,limit)) add(policy)
    // Only diversify menus when the measured parents disagree on the
    // roster. Reuse the same unique starts as the annealer, in rank order.
    let menus = menuLimit(request.options.precision)
    const pending = new Set(starts)
    for (const id of parents) {
      if (!pending.delete(pool[id]!.day[0]!)) continue
      const fixed = optimize.fixedMenu(pool[id]!)
      if (!fixed) continue
      // Reserve one serving and re-plan the next pair at each meal.
      if (add({...fixed,planMeals:true,reserveMeals:1})) menus--
      if (!menus) break
    }
    const steadyCount=steadyLimit(request.options.precision)
    if (steadyCount && parents.length) {
      const leaders:ScorePolicy[]=[]
      for (const fixed of optimize.steady(rankedParents)) {
        if (!fixed) continue
        const plan={...fixed,planMeals:true,reserveMeals:1}
        if (add(plan)) leaders.push(plan)
        if (leaders.length===steadyCount) break
      }
      for (const menu of optimize.weeklyMenus(leaders)) add(menu)
    }
  }
  if (allocation) {
    const decision=allocateWeek(allocation.week,request,pool,parents,allocation.evidence,variants,seats.reverse(),seen,p=>actionKey(p,request))
    if (adjustSeats) for (const pick of decision.picks) variants[pick.seat]=pick.policy
    // Use only slack in the existing second-round budget. Keep original
    // proposal IDs and the allocator's protected seats intact.
    const limit=sharedParents(request.options.precision)*(sharedVariants+(high?4:2))+
      menuLimit(request.options.precision)+2*steadyLimit(request.options.precision)
    allocation.anchorStart=pool.length+variants.length
    for (const plan of optimize.consensus(rankedParents,pool[0]!.day[0]!)) {
      if (variants.length>=limit) break
      add(plan)
    }
    allocation.digest=sha256(utf8(JSON.stringify([parents,allocation.evidence,[...budgets],seats,variants])))
  }
  return variants
}

function policyPool(request: ScoreRequest, profiles: Map<string, FastProfile>, original: ScoreRequest['box']) {
  const { settings, options: o } = request
  const candidates = request.box
  // Keep each retained member's random perturbation in the original eligible
  // Box order. Skipped slots draw only a number, never a production estimate.
  const slots = new Map(original.map((p,i) => [p.uid,i]))
  const draws = new Float64Array(original.length)
  if (!candidates.length) throw new Error('Box 中没有可参与规划的个体，请先添加并确认生产资料')
  const random = seededRandom(o.seed)
  const production=memberProduction(request)
  const ranked = candidates.map(p => {
    const result = production(p)
    const member = foodTeamCandidate(p, result)
    const { poke, candidate: { roles } } = member
    const batch: Record<number,number> = {}
    const quantity: Record<number,number> = {}
    for (const drop of selectedIngredientDrops(poke.ingredients,p.ingredientSlots,p.level)) {
      batch[drop.id] = (batch[drop.id] ?? 0) + drop.amount ** 2
      quantity[drop.id] = (quantity[drop.id] ?? 0) + drop.amount
    }
    for (const id in batch) batch[+id] = batch[+id]! / quantity[+id]!
    profiles.set(p.uid, { batch, specialty:poke.specialty, berryEnergy:result.berryEnergy,
      helps:result.helps, procs:result.skillProcs, skillEnergy:result.skillEnergy, direct:member.direct, ingredients:result.ingredients, natural:result.naturalIngredients, healer:roles.teamHeal,
      subs:member.subs,pot:roles.pot,crit:roles.crit })
    return { ...member, slot: slots.get(p.uid)! }
  })
  const snapshot = snapshotActivity(settings, 'week')
  const bounds = scoreBounds(o)
  const feasibleEnergy = new Map<number, number>()
  let allCategories = false
  for (let day = Math.floor((bounds.start - 240) / 1440); day * 1440 + 240 < bounds.end; day++) {
    const minute = Math.max(bounds.start, day * 1440 + 240)
    const activity = activityValues(snapshot.activity, settings.island, undefined, minute)
    const categories = activityRecipeCategories(activity, o.category)
    if (categories.some(category => category !== o.category)) allCategories = true
    const sunday = day === 6
    const pot = cookingPotCapacity(settings.potSize + activity.potCapacityBonus, sunday, settings.goodCamp, 0, activity.potSizeMultiplier)
    const meals = o.meals.filter(time => {
      const at = day * 1440 + scoreMealMinute(time)
      return at >= minute && at < bounds.end
    }).length
    for (const recipe of RECIPES) {
      if (!meals || recipe.mix || recipe.pot > pot || !categories.includes(recipe.category)) continue
      const energy = recipeEnergy(recipe, settings, activity.recipeEnergyModifiers) * activity.cookingEnergyMultiplier
      feasibleEnergy.set(recipe.id, (feasibleEnergy.get(recipe.id) ?? 0) + meals * energy)
    }
  }
  const recipes = RECIPES.filter(r => (allCategories || r.category === o.category) && !r.mix)
    .sort((a, b) => b.baseEnergy * recipeLevelMult(recipeLevelOf(settings, b.id)) - a.baseEnergy * recipeLevelMult(recipeLevelOf(settings, a.id)))
  const estimatedIngredient: Record<number, number> = {}
  const coverage = (recipe: typeof RECIPES[number]) => Math.min(...recipe.ingredients.map(ingredient => {
    estimatedIngredient[ingredient.id] ??= ranked.map(row => row.candidate.ingredients[ingredient.id] ?? 0)
      .sort((a, b) => b - a).slice(0, scoreSearch_policyPool_runtimeParameters.p002).reduce((sum, count) => sum + count, 0)
    return ((o.bag[ingredient.id] ?? 0) + estimatedIngredient[ingredient.id]!) / ingredient.count
  }))
  const accessible = [...recipes].sort((a, b) => Math.min(3, coverage(b)) - Math.min(3, coverage(a)))
  const recipeChoices = [...new Set(recipes.flatMap((recipe, index) => [recipe, accessible[index]!]))]
  // Pair ambitious expansion targets with recipes accessible without a pot skill.
  const attainable = recipes.filter(r => feasibleEnergy.has(r.id) && coverage(r) > 0)
    .map(recipe => ({ recipe, score: feasibleEnergy.get(recipe.id)! * Math.min(o.meals.length, coverage(recipe)) }))
    .sort((a, b) => b.score - a.score).map(entry => entry.recipe)
  const fixed = (o.fixed ?? []).map(uid => ranked.find(row => row.candidate.uid === uid)!.candidate)
  const team = createTeamSelector(fixed, o.bag, o.meals.length)
  const policies: ScorePolicy[] = []
  const count = initialLimit(o.precision) / 2
  const alternatives: ScorePolicy[] = []
  for (let index = 0; index < count; index++) {
    const recipeIndex = Math.floor(index / 3) % Math.min(recipeChoices.length, o.precision === 'high' ? (scoreSearch_policyPool_runtimeParameters.p005 as 12) : (scoreSearch_policyPool_runtimeParameters.p006 as 6))
    const recipe = recipeChoices[recipeIndex]
    const noise = index < (scoreSearch_policyPool_runtimeParameters.p007 as 6) ? 0 : index < (scoreSearch_policyPool_runtimeParameters.p008 as 24) ? (scoreSearch_policyPool_runtimeParameters.p009 as 0.45) : (scoreSearch_policyPool_runtimeParameters.p010 as 1.2)
    const scores = (kind: 'berry' | 'food' | 'sleep' | 'settle') => {
      for (let i = 0; i < draws.length; i++) draws[i] = random()
      return ranked.map(r => {
        const { direct: berry, support, candidate } = r
        const value = kind === 'settle' ? (r.subs.includes('sleepExp') ? (scoreSearch_policyPool_runtimeParameters.p013 as 30000) : 0) + berry * (scoreSearch_policyPool_runtimeParameters.p014 as 0.2)
          : kind === 'food' ? candidate.score
          : kind === 'sleep' ? berry + r.poke.carry * 100 + support * (scoreSearch_policyPool_runtimeParameters.p017 as 0.5) : berry + support
        return { ...candidate,
          score: value * (1 + (draws[r.slot]! - (scoreSearch_policyPool_runtimeParameters.p018 as 0.5)) * noise) }
      })
    }
    const supportVariants = [[], ['pot'], ['crit'], ['pot', 'crit']] as const
    const support = supportVariants[Math.floor(index / policyKinds.length) % supportVariants.length]!
    const berryScores = scores('berry'), foodScores = scores('food')
    const berryTeam = team(berryScores, 'include'), foodTeam = team(foodScores, 'include', recipe, support)
    const sleepScores = scores('sleep')
    const withHealer = team(sleepScores, 'include')
    const withoutHealer = team(sleepScores, 'exclude')
    const phase = index + Math.floor(index / policyKinds.length)
    const sleepTeam = (value: number) => value % 2 === 0 || !withoutHealer.length ? withHealer : withoutHealer
    const sleep = [sleepTeam(phase), sleepTeam(Math.floor(phase / 2))]
    const containsHealer = (team: string[]) => team.some(uid => sleepScores.find(candidate => candidate.uid === uid)?.roles.teamHeal)
    const canCompareNightRotation = withoutHealer.length === withHealer.length && withHealer.some(uid =>
      sleepScores.find(candidate => candidate.uid === uid)?.roles.teamHeal)
    const style = index % policyKinds.length
    const alternateRecipe = recipeChoices[recipeIndex + 1]
    const mealRecipeIds = style !== 0 && recipe ? o.meals.map((_, meal) =>
      style === 3 && alternateRecipe && meal === o.meals.length - 1 ? alternateRecipe.id : recipe.id) : undefined
    const foodTeamByMeal = style === 3 && alternateRecipe ? [
      foodTeam, foodTeam, team(scores('food'), 'include', alternateRecipe, support),
    ] : undefined
    const day = style === 0 ? [berryTeam] : style === 2 ? [foodTeam] : [berryTeam, foodTeam]
    const dayAlternates = [
      team(scores('berry'), 'exclude'), team(scores('food'), 'exclude', recipe),
    ]
    const selfHealing = team(scores('berry').filter(candidate => candidate.roles.selfHeal))
    if (index % 8 === 7 && selfHealing.length === scoreSearch_policyPool_runtimeParameters.p002) day[0] = selfHealing
    policies.push({ kind: policyKinds[style], day, foodTeamByMeal, dayAlternates, allowHealerRest: index % 3 !== 0,
      sleep, sleepWithHealer: sleep.map(containsHealer),
      sleepAfterCollect: o.device && index % 3 === 2 && canCompareNightRotation
        ? sleep.map(team => team === withHealer ? withoutHealer : withHealer) : undefined,
      collectMode: style === 0 ? 'none' : style === 1 ? 'targeted' : 'all',
      mealRecipeIds,
      settle: [team(scores('settle')), team(scores('settle'))], recipeId: style === 0 ? null : recipe?.id ?? null,
      reserveMeals: scoreSearch_config_ruleCatalogs.policyPoolList0.values[Math.floor(index / (scoreSearch_policyPool_runtimeParameters.p019 as 6)) % (scoreSearch_policyPool_runtimeParameters.p020 as 4)]!, rotateMinutes: scoreSearch_config_ruleCatalogs.policyPoolList1.values[index % (scoreSearch_policyPool_runtimeParameters.p021 as 4)]!, fill: index % 3 !== 0, juiceAt: scoreSearch_config_ruleCatalogs.policyPoolList2.values[index % (scoreSearch_policyPool_runtimeParameters.p022 as 4)]! })

    // A second pass varies the line-up independently of the noise and expansion targets.
    const base = policies[index]!
    const round = Math.floor(index / policyKinds.length)
    const mealFallback = round % 2 ? 'surplus' : 'available'
    if (style === 0) {
      // Try a legal replacement for each starter, including the healer.
      const omitted = berryTeam[round % berryTeam.length]
      const replacement = team(berryScores.filter(row => row.uid !== omitted))
      alternatives.push({ ...base, mealFallback, collectMode: 'all',
        day: [replacement.length === berryTeam.length ? replacement : berryTeam] })
    } else {
      const target = attainable.length ? attainable[round % attainable.length] : recipe
      if (!target) continue
      const food = team(foodScores, round % 2 ? 'any' : 'include', target, support.filter(role => role !== 'pot'))
      const dinner = style === 3 && recipe ? recipe : target
      const meals = o.meals.map((_, i) => i === o.meals.length - 1 ? dinner.id : target.id)
      alternatives.push({ ...base, mealFallback, recipeId: target.id, mealRecipeIds: meals,
        day: style === 2 ? [food] : [berryTeam, food],
        foodTeamByMeal: dinner === target ? undefined : meals.map(id => id === target.id ? food : foodTeam),
        dayAlternates: [dayAlternates[0]!, team(foodScores, 'exclude', target)],
        reserveMeals: style === 1 ? 1 : base.reserveMeals, fill: true })
    }
  }
  // Interleave strategy families before deduplication.
  const unique = new Map<string, ScorePolicy>()
  for (let i = 0; i < policies.length; i += policyKinds.length) {
    for (const pool of [policies, alternatives]) {
      for (const option of pool.slice(i, i + policyKinds.length)) unique.set(JSON.stringify(option), option)
    }
  }
  // Reuse the eligible, unperturbed candidates and fixed starters for the
  // pre-rotation recipe. No extra production runs or search random draws.
  const foodCandidates = ranked.map(row => row.candidate)
  const selectFoodTeam: SelectFoodTeam = recipe => team(foodCandidates, 'include', recipe)
  return { policies: [...unique.values()], selectFoodTeam }
}
// Keep final ranking and all its paired controls disjoint from screening.
const reviewSeed = (request: ScoreRequest, index: number) => request.options.seed + (1000 + index) * 7919
function reviewSample(trace:ScoreTrace) {
  const {total,berry,zone,skill,cooking,cookedByDay,skillReleases,rollbackSensitive,decayApplied}=trace
  return {total,berry,zone,skill,cooking,cookedByDay,skillReleases,rollbackSensitive,decayApplied,
    swaps:Math.max(0,trace.segments.length-1)}
}
type ReviewSample=ReturnType<typeof reviewSample> & { maximum?:number, reliefUsed?:boolean }
function swapSummary(trace:ScoreTrace) {
  let day=-Infinity, daily=0, maximum=0
  for(let j=1;j<trace.segments.length;j++){
    const next=Math.floor((trace.segments[j]!.start-240)/1440)
    if(day!==next){day=next;daily=0}
    maximum=Math.max(maximum,++daily)
  }
  return {maximum,swaps:Math.max(0,trace.segments.length-1)}
}
function evaluate(request: ScoreRequest, run: ReturnType<typeof createScoreSimulator>, policy: ScorePolicy, iterations: number, rollback = 1, record = false, reuse?: (number | null)[], decay?: ([number,number] | null)[], supplied?: ReviewSample[], totals?:number[], offset=0): ScoreSolution {
  // Seed zero owns the detailed trace. Reduce all other samples in seed
  // order, even if helpers finish out of order or only one shard arrives.
  const first=run(policy,reviewSeed(request,offset),rollback,record && !offset)
  const traces=Array.from({length:iterations},(_,i)=>i===0 ? reviewSample(first) :
    supplied?.[i] ?? reviewSample(run(policy,reviewSeed(request,offset+i),rollback,false)))
  if(totals)for(const t of traces)totals.push(t.total)
  if (reuse) for (const trace of traces) reuse.push(trace.rollbackSensitive === false ? trace.total : null)
  const distribution = scoreDistribution(traces.map(t => t.total))
  const average = (key: 'berry' | 'zone' | 'skill' | 'cooking') => traces.reduce((sum, t) => sum + t[key], 0) / iterations
  const mealDistribution: NonNullable<ScoreSolution['mealDistribution']> = {}
  if (record) {
    const planned = new Set((policy.weeklyRecipes ? Object.values(policy.weeklyRecipes) : policy.mealRecipeIds ?? [policy.recipeId]).filter(id => id != null))
    const { start, end } = scoreBounds(request.options)
    const mealDays: number[] = []
    for (let day = Math.floor((start - 240) / 1440); day * 1440 + 240 < end; day++) {
      if (request.options.meals.some(meal => day * 1440 + scoreMealMinute(meal) >= start && day * 1440 + scoreMealMinute(meal) < end)) mealDays.push(day)
    }
    for (const id of planned) {
      const counts: Record<number, number> = {}
      for (const trace of traces) for (const day of mealDays) {
        const count = trace.cookedByDay?.[day]?.[id] ?? 0
        counts[count] = (counts[count] ?? 0) + 1
      }
      mealDistribution[id] = counts
    }
  }
  if (decay) for (const t of traces) decay.push(t.decayApplied ? null : [t.total,t.skillReleases ?? 0])
  return { policy, ...distribution,
    averageSwaps: traces.reduce((n,t) => n + t.swaps,0) / iterations,
    berry: average('berry'), zone: average('zone'), skill: average('skill'), cooking: average('cooking'), simulations: iterations, trace: first, sensitivity: [], mealDistribution,
    skillReleases: traces.reduce((sum, trace) => sum + (trace.skillReleases ?? 0), 0) / iterations }
}
export function scoreSearchProgress(state: ScoreCheckpoint & { policies?: ScorePolicy[], preview?: ScoreResult }) {
  const { policies: _pool, preview, ...checkpoint } = state
  return { type: 'progress' as const, checkpoint, completed: checkpoint.completed, total: checkpoint.total, ...(preview ? {preview} : {}) }
}

// Stop only new challengers that consistently trail enough fully measured
// plans on the same seeds. Never shorten a finalist or a paired control.
export function trailingCandidate(totals: number[], references: ScoreTrial[], needed: number, protectStable = false) {
  if (totals.length < 4) return false
  const variance = protectStable ? scoreVariance(totals) : undefined
  let ahead = 0
  for (const ref of references) {
    if (ref.stopped || ref.count <= totals.length) continue
    if (!totals.every((x,i) => x < ref.totals[i]! * 0.95)) continue
    // Even a uniformly lower-scoring plan can win on stability.
    if (variance != null && variance < scoreVariance(ref.totals.slice(0, totals.length))) continue
    if (++ahead >= needed) return true
  }
  return false
}

function trialStats(t: ScoreTrial) {
  const mean = t.sum / t.count
  return { mean, variance: scoreVariance(t.totals, mean), p10: percentile10(t.totals), swaps: t.swaps / t.count }
}

function screen(trials: ScoreTrial[], policies: ScorePolicy[], limit: number, diversify: boolean, goal: ScoreRequest['options']['goal']) {
  if (limit <= 0) return []
  const ranked = rankPlans(trials.filter(t => !t.stopped).sort((a,b) => a.id - b.id), goal, trialStats)
  const selected = new Set<ScoreTrial>()
  // The reference maximum must survive or the 95% floor drifts between rounds.
  if (goal === 'easy' && ranked.length) selected.add(ranked.reduce((a,b) => a.sum/a.count >= b.sum/b.count ? a : b))
  if (diversify) {
    for (const kind of policyKinds) {
      const best = ranked.find(t => policies[t.id]!.kind === kind)
      if (best && selected.size < limit) selected.add(best)
    }
  }
  // Different policy flags can produce identical scores on *every* seed.
  // Give distinct outcomes first refusal, retaining ties to fill small pools.
  const seen = new Set([...selected].map(t => t.totals.join(',')))
  for (const row of ranked) {
    if (selected.size >= limit) break
    const signature = row.totals.join(',')
    if (seen.has(signature)) continue
    seen.add(signature)
    selected.add(row)
  }
  for (const row of ranked) {
    if (selected.size >= limit) break
    selected.add(row)
  }
  return ranked.filter(t => selected.has(t))
}

const objectives = ['maximum','stable','easy'] as const

// One evaluation per policy and seed. Keep the mean leader (the easy-mode
// reference), the lowest variance and the lowest-switch competitive option.
export function paretoTrials(rows:ScoreTrial[]) {
  const metrics=rows.filter(t=>!t.stopped && t.count).map(t=>({
    t,mean:t.sum/t.count,variance:scoreVariance(t.totals,t.sum/t.count),cost:t.swaps/t.count
  }))
  return metrics.filter(a=>!metrics.some(b=>b.mean>=a.mean && b.variance<=a.variance && b.cost<=a.cost &&
    (b.mean>a.mean || b.variance<a.variance || b.cost<a.cost))).map(a=>a.t)
}

// One-sided paired upper bound for the margin below the easy threshold.
// This is a screening heuristic, not a confidence guarantee after selection.
export function pairedBehind(totals:number[],swaps:number,refs:ScoreTrial[],needed:number) {
  const n=totals.length
  if (n<6) return false
  const variance=scoreVariance(totals)
  let ahead=0
  for (const ref of refs) {
    if (ref.stopped || ref.count<=n || ref.swaps/ref.count>swaps/n) continue
    // Most references fail the margin. Avoid a temporary array per pair,
    // retaining the original summation order at both decision boundaries.
    let sum=0
    for (let i=0;i<n;i++) sum+=totals[i]!-0.95*ref.totals[i]!
    const mean=sum/n
    if (mean>=0) continue
    let squares=0
    for (let i=0;i<n;i++) squares+=(totals[i]!-0.95*ref.totals[i]!-mean)**2
    const se=Math.sqrt(squares/(n*(n-1)))
    if (mean+3*se>=0 || variance<scoreVariance(ref.totals.slice(0,n))) continue
    if (++ahead>=needed) return true
  }
  return false
}

// A low-variance plan can still be far below the stable and easy cutoffs.
// Require its best observed result to trail even the worst of each full
// reference by over 5%. Protect plans with fewer swaps.
function dominatedPrefix(totals:number[],swaps:number,refs:ScoreTrial[],needed:number,count:number) {
  const ceiling=Math.max(...totals)
  let ahead=0
  for (const ref of refs) {
    if (ref.stopped || ref.count!==count || ref.swaps/count>swaps/totals.length) continue
    if (ref.totals.every(score=>ceiling<score*0.95) && ++ahead>=needed) return true
  }
  return false
}

// Recheck paired evidence as high-precision samples arrive. Resume validation
// must use exactly the same stopping rule and only earlier completed trials.
function stopChallenger(totals:number[],swaps:number,refs:ScoreTrial[],needed:number,count:number,request:ScoreRequest,policies:ScorePolicy[],id:number) {
  const n=totals.length
  const shared=!!request.allGoals
  if (n===count/2 && trailingCandidate(totals,refs,needed,shared || request.options.goal==='stable')) return true
  if (!shared || n>=count || (n!==3 && n%2!==0)) return false
  if (n===3 && dominatedPrefix(totals,swaps,refs,needed,count)) return true
  const high=request.options.precision==='high'
  // With only two seeds remaining, finish the high-precision challenger.
  // Checkpoint validation uses this same stopping rule.
  if (high && n===10) return false
  if (high && n===3 && policies[id]?.rotation && !hasSampledRotation(refs,policies,id,n)) return false
  if (clearShortlistGap(totals,swaps,refs,count,policies,id,high)) return true
  return n>=6 && pairedBehind(totals,swaps,refs,needed)
}

// With only eight screening seeds, a new fixed team can win the easy
// tie-break and evict both the old easy leader and a strong rotation.
// Open the shared seats only if the new group improves the mean leader.
export function rotationContenders(rows:ScoreTrial[],anchorStart:number) {
  if (!Number.isFinite(anchorStart)) return rows
  const original=rows.filter(t=>t.id<anchorStart)
  let prior=-Infinity, challenger=-Infinity
  for (const t of rows) {
    if (t.stopped || !t.count) continue
    if (t.id<anchorStart) prior=Math.max(prior,t.sum/t.count)
    else challenger=Math.max(challenger,t.sum/t.count)
  }
  return challenger>prior || prior===-Infinity ? rows : original
}

function multiScreen(rows: ScoreTrial[], pool: ScorePolicy[], limit: number, quota: number, diversify = false, finalRegular = false) {
  if (!limit) return []
  const lists = objectives.map(goal => screen(rows,pool,limit,diversify,goal))
  const primary = rows.filter(t => pool[t.id]!.switchCap == null && !pool[t.id]!.lowSwitchVariant)
  const leaders = new Set(lists.flatMap(list=>list.slice(0,1)))
  // A new primary variant must not evict a strong low-switch runner-up.
  // Reserve distinct outcomes, leaving the rotation lane and budget intact.
  if (finalRegular && limit >= 4) {
    const runnerUp = lists[0]![1]
    if (runnerUp) leaders.add(runnerUp)
    // screen(easy) prepends the maximum as a reference for the 95% floor.
    const easy = rankPlans(rows, 'easy', trialStats)[0]
    if (easy) leaders.add(easy)
  }
  const selected = new Set<ScoreTrial>()
  // A full primary quota used to crowd out the best low-switch or low-variance
  // option. Keep the established order whenever the leaders already fit.
  for (const row of screen(primary,pool,Math.min(limit,quota),diversify,'maximum')) {
    if (leaders.has(row) || selected.size + leaders.size < limit) selected.add(row)
    leaders.delete(row)
  }
  for (const list of [lists[1]!,lists[2]!,lists[0]!]) {
    if (selected.size>=limit) break
    if (list[0]) selected.add(list[0])
  }
  if (finalRegular) for (const row of leaders) if (selected.size < limit) selected.add(row)
  const frontier=paretoTrials(rows)
  if (limit>=4 && frontier.length) {
    // Reserve a seat for a non-dominated compromise after the goal leaders.
    const compromise=frontier.filter(t=>!selected.has(t)).sort((a,b)=>
      a.swaps/a.count-b.swaps/b.count || b.sum/b.count-a.sum/a.count)[0]
    if (compromise && selected.size<limit) selected.add(compromise)
  }
  if (selected.size === limit) return [...selected]
  for (let i=0; i<limit; i++) for (const list of [lists[1]!,lists[2]!,lists[0]!]) {
    if (list[i]) selected.add(list[i]!)
    if (selected.size >= limit) return [...selected]
  }
  return [...selected]
}

// Keep the mean leader's daytime and meal decisions. Test whether its
// primary team can cover sleep too, without imposing a new switch limit.
function overnightPolicy(source:ScorePolicy, request:ScoreRequest, profiles:ReadonlyMap<string,Pick<FastProfile,'healer'>>) {
  if(source.rotation)return // Timed rotations override the sleep roster.
  const main=source.day[0]!
  const active=source.sleep.slice(0,request.options.splitSleep?2:1)
  if(!active.some((team,i)=>source.sleepAfterCollect?.[i] || team.length!==main.length ||
    team.some((uid,j)=>uid!==main[j])))return
  const healer=main.some(uid=>profiles.get(uid)?.healer)
  return {...source,sleep:source.sleep.map(()=>main),
    sleepWithHealer:source.sleep.map(()=>healer),sleepAfterCollect:undefined}
}

// Advance the following roster to an existing collection node. Never insert
// new nodes, move the initial roster or change a meal/settlement decision.
export function simplifyRotation(source:ScorePolicy, request:ScoreRequest) {
  if(!source.rotation || source.responsive)return
  const sleeps=scoreSleeps(request.options,request.settings)
  const entries=Object.entries(source.rotation).sort(([a],[b])=>Number(a)-Number(b))
  const rotation:NonNullable<ScorePolicy['rotation']>={}
  let last:string[]|undefined
  const active=(team:string[])=>last && last.length===team.length && team.every(uid=>last!.includes(uid))
  for(const [i,[minute,team]] of entries.entries()){
    // A roster brought forward already owns its original interval. Advancing
    // the next one again would merely move a chain of short switches earlier.
    if(active(team))continue
    const next=entries[i+1]
    // Sleep may start between collection nodes (including a daytime nap).
    // Preserve its entire production interval and the settlement roster.
    const advance=i>0 && next && Number(next[0])-Number(minute)<=180 &&
      !sleeps.some(s=>s.start<Number(next[0]) && s.end>Number(minute))
    const chosen=advance ? next[1] : team
    if(active(chosen))continue
    rotation[Number(minute)]=chosen
    last=chosen
  }
  if(Object.keys(rotation).length<entries.length)return {...source,rotation}
}

type EasySources=Omit<NonNullable<ScoreCheckpoint['easyReview']>,'count'>
function easySources(solutions:(RankedPlan & {simulations?:number})[], request:ScoreRequest):EasySources|undefined {
  if(!request.allGoals && request.options.goal!=='easy')return
  const easy=rankedSolutions(solutions,'easy')[0]
  if(!easy)return
  const maximum=rankedSolutions(solutions,'maximum')[0]!
  // Freeze admission decisions before a boundary extension can move the floor.
  const stable=!!request.allGoals && request.options.precision==='medium' &&
    solutions.filter(s=>s.mean>easy.mean).length<2
  if(!easy.averageSwaps && (!request.allGoals || maximum!==easy && !stable))return
  const fixedMenu=maximum===easy && easy.simulations===reviewCount(request.options.precision)
  return {maximum:solutions.indexOf(maximum),easy:solutions.indexOf(easy),fixedMenu,stable}
}
export function overnightCandidate(solutions:RankedPlan[],request:ScoreRequest,profiles:ReadonlyMap<string,Pick<FastProfile,'healer'>>,
  sources=easySources(solutions,request)) {
  if(!sources || !solutions[sources.easy]!.averageSwaps)return
  const policy=overnightPolicy(solutions[sources.maximum]!.policy,request,profiles)
  if(!policy)return
  const key=actionKey(policy,request)
  if(!solutions.some(s=>actionKey(s.policy,request)===key))return policy
}
export function easyCandidates(solutions:RankedPlan[],request:ScoreRequest,profiles:ReadonlyMap<string,Pick<FastProfile,'healer'>>,
  sources=easySources(solutions,request)) {
  if(!sources || !solutions[sources.easy]!.averageSwaps)return []
  const easy=solutions[sources.easy]!.policy
  const night=overnightCandidate(solutions,request,profiles,sources)
  const candidates: ScorePolicy[] = night ? [night] : []
  const variant=easy.rotation ? simplifyRotation(easy,request) : overnightPolicy(easy,request,profiles)
  if(variant){
    const key=actionKey(variant,request)
    if(!solutions.some(s=>actionKey(s.policy,request)===key) && (!night || actionKey(night,request)!==key))
      candidates.push(variant)
  }
  return candidates
}

// Keep enough initial finalists on the primary engine to overlap helper
// startup. Helpers never own a checkpoint or the detailed seed-zero trace.
export type ReviewBatch = {
  fingerprint:string, first:number, policies:ScorePolicy[], iterations:number, from:number, to:number
  phase?:Exclude<ScoreCheckpoint['phase'],'review'>
}
const reviewCount=(precision:ScoreRequest['options']['precision']):number=>precision==='high'?100:50
function screenCounts(high:boolean) {
  return {search:3,shortlist:high?12:8,refine:high?30:20}
}
function reviewOne(request:ScoreRequest, run:ReturnType<typeof createScoreSimulator>, policy:ScorePolicy, supplied?:ReviewSample[], iterations=reviewCount(request.options.precision)) {
  const reuse:(number|null)[]=[], decay:([number,number]|null)[]=[]
  const totals:number[]=[]
  const solution=evaluate(request,run,policy,iterations,1,true,reuse,decay,supplied,totals)
  return {reuse,decay,solution,totals}
}
export function reviewBatch(state:ScoreCheckpoint & {policies:ScorePolicy[]},
  precision:ScoreRequest['options']['precision']='medium', lane=0, lanes=1):ReviewBatch|undefined {
  if (state.index!==0) return
  return remainingReviewBatch(state,precision,lane,lanes)
}
function remainingReviewBatch(state:ScoreCheckpoint & {policies:ScorePolicy[]},
  precision:ScoreRequest['options']['precision'],lane:number,lanes:number):ReviewBatch|undefined {
  if (state.phase!=='review' || state.trials.length-state.index<4) return
  if ((lanes!==1 && lanes!==2) || !Number.isInteger(lane) || lane<0 || lane>=lanes) return
  // Leave the first fifth of each split policy local, including seed zero.
  const localShare=0.2
  const first=state.index+Math.ceil((state.trials.length-state.index)/(1+lanes*(1-localShare)))
  const iterations=reviewCount(precision)
  const boundary=(i:number)=>Math.round(iterations*(localShare+(1-localShare)*i/lanes))
  return {fingerprint:state.fingerprint,first,iterations,from:boundary(lane),to:boundary(lane+1),
    policies:state.trials.slice(first).map(t=>state.policies[t.id]!)}
}
// Dispatch once per immutable candidate pool. The primary engine takes
// the front of the list. Helpers evaluate disjoint contiguous tails.
export class ScoreWorkQueue {
  private pool=''
  plan(state:ScoreCheckpoint & {policies:ScorePolicy[]}, request:ScoreRequest, lanes:number):ReviewBatch[] {
    if(lanes<1 || lanes>2)return []
    const pool=state.phase+'/'+state.policyCount
    if(pool===this.pool)return []
    this.pool=pool
    const precision=request.options.precision
    if(state.phase==='review'){
      const jobs:ReviewBatch[]=[]
      for(let lane=0;lane<lanes;lane++){
        const job=remainingReviewBatch(state,precision,lane,lanes)
        if(job)jobs.push(job)
      }
      return jobs
    }
    const phase=state.phase
    const iterations=screenCounts(precision==='high')[phase]
    const end=state.trials.length
    const from=state.trials[end-1]?.count
    if(from==null || from>=iterations)return []
    let start=end
    while(start>state.index && state.trials[start-1]!.count===from)start--
    // All-goal challengers can stop after the first three seeds. Do not speculate
    // beyond that point or let helpers decide which ones are promoted.
    const to=phase==='shortlist' && from===0 ? (request.allGoals ? 3 : iterations/2) : iterations
    const width=Math.floor((end-start)/(lanes+1))
    if(width<2)return []
    return Array.from({length:lanes},(_,lane)=>{
      const first=end-(lanes-lane)*width
      return {phase,first,from,to,iterations,fingerprint:state.fingerprint,
        policies:state.trials.slice(first,first+width).map(t=>state.policies[t.id]!)}
    })
  }
}
export function createScoreHelper(input:ScoreRequest) {
  const request={...input,settings:snapshotActivity(input.settings,'week')}
  const fingerprint=scoreFingerprint(request)
  request.box=fastRoster(scoreCandidates(request.box).candidates, request.options)
  const run=createScoreSimulator(request,true,undefined,true)
  run.track([])
  return (batch:ReviewBatch)=>{
    const count=batch.phase ? screenCounts(request.options.precision==='high')[batch.phase] : reviewCount(request.options.precision)
    if (fingerprint!==batch.fingerprint || count!==batch.iterations ||
        !Number.isInteger(batch.from) || !Number.isInteger(batch.to) || batch.from<(batch.phase?0:1) ||
        batch.from>=batch.to || batch.to>count) throw Error('Resource revision mismatch')
    if (batch.phase==='shortlist' || batch.phase==='refine') run.branches(batch.policies)
    else run.clearPrefixes()
    return {...batch, samples:batch.policies.map(policy=>Array.from({length:batch.to-batch.from},(_,i):ReviewSample=>{
      const index=batch.from+i
      const seed=batch.phase ? request.options.seed+index*7919 : reviewSeed(request,index)
      const trace=run(policy,seed,1,false)
      const sample:ReviewSample=reviewSample(trace)
      if(batch.phase){
        sample.maximum=swapSummary(trace).maximum
        if(policy.relief) sample.reliefUsed=trace.reliefUsed
        sample.cookedByDay={}
      }
      return sample
    }))}
  }
}
export function runReviewBatch(input:ScoreRequest,batch:ReviewBatch) {
  return createScoreHelper(input)(batch)
}
export type ReviewRows=ReturnType<typeof runReviewBatch>
function validSample(x:ReviewSample) {
  return x && [x.total,x.berry,x.zone,x.skill,x.cooking].every(Number.isFinite) &&
    x.total===x.berry+x.zone+x.skill+x.cooking &&
    Number.isSafeInteger(x.swaps) && x.swaps>=0 && Number.isSafeInteger(x.skillReleases) &&
    typeof x.rollbackSensitive==='boolean' && typeof x.decayApplied==='boolean' &&
    x.cookedByDay && typeof x.cookedByDay==='object' && !Array.isArray(x.cookedByDay) &&
    Object.values(x.cookedByDay).every(day=>day && typeof day==='object' && !Array.isArray(day) &&
      Object.values(day).every(n=>Number.isSafeInteger(n) && n>=0))
}
export class ReviewBuffer {
  private readonly screening=new Map<number,{job:ReviewBatch,samples:ReviewSample[]}>()
  takeTrial(state:ScoreCheckpoint, policy:ScorePolicy) {
    const row=this.screening.get(state.index)
    if(!row)return
    this.screening.delete(state.index)
    const {job}=row
    if(job.phase===state.phase && job.fingerprint===state.fingerprint && job.from===state.trials[state.index]!.count &&
       JSON.stringify(job.policies[state.index-job.first])===JSON.stringify(policy))return row
  }
  clearScreening(){this.screening.clear()}
  private readonly results=new Map<number,{fingerprint:string,policy:string,samples:ReviewSample[]}>()
  private consumed=0
  accept(job:ReviewBatch,rows:ReviewRows) {
    if (!rows || rows.phase!==job.phase || rows.fingerprint!==job.fingerprint || rows.first!==job.first ||
        rows.iterations!==job.iterations || rows.from!==job.from || rows.to!==job.to ||
        !Array.isArray(rows.samples) || rows.samples.length!==job.policies.length ||
        !Array.isArray(rows.policies) || rows.policies.length!==job.policies.length) return
    rows.samples.forEach((samples,i)=>{
      const slot=job.first+i
      if(slot<this.consumed || !Array.isArray(samples) || samples.length!==job.to-job.from ||
         !samples.every(validSample))return
      const policy=JSON.stringify(job.policies[i])
      if(JSON.stringify(rows.policies[i])!==policy)return
      if(job.phase){
        if(samples.every(x=>Number.isSafeInteger(x.maximum) && x.maximum!>=0 && x.maximum!<=x.swaps))
          this.screening.set(slot,{job,samples})
        return
      }
      const entry=this.results.get(slot)??{fingerprint:job.fingerprint,policy,samples:new Array<ReviewSample>(job.iterations)}
      if(entry.fingerprint!==job.fingerprint || entry.policy!==policy || entry.samples.length!==job.iterations)return
      samples.forEach((sample,j)=>{entry.samples[job.from+j]??=sample})
      this.results.set(slot,entry)
    })
  }
  take(index:number,policy:ScorePolicy,fingerprint:string,iterations:number) {
    const entry=this.results.get(index)
    if (!entry) {
      // Missing shards are immediately recomputed. Ignore any late reply
      // for this slot rather than retaining it through the control runs.
      this.consumed=Math.max(this.consumed,index+1)
      return
    }
    if (entry.fingerprint!==fingerprint || entry.samples.length!==iterations ||
        entry.policy!==JSON.stringify(policy)) return
    this.results.delete(index)
    this.consumed=index+1
    return entry.samples
  }
}

/** Coalesce short screening steps before crossing a Worker/native bridge.
 * Return immediately at pool boundaries for helper dispatch, and keep
 * partial seeds, previews and review checkpoints independently resumable. */
export function* scoreWorkerSteps(request: ScoreRequest, reviews: ReviewBuffer) {
  const steps = scoreSearchSteps(request, undefined, reviews)
  let lastPhase: ScoreCheckpoint['phase'] | undefined
  let lastPool = 0, deadline = 0
  for (;;) {
    const next = steps.next()
    if (next.done) return next.value
    const state = next.value
    if (state.phase === 'review' || state.partial || state.phase !== lastPhase ||
        state.policyCount !== lastPool || Date.now() >= deadline) {
      lastPhase = state.phase
      lastPool = state.policyCount
      yield state
      deadline = Date.now() + 24
    }
  }
}

// Keep this outside the generator. After minification, Babel can lift a
// control-loop local over a same-named nested function in the WeChat Worker.
function canPairMenu(request:ScoreRequest, leader?:RankedPlan) {
  return request.allGoals && request.options.precision==='medium' && leader?.averageSwaps===0 &&
    leader.policy?.lowSwitchVariant && leader.policy.planMeals
}

// Use the original common prefix so a boundary extension cannot change
// the source when a paused search reconstructs the optional finalists.
function pairedMenu(base:ScoreCheckpoint['solutions'],totals:number[][],leader:number,n:number) {
  const scores=base.map((s,i)=>{
    const values=totals[i]!.slice(0,n)
    const mean=values.reduce((sum,x)=>sum+x,0)/n
    return {policy:s.policy,mean,variance:scoreVariance(values,mean)}
  })
  const best=scores[leader]!
  const rival=scores.filter(({policy:p,mean,variance})=>mean>=best.mean*.95 && variance<best.variance &&
    !p.relief && !p.rotation && !p.planMeals && !p.rollingPlan && p.day.length===1 && p.recipeId==null)
    .sort((a,b)=>b.mean-a.mean)[0]
  if(rival)return {...rival.policy,planMeals:true}
}

// Drop only daytime visits shorter than one collection. Unlike the easy
// simplification this keeps the previous producer until the next change.
function skipBriefVisit(p:ScorePolicy,request:ScoreRequest):ScorePolicy|undefined {
  if(!p.rotation || p.responsive || !p.weeklyRecipes)return
  const entries=Object.entries(p.rotation)
  const sleeps=scoreSleeps(request.options,request.settings)
  const rotation:NonNullable<ScorePolicy['rotation']>={}
  let last:string[]|undefined
  let skipped=false
  for(const [i,[at,team]] of entries.entries()){
    const next=entries[i+1]
    if(last && next && +next[0]-Number(at)<request.options.collectMinutes &&
        !sleeps.some(s=>s.start<+next[0] && s.end>Number(at))){
      skipped=true
      continue
    }
    if(last && last.length===team.length && team.every(uid=>last!.includes(uid)))continue
    last=rotation[+at]=team
  }
  if(skipped)return {...p,rotation}
}

function closingShift(p:ScorePolicy,request:ScoreRequest,profiles:ReadonlyMap<string,FastProfile>):ScorePolicy|undefined {
  const o=request.options
  if(p.day.length!==1 || p.relief || p.responsive || p.dayAlternates || o.maxSwaps===0 ||
      p.switchCap===0 || o.carryMeals || !o.meals.length)return
  const {start,end}=scoreBounds(o)
  const home=p.day[0]!
  if(p.rotation && (Object.keys(p.rotation).length!==1 || !p.rotation[start]?.every(id=>home.includes(id))))return
  if(p.sleep.some(team=>team.length!==home.length || !team.every(id=>home.includes(id))))return
  const lastMeal=Math.floor((end-1-240)/1440)*1440+Math.max(...o.meals.map(scoreMealMinute))
  if(lastMeal<start || lastMeal>=end)return
  const step=o.collectMinutes
  // Preserve recovery until the last daytime collection. Do not create
  // a new visit during sleep, or change the supply for any remaining meal.
  const sleep=scoreSleeps(o,request.settings).find(s=>s.end>lastMeal)
  const until=sleep?.start??end
  const at=start+Math.floor((until-start-1)/step)*step
  if(at<=lastMeal || at-start<(o.minStay??0) || sleep && sleep.end<end)return
  const team=closingTeam(request,profiles,home)
  if(team)return {...p,rotation:{[start]:home,[at]:team}}
}

function finalCandidates(request:ScoreRequest, profiles:ReadonlyMap<string,FastProfile>, optimize:ReturnType<typeof optimizer>,
  base:ScoreCheckpoint['solutions'],sources:EasySources,totals:number[][],pendingMenu:boolean) {
  const leader=base[sources.easy]!
  const candidates=easyCandidates(base,request,profiles,sources)
  function offer(p?:ScorePolicy){
    if(!p || candidates.length>=2)return
    const key=screeningKey(p,request)
    if(!base.some(s=>screeningKey(s.policy,request)===key) &&
       !candidates.some(other=>screeningKey(other,request)===key))candidates.push(p)
  }
  if(leader.averageSwaps){
    if(sources.stable && sources.maximum===sources.easy && candidates.length===1)
      offer(skipBriefVisit(leader.policy,request))
    return candidates
  }
  const pair=canPairMenu(request,leader)
  if(sources.maximum===sources.easy && (!pendingMenu || pair)){
    const rival=pair ? pairedMenu(base,totals,sources.maximum,reviewCount(request.options.precision)) : undefined
    offer(rival ?? (sources.fixedMenu ? optimize.fixedMenu(leader.policy) : undefined))
  }
  // Reuse the second optional seat only for a stationary meal plan. Keep
  // the original finalists and compare with the same simulation prefix.
  if(sources.stable && !pair && (sources.maximum===sources.easy || !base[sources.maximum]!.policy.rotation)){
    const fixed=candidates[0]
    if(fixed?.lowSwitchVariant)offer(closingShift(fixed,request,profiles))
    else if(leader.policy.rollingPlan && leader.policy.weeklyRecipes)offer(closingShift(leader.policy,request,profiles))
  }
  return candidates
}

// Compare the stable finalist against a stock-saving finish on exactly
// its own prefix. The half-deviation buffer allows for production after
// dinner. It affects only spare ingredients, never the ranking threshold.
function reserveCandidate(base:ScoreCheckpoint['solutions'],request:ScoreRequest,profiles:ReadonlyMap<string,FastProfile>) {
  const stable=rankedSolutions(base,'stable')[0]
  const easy=rankedSolutions(base,'easy')[0]
  if(!stable || !easy || stable!==base[base.length-1] || stable.mean<=easy.mean ||
      !stable.policy.rotation || stable.policy.relief || request.options.carryMeals)return
  const p=stable.policy
  const deviation=Math.sqrt(stable.variance)
  const margin=stable.mean-easy.mean
  const finalMealTarget=easy.mean-deviation/2
  let rotation=p.rotation!
  const times=Object.keys(rotation).map(Number)
  if(times.length===2 && p.day.length===1 && margin<deviation/4){
    const last=times[1]!
    if(p.lowSwitchVariant){
      const bonus=closingBonusPair(request,profiles,p.day[0]!)
      if(bonus)rotation={...rotation,[last]:bonus}
    }else if(p.allowHealerRest && stable!==rankedSolutions(base,'maximum')[0]){
      // Let a rested producer cover the entire post-dinner window.
      const o=request.options
      const start=times[0]!
      const meal=Math.floor((last-240)/1440)*1440+Math.max(...o.meals.map(scoreMealMinute))
      const at=start+(Math.floor((meal-start)/o.collectMinutes)+1)*o.collectMinutes
      if(at<last && at-start>=(o.minStay??0) && !scoreSleeps(o,request.settings).some(s=>s.start<last && s.end>at))
        rotation={[start]:rotation[start]!,[at]:rotation[last]!}
    }
  }
  // Only risk reducing a second meal when there is ample score margin.
  const includePenultimateMeal=p.fill && margin>deviation/2 || undefined
  return {policy:{...p,rotation,finalMealTarget,includePenultimateMeal},samples:stable.simulations}
}

/** Slow screening trials can also resume between two complete seeds. */
export function* scoreSearchSteps(request: ScoreRequest, measuredLookahead = defaultLookaheadNodes, reviews?:ReviewBuffer,
  checkpointMs=250): Generator<ScoreCheckpoint & { policies: ScorePolicy[], preview?: ScoreResult }, ScoreResult> {
  request = { ...request, settings: snapshotActivity(request.settings, 'week') }
  if (request.options.carryMeals) request.timezoneOffsetMinutes ??= new Date().getTimezoneOffset()
  const invalid = validateScoreOptions(request.options, request.settings)
  if (invalid) throw new Error(invalid)
  const fingerprint = scoreFingerprint(request, measuredLookahead)
  const requestedOptions = request.options
  const singleStable = !request.allGoals && requestedOptions.goal === 'stable'
  // A standalone stable request must reproduce the standalone easy pool,
  // including its optional finalists and review budget. Keep its own fingerprint.
  if (singleStable) request = { ...request, options: { ...requestedOptions, goal: 'easy' } }
  const saved = request.checkpoint
  const problem = rosterError(request)
  if (problem) throw new Error(problem)
  const { candidates, excluded } = scoreCandidates(request.box)
  request = { ...request, box: fastRoster(candidates, request.options) }
  const profiles = new Map<string, FastProfile>()
  const excludedIds = new Set(request.options.excluded)
  const initial = policyPool(request, profiles, candidates.filter(p=>!excludedIds.has(p.uid)))
  const policies = initial.policies.map(policy => measuredLookahead > 1 ? { ...policy, lookaheadNodes: measuredLookahead } : policy)
  const optimize = optimizer(request, profiles, initial.selectFoodTeam)
  const initialCount = policies.length
  const shared = !!request.allGoals
  const parentLimit = shared ? sharedParents(request.options.precision) : parentCount(request.options.precision)
  const secondVariants = (shared ? sharedVariants : secondLimit(request.options)) + (request.options.precision==='high'?4:2)
  const seedGoal = request.options.goal === 'easy' ? 'maximum' : request.options.goal
  const secondBudget = secondVariants * parentLimit + (shared ? menuLimit(request.options.precision)+2*steadyLimit(request.options.precision) : 0)
  if (saved && (saved.version !== SCORE_RULE_VERSION || saved.fingerprint !== fingerprint ||
    !Array.isArray(saved.parents) || saved.parents.length > parentLimit ||
    saved.parents.some(id => !Number.isInteger(id) || !policies[id]))) throw new Error('规划参数或规则已变化，请重新规划')
  if (saved?.parents.length) policies.push(...neighbours(request, policies, saved.parents, optimize))
  const firstCount = policies.length
  if (saved && (!Array.isArray(saved.secondParents) || saved.secondParents.length > parentLimit ||
    saved.secondParents.some(id => !Number.isInteger(id) || !policies[id]))) throw new Error('规划参数或规则已变化，请重新规划')
  const adaptive=shared && request.box.length>5 && (request.options.fixed?.length??0)<5
  let anchorStart=Infinity
  function secondRound(ids:number[], evidence?:ParentEvidence) {
    if (!adaptive) return { additions:neighbours(request,policies,ids,optimize,true) }
    if (!evidence || !Array.isArray(evidence.leaders) || evidence.leaders.length!==3 ||
      !Array.isArray(evidence.zero) || !Array.isArray(evidence.close) ||
      [...evidence.leaders,...evidence.zero,...evidence.close].some(id=>!Number.isInteger(id)||!policies[id]))
      throw new Error('规划参数或规则已变化，请重新规划')
    const signals={leaders:evidence.leaders,zero:evidence.zero,close:evidence.close}
    const allocation={week:weekPotential(request,profiles,optimize.expectedSlots,candidates),evidence:signals,digest:'',anchorStart:Infinity}
    const additions=neighbours(request,policies,ids,optimize,true,allocation)
    anchorStart=allocation.anchorStart
    return {additions,record:{...signals,digest:allocation.digest}}
  }
  if (saved?.secondParents.length) {
    const restored=secondRound(saved.secondParents,saved.allocation)
    if (restored.record?.digest!==saved.allocation?.digest) throw new Error('规划参数或规则已变化，请重新规划')
    policies.push(...restored.additions)
  }
  const policyCount = policies.length
  const high = request.options.precision === 'high'
  const shortlist = Math.min(initialCount, shared ? (high ? 64 : 32) : high ? 48 : 24)
  const regularRefine = Math.min(shortlist, shared ? (high ? 24 : 12) : high ? 16 : 8)
  const resultLimit = Math.min(regularRefine, scoreSearch_scoreSearchSteps_runtimeParameters.p005)
  // Keep the incumbent search independent of the new schedule lane. A lucky
  // rotation on eight seeds must not displace an existing finalist.
  const extraLane = Math.min(shortlist-regularRefine, shared ? rotationSeats : 1)
  const baseRefine = regularRefine + extraLane
  const baseFinalists = Math.min(regularRefine,resultLimit + (shared ? 2 : 0)) + extraLane
  const maxRelief = shared ? 2 : 1
  const reserved = saved?.reliefRefined ?? 0
  if (!Number.isInteger(reserved) || reserved < 0 || reserved > maxRelief ||
      (reserved && saved?.phase !== 'refine' && saved?.phase !== 'review')) throw new Error('规划参数或规则已变化，请重新规划')
  let refine = baseRefine + reserved
  const menuCount=Number(saved?.menuReviewed===true)
  const easyCount=saved?.easyReview?.count??0
  const screenedFinalists=baseFinalists+Math.min(1,reserved)
  const reserveCount=Number(saved?.reserveReviewed===true)
  let finalists = screenedFinalists + menuCount + easyCount + reserveCount
  if (saved && ((saved.menuSource!=null && (!Number.isInteger(saved.menuSource) ||
      !policies[saved.menuSource]?.relief || !shared || !['refine','review'].includes(saved.phase))) ||
      (saved.menuReviewed!=null && (!menuCount || saved.phase!=='review' || saved.index<finalists ||
        saved.menuSource==null || saved.solutions?.[screenedFinalists]?.policy?.switchCap!==0)) ||
      (saved.reserveReviewed!=null && (!reserveCount || !saved.easyReview?.stable || !shared || high)) ||
      (saved.easyReview!=null && (![1,2].includes(easyCount) || saved.phase!=='review' || saved.index<finalists ||
        (!shared && request.options.goal!=='easy') ||
        typeof saved.easyReview.fixedMenu!=='boolean' || typeof saved.easyReview.stable!=='boolean' ||
        (saved.easyReview.stable && (!shared || high)) ||
        (saved.menuSource!=null && !menuCount && !canPairMenu(request,saved.solutions?.[saved.easyReview.easy]) &&
          (!saved.easyReview.stable || saved.solutions?.[saved.easyReview.easy]?.averageSwaps!==0)) ||
        [saved.easyReview.maximum,saved.easyReview.easy].some(i=>!Number.isInteger(i)||i<0||i>=screenedFinalists+menuCount))) ||
      (saved.boundarySamples!=null && (!menuCount && !easyCount ||
        !Number.isInteger(saved.boundarySamples) || saved.boundarySamples<=0 ||
        saved.boundarySamples>boundaryBudget || saved.boundarySamples%reviewBlock!==0)))) {
    throw new Error('规划参数或规则已变化，请重新规划')
  }
  const reviewIterations = reviewCount(request.options.precision)
  const rollbacks = scoreSearch_config_ruleCatalogs.scoreSearchStepsList0.values
  let reviewWork = finalists + resultLimit * rollbacks.length
  const counts=screenCounts(high)
  const rounds = {
    search: { size: initialCount, samples: counts.search },
    shortlist: { size: shortlist + policyCount - initialCount, samples: counts.shortlist },
    refine: { size: refine, samples: counts.refine },
    review: { size: screenedFinalists, samples: reviewIterations },
  }
  // One progress unit per scheduled sample. Optional paired no-decay runs
  // are reported in simulations but don't change the progress denominator.
  function work(phase: ScoreCheckpoint['phase'], index: number, extra: number) {
    if (phase === 'search') return index * rounds.search.samples
    const first = initialCount * rounds.search.samples
    const added = rounds.shortlist.samples - rounds.search.samples
    if (phase === 'shortlist') return first + Math.min(shortlist, index) * added + Math.max(0, index - shortlist) * rounds.shortlist.samples
    const second = first + shortlist * added + extra * rounds.shortlist.samples
    const increment = rounds.refine.samples - rounds.shortlist.samples
    if (phase === 'refine') return second + index * increment
    return second + refine * increment + index * reviewIterations
  }
  const remaining = (saved?.parents.length ? 0 : firstVariants * parentLimit) + (saved?.secondParents.length ? 0 : secondBudget)
  if(saved && (!Array.isArray(saved.solutions) || (saved.reviewTotals??[]).length!==saved.solutions.length ||
    !Array.isArray(saved.reviewTotals??[]) || saved.reviewTotals?.some((row,i)=>{
      const n=saved.solutions[i]?.simulations
      return !Array.isArray(row) || row.length!==n || n<reviewIterations || n>2*reviewIterations ||
        (saved.index<finalists && n!==reviewIterations) || (n-reviewIterations)%reviewBlock!==0 ||
        !row.every(Number.isFinite) || row.reduce((a,b)=>a+b,0)/n!==saved.solutions[i]!.mean ||
        scoreVariance(row,saved.solutions[i]!.mean)!==saved.solutions[i]!.variance
    })))throw Error('规划参数或规则已变化，请重新规划')
  const extraWork=saved?.solutions.reduce((n,s)=>n+s.simulations-reviewIterations,0)??0
  if(saved){
    const spent=saved.boundarySamples??0
    const optional=saved.solutions.slice(screenedFinalists,finalists-reserveCount).reduce((n,s)=>n+s.simulations-reviewIterations,0)
    if(spent>extraWork || optional>spent || spent>2*optional)throw new Error('规划参数或规则已变化，请重新规划')
  }
  const total = work('review', reviewWork, policyCount - initialCount + remaining)+extraWork
  const partial=saved?.partial??0
  // A control has one progress unit per base sample, even for finalists
  // with extra seeds. The first rollback also owns the no-decay comparison.
  const controlSize=(control:number,n:number)=>n*(control%rollbacks.length===0?2:1)
  let resumedWork=0
  if(saved?.controlProgress){
    const {slot,cursor,energy,releases,sum}=saved.controlProgress
    const control=saved.index-finalists, n=saved.solutions[slot]?.simulations
    if(saved.phase!=='review' || control<0 || saved.index>=reviewWork || !Number.isInteger(slot) || !n ||
      !Number.isInteger(cursor) || cursor<1 || cursor>=controlSize(control,n) ||
      ![energy,releases,sum].every(Number.isFinite) || !Number.isSafeInteger(releases) || releases<0 ||
      (control%rollbacks.length!==0 ? energy!==0 || releases!==0 : cursor<=n && sum!==0))
      throw new Error('规划参数或规则已变化，请重新规划')
    resumedWork=Math.floor(cursor*reviewIterations/controlSize(control,n))
  }
  if (saved && (saved.policyCount !== policyCount || !Object.hasOwn(rounds, saved.phase) || saved.total !== total ||
    (saved.partial!=null && (saved.phase==='review' || !Number.isSafeInteger(partial) || partial<=0)) ||
    (saved.screenReused!=null && (!Number.isSafeInteger(saved.screenReused) || saved.screenReused<0 ||
      saved.screenReused>saved.completed)) ||
    (saved.reliefScreening!=null && (!Number.isSafeInteger(saved.reliefScreening) || saved.reliefScreening<0 ||
      saved.reliefScreening>parentLimit*rounds.shortlist.samples)) ||
    saved.completed !== work(saved.phase, saved.index, policyCount - initialCount)+extraWork+partial+resumedWork ||
    !Number.isInteger(saved.index) || saved.index < 0 ||
    (saved.phase === 'review' ? saved.index > reviewWork : saved.index >= rounds[saved.phase].size) ||
    Boolean(saved.secondParents.length) !== (saved.phase === 'review' || saved.phase === 'refine' ||
      saved.phase === 'shortlist' && saved.index >= shortlist + firstCount - initialCount) ||
    saved.parents.length !== (saved.phase === 'search' ? 0 : Math.min(shortlist, parentLimit)) ||
    (saved.phase === 'review' && saved.index > 0 && !saved.reviewReuse) ||
    !Array.isArray(saved.trials) || saved.trials.length !== rounds[saved.phase].size ||
    ((saved.phase==='refine'||saved.phase==='review') && saved.trials.some((t,i)=>
      Boolean(policies[t.id]?.relief) !== (i >= (saved.phase==='review'?baseFinalists:baseRefine)) ||
      (policies[t.id]?.relief && !t.reliefUsed))) ||
    new Set(saved.trials.map(t => t.id)).size !== saved.trials.length ||
    saved.trials.some((t, i) => {
      if(t.reliefUsed!=null && (t.reliefUsed!==true || !policies[t.id]?.relief || !t.count)) return true
      if(t.changes && (!Array.isArray(t.changes) || t.changes.length!==t.count ||
        t.changes.some(row=>!Array.isArray(row)||row.length!==2||!row.every(n=>Number.isSafeInteger(n)&&n>=0)||row[0]>row[1]) ||
        t.changes.reduce((n,row)=>n+row[1],0)!==t.swaps))return true
      const previous = saved.phase === 'refine' ? rounds.shortlist.samples :
        saved.phase === 'shortlist' && i < shortlist ? rounds.search.samples : 0
      if (t.stopped && (saved.phase !== 'shortlist' || i < shortlist || i >= saved.index ||
        !Array.isArray(t.totals) || !stopChallenger(t.totals,t.swaps,saved.trials.slice(0,i),refine,rounds.shortlist.samples,request,policies,t.id))) return true
      if(i===saved.index && partial && (previous+partial>=rounds[saved.phase].samples || !t.changes))return true
      const expected = t.stopped ? t.totals.length : saved.phase === 'review' ? rounds.refine.samples :
        i < saved.index ? rounds[saved.phase].samples : previous+(i===saved.index ? partial : 0)
      return !Number.isInteger(t.id) || !policies[t.id] || !Number.isFinite(t.sum) || !Number.isSafeInteger(t.swaps) || t.swaps < 0 || t.count !== expected ||
        !Array.isArray(t.totals) || t.totals.length !== expected || t.totals.reduce((sum, x) => sum + x, 0) !== t.sum
    }) ||
    (saved.phase === 'review' && saved.index > 0 && (!Array.isArray(saved.decayReuse) ||
      saved.decayReuse.length !== Math.min(saved.index,finalists) ||
      saved.decayReuse.some((row,i) => !Array.isArray(row) || row.length !== saved.solutions[i]?.simulations ||
        row.some(x => x !== null && (!Array.isArray(x) || x.length !== 2 || !x.every(Number.isFinite)))))) ||
    (saved.reviewReuse != null && (!Array.isArray(saved.reviewReuse) || saved.reviewReuse.length !== Math.min(saved.index,finalists) ||
      saved.reviewReuse.some((row,i) => !Array.isArray(row) || row.length !== saved.solutions[i]?.simulations ||
        row.some(x => x !== null && !Number.isFinite(x))))) ||
    !Array.isArray(saved.solutions) || saved.solutions.length !== (saved.phase === 'review' ? Math.min(saved.index,finalists) : 0))) {
    throw new Error('规划参数或规则已变化，请重新规划')
  }
  if(saved?.easyReview){
    const reviewed=saved.solutions.slice(0,finalists-reserveCount)
    if(reserveCount){
      const expected=reserveCandidate(reviewed,request,profiles)
      const last=saved.solutions[finalists-1]!
      if(!expected || expected.samples!==last.simulations ||
          checkpointActionKey(expected.policy,request)!==checkpointActionKey(last.policy,request))
        throw new Error('规划参数或规则已变化，请重新规划')
    }
    const source=reviewed.slice(0,-easyCount)
    if(!saved.boundarySamples){
      const original=easySources(source,request)
      if(original?.easy!==saved.easyReview.easy || original.maximum!==saved.easyReview.maximum ||
          original.fixedMenu!==saved.easyReview.fixedMenu || original.stable!==saved.easyReview.stable)
        throw new Error('规划参数或规则已变化，请重新规划')
    }
    const expected=finalCandidates(request,profiles,optimize,source,saved.easyReview,saved.reviewTotals!,saved.menuSource!=null && !menuCount)
    if(easyCount>expected.length || ((reserveCount || saved.index>finalists) && easyCount!==expected.length) ||
        reviewed.slice(-easyCount).some((row,i)=>checkpointActionKey(row.policy,request)!==checkpointActionKey(expected[i]!,request)))
      throw new Error('规划参数或规则已变化，请重新规划')
  }
  const newTrial = (id: number): ScoreTrial => ({ id, sum: 0, count: 0, swaps: 0, totals: [] })
  const state: ScoreCheckpoint = saved ? { ...saved, trials: [...saved.trials], solutions: [...saved.solutions] } : {
    version: SCORE_RULE_VERSION, fingerprint, phase: 'search', index: 0, policyCount, completed: 0, total,
    parents: [], secondParents: [], trials: policies.map((_, id) => newTrial(id)), solutions: [], elapsedMs: 0, simulations: 0 }
  const run = createScoreSimulator(request,state.phase!=='review',undefined,true)
  run.track(state.parents.map(id=>policies[id]!))
  const solutions: ScoreSolution[] = state.solutions.map(solution => ({ ...solution,
    trace: run(solution.policy, reviewSeed(request, 0), 1, true) }))
  function expand(second: boolean) {
    const ids = (shared ? multiScreen(state.trials,policies,parentLimit,parentCount(request.options.precision)) :
      screen(state.trials,policies,parentLimit,false,seedGoal)).map(row => row.id)
    if (second) { state.secondParents = ids; run.clearPrefixes() }
    else state.parents = ids
    let additions: ScorePolicy[]
    if (second) {
      const complete=state.trials.filter(t=>!t.stopped && t.count===counts.shortlist).sort((a,b)=>a.id-b.id)
      const leaders=objectives.map(goal=>rankPlans(complete,goal,trialStats)[0]!.id)
      const zero=complete.filter(t=>!t.swaps).map(t=>t.id)
      const close=complete.filter(t=>leaders.includes(t.id) && complete.some(other=>{
        const a=policies[t.id]!, b=policies[other.id]!
        if ((a.collectMode??'all')===(b.collectMode??'all') ||
          actionKey({...a,collectMode:'all'},request)!==actionKey({...b,collectMode:'all'},request)) return false
        const diff=t.totals.map((v,i)=>v-other.totals[i]!)
        return Math.abs((t.sum-other.sum)/t.count)<=Math.sqrt(scoreVariance(diff)/(t.count-1))
      })).map(t=>t.id)
      const result=secondRound(ids,{leaders,zero,close})
      if (result.record) state.allocation=result.record
      additions=result.additions
    } else additions=neighbours(request,policies,ids,optimize)
    const rows = additions.map((_,i) => newTrial(policies.length + i))
    policies.push(...additions)
    if (shared) orderChallengers(rows,policies,profiles,request)
    state.trials.push(...rows)
    if(second)run.branches(additions)
    else run.track([...ids.map(id=>policies[id]!),...additions.filter(p=>p.adaptiveDay && !p.planMeals)])
    state.policyCount = policies.length
    state.total = work('review', reviewWork, policies.length - initialCount + (second ? 0 : secondBudget))
  }
  // Policies are append-only at the two expansion boundaries.
  let pool=policies.slice()
  const snapshot = () => {
    if(pool.length!==policies.length)pool=policies.slice()
    return { ...state, policies: pool, trials: [...state.trials], solutions: [...state.solutions] }
  }
  // Cache completed samples, never an estimated score or a live actor.
  // Reconstruct from the checkpoint so a pause cannot change reuse or cost.
  const keys = new WeakMap<ScorePolicy,string>()
  function keyFor(id:number) {
    const p=policies[id]!
    let key=keys.get(p)
    if (!key) keys.set(p,key=screeningKey(p,request))
    return key
  }
  const measured = new Map<string,ScoreTrial>()
  if (state.phase==='shortlist' || state.phase==='refine') {
    for (const t of state.trials.slice(0,state.index)) if (t.changes && !policies[t.id]!.relief) measured.set(keyFor(t.id),t)
  }
  while (state.phase !== 'review') {
    let began = Date.now()
    const completed=state.completed, resumed=state.partial??0
    const trial = state.trials[state.index]!
    const count = rounds[state.phase].samples
    let sum = trial.sum, swaps = trial.swaps
    const totals = [...trial.totals]
    const policy=policies[trial.id]!
    const supplied=reviews?.takeTrial(state,policy)
    const signature=state.phase==='search' ? undefined : keyFor(trial.id)
    const duplicate=signature && measured.get(signature)
    const changes:[number,number][]=[...(trial.changes??[])]
    let reference:ScoreTrial|undefined
    // Introducing the first finite limit also changes the settlement
    // roster unless minStay already pins settlement to the active team.
    if(policy.switchCap!=null && (request.options.maxSwaps!=null || request.options.minStay) && state.phase!=='search'){
      const key=actionKey({...policy,switchCap:undefined},request)
      reference=state.trials.slice(0,state.index).find(t=>!t.stopped && t.changes && policies[t.id]!.switchCap==null &&
        actionKey(policies[t.id]!,request)===key)
    }
    const challenger = state.phase === 'shortlist' && state.index >= shortlist && (shared || !!policies[trial.id]!.rotation)
    let stopped = false, reliefUsed = trial.reliefUsed
    for (let i = trial.count; i < count; i++) {
      // The tighter limit cannot affect an execution that never exceeded
      // it. Keep this proof per seed, including sleep, wakes and night swaps.
      const prior=reference?.changes?.[i]
      let score:number
      if(prior && prior[0]<=policy.switchCap!){
        score=reference!.totals[i]!
        changes.push(prior)
        swaps+=prior[1]
      } else if (duplicate && duplicate.changes?.[i]) {
        const change=duplicate.changes[i]!
        score=duplicate.totals[i]!
        changes.push(change)
        swaps+=change[1]
        state.screenReused=(state.screenReused??0)+1
      } else {
        const cached=supplied?.samples[i-supplied.job.from]
        const trace=cached ? undefined : run(policy,request.options.seed+i*7919,1,false)
        state.simulations++
        score=cached?.total??trace!.total
        if (policy.relief && (cached??trace!).reliefUsed) reliefUsed=true
        const summary=cached??swapSummary(trace!)
        swaps+=summary.swaps
        changes.push([summary.maximum!,summary.swaps])
      }
      totals.push(score)
      sum += score
      if (challenger && stopChallenger(totals,swaps,state.trials,refine,count,request,policies,trial.id)) {
        stopped = true
        break
      }
      if(i+1<count && Date.now()-began>=checkpointMs){
        const done=totals.length-trial.count
        state.trials[state.index]={id:trial.id,count:totals.length,sum,swaps,totals:[...totals],changes:[...changes],...(reliefUsed?{reliefUsed}:{})}
        state.partial=resumed+done
        state.completed=completed+done
        state.elapsedMs+=Date.now()-began
        yield snapshot()
        began=Date.now()
      }
    }
    delete state.partial
    state.trials[state.index] = { id: trial.id, count: totals.length, sum, totals, swaps, stopped, changes, ...(reliefUsed ? {reliefUsed} : {}) }
    if (signature && !policy.relief) measured.set(signature,state.trials[state.index]!)
    // Progress measures resolved budget, simulations counts actual executions.
    state.completed = completed + count - trial.count
    state.index++
    if (state.phase === 'shortlist' && !state.secondParents.length && state.index === state.trials.length) expand(true)
    if (state.index === state.trials.length) {
      measured.clear()
      reviews?.clearScreening()
      const next: 'shortlist' | 'refine' | 'review' = state.phase === 'search' ? 'shortlist' : state.phase === 'shortlist' ? 'refine' : 'review'
      if (next === 'shortlist') {
        state.trials = shared ? multiScreen(state.trials,policies,shortlist,high ? 48 : 24,true) : screen(state.trials, policies, shortlist, true, seedGoal)
      } else {
        // A menu-only variation cannot take a finalist seat in the name
        // of relief. Count only switches actually executed by the simulator.
        if (next==='refine') state.reliefScreening=state.trials.reduce((n,t)=>n+(policies[t.id]!.relief?t.count:0),0)
        // Discard execution priority before selection, retaining policy ID tie breaks.
        if (next==='refine' && shared) state.trials = [...state.trials.slice(0,shortlist),
          ...state.trials.slice(shortlist).sort((a,b)=>a.id-b.id)]
        const regular = state.trials.filter(t => !policies[t.id]!.rotation && !policies[t.id]!.relief)
        const relief = state.trials.filter(t => policies[t.id]!.relief && t.reliefUsed && !t.stopped)
        if (shared && next==='refine') {
          // A menu which never needed its alternate is evidence for a fixed
          // team, not for relief. Keep one fully sampled zero-switch option.
          const menu=state.trials.filter(t=>policies[t.id]!.relief && !t.reliefUsed && !t.stopped &&
            !t.swaps && t.count===counts.shortlist).sort((a,b)=>b.sum-a.sum || a.id-b.id)[0]
          if (menu) state.menuSource=menu.id
        }
        const schedules = state.trials.filter(t => policies[t.id]!.rotation)
        const rotations = !high && next==='refine' ? rotationContenders(schedules,anchorStart) : schedules
        const limit = next === 'refine' ? baseRefine : baseFinalists
        const select = (rows: ScoreTrial[], n: number) => shared ? multiScreen(rows,policies,n,rows === rotations ? 1 : next === 'review' ? 5 : high ? 16 : 8, false, next === 'review' && rows === regular) :
          screen(rows,policies,n,false,request.options.goal)
        const promoted = select(rotations,extraLane)
        // Additional seats only. Preserve both the normal and rotation brackets.
        const bonus = next==='refine' ? select(relief,Math.min(maxRelief,relief.length)) :
          (shared || request.options.goal==='stable' ? screen(relief,policies,Math.min(1,relief.length),false,'stable') : select(relief,Math.min(1,relief.length)))
        if (next==='refine' && bonus.length) {
          state.reliefRefined=bonus.length
          rounds.refine.size=refine=baseRefine+bonus.length
          rounds.review.size=finalists=baseFinalists+1
          reviewWork=finalists+resultLimit*rollbacks.length
          state.total=work('review',reviewWork,policies.length-initialCount)
        }
        state.trials = [...select(regular,limit-promoted.length),...promoted,...bonus]
      }
      if (next === 'shortlist') expand(false)
      else if (next==='refine') run.branches(state.trials.map(t=>policies[t.id]!))
      else run.clearPrefixes()
      state.phase = next
      state.index = 0
    }
    state.elapsedMs += Date.now() - began
    yield snapshot()
  }
  // Score all finalists first. Rollback controls do not influence ranking,
  // so only compute them for the plans that can actually be displayed.
  function order(forBudget = false) {
    const goals = shared || (singleStable && !forBudget) ? objectives : [request.options.goal]
    const ranks = goals.map(g => rankedSolutions(solutions,g))
    const chosen = new Set<number>()
    for (let i=0; i<resultLimit; i++) for (const list of ranks) {
      // Stable can have fewer eligible plans than there are display slots.
      if (list[i]) chosen.add(solutions.indexOf(list[i]!))
      if (chosen.size === resultLimit) return [...chosen]
    }
    return [...chosen]
  }
  // Optional reviews have no screening trial. Account for their samples and
  // rollback data just once, including when resuming between the two reviews.
  function appendReview(policy:ScorePolicy,iterations=reviewIterations) {
    const {reuse,decay,solution,totals}=reviewOne(request,run,policy,undefined,iterations)
    state.reviewTotals=[...state.reviewTotals!,totals]
    state.decayReuse=[...state.decayReuse!,decay]
    state.reviewReuse=[...state.reviewReuse!,reuse]
    solutions.push(solution)
    const {trace:_,...summary}=solution
    state.solutions.push(summary)
    finalists++
    reviewWork++
    state.index++
    state.completed+=iterations
    state.total+=iterations
    state.simulations+=iterations
  }
  function extend(slots:number[]){
    state.reviewTotals=state.reviewTotals!.slice()
    state.reviewReuse=state.reviewReuse!.slice()
    state.decayReuse=state.decayReuse!.slice()
    for(const i of slots){
      const previous=solutions[i]!
      const values=state.reviewTotals[i]=state.reviewTotals[i]!.slice()
      const reuse=state.reviewReuse[i]=state.reviewReuse[i]!.slice()
      const decay=state.decayReuse[i]=state.decayReuse[i]!.slice()
      const block=evaluate(request,run,previous.policy,reviewBlock,1,true,reuse,decay,undefined,values,previous.simulations)
      const merged=combineReviews(previous,block,values)
      merged.variance=scoreVariance(values,merged.mean)
      solutions[i]=merged
      const {trace:_,...summary}=solutions[i]!
      state.solutions[i]=summary
    }
    const added=slots.length*reviewBlock
    state.total+=added
    state.completed+=added
    state.simulations+=added
    return added
  }
  function result():ScoreResult {
    // Keep the easy and maximum leaders in the shared result even when
    // the stable comparison list contains only one qualifying plan.
    const display = order().map(i => solutions[i]!)
    const ranked = rankedSolutions(display, requestedOptions.goal)
    return { version:SCORE_RULE_VERSION, options:requestedOptions, excluded,
      solutions:requestedOptions.goal === 'stable' ? [...new Set([...ranked, ...display])] : ranked,
      compared:state.policyCount+Number(!!state.menuReviewed)+(state.easyReview?.count??0)+Number(!!state.reserveReviewed),
      simulations:state.simulations, elapsedMs:state.elapsedMs,
      warnings:[...SCORE_ASSUMPTIONS,'技能衰退为模拟假设',...new Set(solutions.flatMap(s=>s.trace.warnings))] }
  }
  if(state.controlProgress && order()[Math.floor((state.index-finalists)/rollbacks.length)]!==state.controlProgress.slot)
    throw new Error('规划参数或规则已变化，请重新规划')
  let previewSent=false
  // Give each step its own scope. WeChat Babel otherwise wraps this loop
  // after minification and can shadow profiles and optimize with step locals.
  function* reviewStep() {
    let began = Date.now()
    const control = state.index - finalists
    if(control===0 && !state.controlProgress && !state.menuReviewed && !state.easyReview){
      const totals=state.reviewTotals!
      const spent=totals.reduce((n,row)=>n+row.length-reviewIterations,0)
      // Price optional controls using the observed per-seed reuse flags.
      // The final set may change, so charge extra samples even for a plan
      // that may subsequently fall out of the display set.
      const controls=(i:number,from:number,to:number)=>{
        let count=0
        for(let k=from;k<to;k++){
          if(state.decayReuse![i]![k]===null)count++
          for(const rollback of rollbacks)if(rollback<1||state.reviewReuse![i]![k]===null)count++
        }
        return count
      }
      // Extra screening alone must not change the paired review budget.
      // Reusing a seed must not shrink the existing paired review allowance.
      const initial=state.simulations+(state.screenReused??0)-(state.reliefScreening??0)-spent+order(true).reduce((n,i)=>n+controls(i,0,reviewIterations),0)
      const used=spent+totals.reduce((n,row,i)=>n+controls(i,reviewIterations,row.length),0)
      const available=Math.floor(initial/10)-used
      const key=(s:ScoreSolution)=>actionKey(s.policy,request)
      const cost=(i:number)=>reviewBlock+Math.ceil(reviewBlock*controls(i,0,totals[i]!.length)/totals[i]!.length)
      const goal=request.options.goal ?? 'maximum'
      const pairs=finalistPairs(
        solutions.slice(0,baseFinalists),totals.slice(0,baseFinalists),shared?['maximum','easy']:[goal],
        reviewIterations,available,key)
      if(shared)pairs.push(...variancePairs(solutions,totals,reviewIterations,available,key))
      const slots=allocateReview(pairs,available,cost)
      if(slots.length){
        extend(slots)
        state.elapsedMs+=Date.now()-began
        yield snapshot()
        return
      }
      if (state.menuSource!=null && rankedSolutions(solutions,'easy')[0]!.averageSwaps!>0) {
        const source=policies[state.menuSource]!
        const fixed:ScorePolicy={...source,day:[source.day[0]!],relief:undefined,switchCap:0}
        appendReview(fixed)
        state.menuReviewed=true
        state.elapsedMs+=Date.now()-began
        yield snapshot()
        return
      }
    }
    if(control===0 && !state.controlProgress && !state.reserveReviewed){
      // Freeze both sources before adding either variant. The first review
      // may itself change the mean leader or the least-swapping plan.
      const count=state.easyReview?.count??0
      const base=solutions.slice(0,solutions.length-count)
      const sources=state.easyReview??easySources(base,request)
      const pending=state.menuSource!=null && !state.menuReviewed
      const candidate=sources && (!pending || !base[sources.easy]!.averageSwaps) &&
        finalCandidates(request,profiles,optimize,base,sources,state.reviewTotals!,pending)[count]
      if(sources && candidate){
        appendReview(candidate)
        state.easyReview={...sources,count:count+1}
        state.elapsedMs+=Date.now()-began
        yield snapshot()
        return
      }
    }
    if(control===0 && !state.controlProgress && !state.reserveReviewed && finalists>state.trials.length){
      // A separate two-block allowance protects the original review budget.
      const spent=state.boundarySamples??0
      const remaining=boundaryBudget-spent
      const slots=easyBoundaryReview(solutions,state.reviewTotals!,state.trials.length,reviewIterations,remaining)
      // Match shorter challengers to the incumbent's seed prefix, within
      // the existing two blocks. Never displace a 95% boundary check.
      const source=state.easyReview
      if(!slots.length && source && remaining>=reviewBlock &&
          (canPairMenu(request,solutions[source.easy]) || source.stable && !solutions[source.easy]!.averageSwaps &&
            solutions[finalists-1]!.policy.rotation) &&
          solutions[finalists-1]!.simulations<solutions[source.easy]!.simulations)slots.push(finalists-1)
      if(slots.length){
        state.boundarySamples=spent+extend(slots)
        state.elapsedMs+=Date.now()-began
        yield snapshot()
        return
      }
    }
    if(control===0 && !state.controlProgress && state.easyReview?.stable && !state.reserveReviewed){
      const candidate=reserveCandidate(solutions,request,profiles)
      if(candidate){
        appendReview(candidate.policy,candidate.samples)
        state.reserveReviewed=true
        state.elapsedMs+=Date.now()-began
        yield snapshot()
        return
      }
    }
    if(control>=0 && !previewSent){
      // The ranking is now final. Detailed traces travel once per worker
      // lifetime, outside the resumable checkpoint.
      previewSent=true
      state.elapsedMs+=Date.now()-began
      yield {...snapshot(),preview:result()}
      began=Date.now()
    }
    const slot = control < 0 ? state.index : order()[Math.floor(control / rollbacks.length)]!
    if (control < 0) {
      const policy = policies[state.trials[slot]!.id]!
      const {reuse,decay,solution,totals}=reviewOne(request,run,policy,reviews?.take(slot,policy,fingerprint,reviewIterations))
      state.reviewTotals=[...(state.reviewTotals??[]),totals]
      state.decayReuse = [...(state.decayReuse ?? []),decay]
      state.reviewReuse = [...(state.reviewReuse ?? []),reuse]
      solutions.push(solution)
      state.simulations+=reviewIterations
    } else {
      const solution = {...solutions[slot]!}
      const n=solution.simulations, size=controlSize(control,n)
      const rollback=rollbacks[control%rollbacks.length]!
      // After ranking, an insensitive control also proves equivalence for
      // larger rollback values. Publish a new row only at checkpoint boundaries.
      const canReuseLater = rollback >= 1 && rollbacks.length > 1 + control % rollbacks.length &&
        rollbacks.slice(1 + control % rollbacks.length).every(value => value >= rollback)
      const nextRollback = canReuseLater ? rollbacks[control%rollbacks.length+1] : undefined
      let updated: (number | null)[] | undefined
      function publishReuse() {
        if (!updated) return
        state.reviewReuse = state.reviewReuse!.slice()
        state.reviewReuse[slot] = updated
        updated = undefined
      }
      const start=state.completed-(state.controlProgress?resumedWork:0)
      let {cursor,energy,releases,sum}=state.controlProgress??{cursor:0,energy:0,releases:0,sum:0}
      // Keep the same seed and summation order. Persist only scalar sums
      // after whole simulations, never an actor, inventory or RNG snapshot.
      for(;cursor<size;cursor++){
        const i=cursor%n
        if(cursor<size-n){
          const cached = state.decayReuse![slot]![i]
          if (cached) { energy += cached[0]; releases += cached[1] }
          else {
            const trace = run(solution.policy,reviewSeed(request,i),1,false,1)
            energy += trace.total
            releases += trace.skillReleases ?? 0
            state.simulations++
          }
        }else{
          const same=rollback>=1?state.reviewReuse![slot]![i]:null
          if(same!=null)sum+=same
          else{
            const trace = run.control(solution.policy,reviewSeed(request,i),rollback,nextRollback)
            sum += trace.total
            if (canReuseLater && trace.rollbackSensitive === false) {
              updated ??= state.reviewReuse![slot]!.slice()
              updated[i] = trace.total
            }
            state.simulations++
          }
        }
        if(cursor+1<size && Date.now()-began>=checkpointMs){
          publishReuse()
          state.controlProgress={slot,cursor:cursor+1,energy,releases,sum}
          state.completed=start+Math.floor((cursor+1)*reviewIterations/size)
          state.elapsedMs+=Date.now()-began
          yield snapshot()
          began=Date.now()
        }
      }
      publishReuse()
      if(nextRollback==null)run.clearControls()
      delete state.controlProgress
      state.completed=start
      if(size>n)solution.withoutDecay={mean:energy/n,skillReleases:releases/n,
        additionalSimulations:state.decayReuse![slot]!.filter(x=>x===null).length}
      solutions[slot]={...solution,sensitivity:[...solution.sensitivity,{rollback,mean:sum/n}]}
    }
    const { trace: _trace, ...summary } = solutions[slot]!
    state.solutions[slot] = summary
    state.index++
    state.completed += reviewIterations
    state.elapsedMs += Date.now() - began
    yield snapshot()
  }
  while (state.index < reviewWork) yield* reviewStep()
  if(!previewSent && request.baseline)yield {...snapshot(),preview:result()}
  const baselineStart = Date.now()
  const baselineMembers = request.baseline?.members.map(member => member.uid)
  const baselineRequest = request.baseline && { ...request, box: request.baseline.members,
    options: { ...request.options, fixed: [], excluded: [], maxSwaps: null, minStay: 0 } }
  const baseline = request.baseline && baselineRequest ? {
    name: request.baseline.name,
    solution: evaluate(baselineRequest, createScoreSimulator(baselineRequest,false,undefined,true), {
      day: [baselineMembers!], sleep: [baselineMembers!, baselineMembers!],
      settle: [baselineMembers!, baselineMembers!], recipeId: null, reserveMeals: 0,
      rotateMinutes: request.options.collectMinutes, fill: true, juiceAt: 80,
    }, reviewIterations, 1, true)
  } : undefined
  return { ...result(),baseline,simulations:state.simulations+(baseline?reviewIterations:0),
    elapsedMs:state.elapsedMs+Date.now()-baselineStart }
}
