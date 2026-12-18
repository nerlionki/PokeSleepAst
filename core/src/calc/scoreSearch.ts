import { selectedIngredientDrops } from './ingredients'
import { optimizer, percentile10, rankPlans, rosterError, type FastProfile } from './scoreOptimizer'
import runtimeParameters from '../data/runtime-parameters.resource'
import ruleCatalogs from '../data/rule-catalogs.resource'
import { activityBerrySettings, activityValues, snapshotActivity, activityRecipeCategories } from './activities'
import { RECIPES, pokeById } from './data'
import { addIngredient } from './catalogIds'
import { produce } from './produce'
import { resolveMemberSkill } from './mew'
import { recipeEnergy, recipeLevelMult, recipeLevelOf } from './cook'
import { cookingPotCapacity } from './cookingSkillState'
import { teamRestrictionError, nextSpecialTeamState, type SpecialTeamState } from './teamRestrictions'
import { unlockedSubskills } from './member'
import { SCORE_ASSUMPTIONS, createScoreSimulator } from './scoreSimulation'
import { breakdownProduceIngredients } from './produceDisplay'
import { scoreSkillRoles } from './scoreSkills'
import { sha256, utf8 } from '../resources/sha256'
import { resourceRevision } from '../resources/runtime'
import { SCORE_RULE_VERSION, scoreMealMinute, scoreBounds, scoreCandidates, seededRandom, validateScoreOptions,
  type ScoreTrial, type ScoreCheckpoint, type ScorePolicy, type ScoreRequest, type ScoreResult, type ScoreSolution } from './scorePlan'
const scoreSearch_policyPool_runtimeParameters = runtimeParameters.modules.scoreSearch.policyPool.values
const scoreSearch_config_ruleCatalogs = ruleCatalogs.modules.scoreSearch
const scoreSearch_scoreSearchSteps_runtimeParameters = runtimeParameters.modules.scoreSearch.scoreSearchSteps.values
const policyKinds = ['berry', 'targeted', 'ingredients', 'mixed'] as const
const defaultLookaheadNodes = 1


export function scoreFingerprint(request: ScoreRequest, lookaheadNodes = defaultLookaheadNodes): string {
  return sha256(utf8(JSON.stringify({ timezoneOffsetMinutes: request.options.carryMeals ? request.timezoneOffsetMinutes ?? new Date().getTimezoneOffset() : undefined, version: SCORE_RULE_VERSION, searchRevision:2, resource: resourceRevision(), activityRuleVersion: 3, lookaheadNodes,
    settings: snapshotActivity(request.settings, 'week'), box: request.box, allGoals: request.allGoals, options: request.allGoals ? { ...request.options,goal: undefined } : request.options, baseline: request.baseline })))
}
/** Rank candidates using the actual planning interval, including midweek event phases. */
export function scoreCandidateProduction(request: ScoreRequest, pokemon: ScoreRequest['box'][number]) {
  const settings = snapshotActivity(request.settings, 'week')
  const poke = pokeById(pokemon.pokeId)!
  const { start, end } = scoreBounds(request.options)
  const total = { berryEnergy: 0, skillEnergy: 0, ingredients: {} as Record<string, number>, naturalIngredients: {} as Record<string, number> }
  const cache = new Map<string, ReturnType<typeof produce>>()
  for (let minute = start; minute < end;) {
    const next = Math.min(end, (Math.floor((minute - 240) / 1440) + 1) * 1440 + 240)
    const activity = activityValues(settings.activity, settings.island, poke, minute)
    const environment = { ...activityBerrySettings(settings, settings.activity, minute), period: 'day' as const,
      meals: false, whistleHelps: 0, dailySkillHeal: 0,
      activity: { ...settings.activity, catalog: { schemaVersion: 1 as const, version: settings.activity.catalog.version, activities: [] }, overrides: activity } }
    // Freeze this day's resolved effects for a comparable 24-hour production estimate.
    const key = JSON.stringify([environment.berries, activity])
    let result = cache.get(key)
    if (!result) {
      result = produce(environment, { ...pokemon, ribbonHours: pokemon.tune?.ribbonHours ?? 0, wakeEnergy: (scoreSearch_policyPool_runtimeParameters.p001 as 100) }, 0)
      cache.set(key, result)
    }
    const weight = (next - minute) / (end - start)
    total.berryEnergy += result.berryEnergy * weight
    total.skillEnergy += result.skillEnergy * weight
    for (const [name, amount] of Object.entries(result.ingredients)) addIngredient(total.ingredients, name, amount * weight)
    for (const [name, amount] of Object.entries(breakdownProduceIngredients(result)?.natural ?? {})) addIngredient(total.naturalIngredients, name, amount * weight)
    minute = next
  }
  return total
}
// Only derived production is retained. A request's seeds, bag and live actors
// never cross the task boundary. Keep one environment and at most 512 members.
let productionContext = ''
const productionRows = new Map<string,ReturnType<typeof scoreCandidateProduction>>()
// Android destroys the JS isolate after every task. Transfer a bounded,
// process-local table keyed by hashes, without keeping the Box itself.
export function exportProductionRows() {
  return JSON.stringify([productionContext,[...productionRows]])
}
export function importProductionRows(serialized:string) {
  const [context,rows]=JSON.parse(serialized)
  if (typeof context!=='string' || !Array.isArray(rows) || rows.length>512) return
  productionContext=context
  productionRows.clear()
  for (const [key,row] of rows) productionRows.set(key,row)
}
export function resetScoreProduction() { productionContext=''; productionRows.clear() }
export function memberProduction(request:ScoreRequest) {
  const {start,end}=scoreBounds(request.options)
  // scoreCandidateProduction fixes period and disables cooking. Recipe
  // edits invalidate the search fingerprint, but not individual yields.
  const productionSettings={...snapshotActivity(request.settings,'week'),mealCategory:undefined,
    potSize:undefined,recipeLevels:undefined,defaultRecipeLevel:undefined,meals:false,
    period:'day',whistleHelps:0,dailySkillHeal:0}
  const context=sha256(utf8(JSON.stringify([resourceRevision(),SCORE_RULE_VERSION,start,end,productionSettings])))
  if (context!==productionContext) { productionRows.clear(); productionContext=context }
  return (member:ScoreRequest['box'][number])=>{
    const key=sha256(utf8(JSON.stringify(member)))
    const hit=productionContext===context ? productionRows.get(key) : undefined
    if (hit) return hit
    const value=scoreCandidateProduction(request,member)
    if (productionContext===context) {
      if (productionRows.size>=512) productionRows.delete(productionRows.keys().next().value!)
      productionRows.set(key,value)
    }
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
const sharedVariants = 15
const sharedParents = (precision: ScoreRequest['options']['precision']) => precision === 'high' ? 12 : 6
const firstVariants = 5
function secondLimit(options: Pick<ScoreRequest['options'], 'goal' | 'maxSwaps'>) {
  return options.goal === 'easy' ? 11 : options.maxSwaps === 0 ? 7 : 6
}
function parentCount(precision: ScoreRequest['options']['precision']) {
  return precision === 'high' ? 8 : 4
}
function initialLimit(precision: ScoreRequest['options']['precision']) {
  const count = precision === 'high' ? (scoreSearch_policyPool_runtimeParameters.p003 as 96) : (scoreSearch_policyPool_runtimeParameters.p004 as 48)
  return count * 2
}

export function scoreSearchLimit(precision: ScoreRequest['options']['precision'], options: Pick<ScoreRequest['options'], 'goal' | 'maxSwaps'> = {}, allGoals = false) {
  if (allGoals) return initialLimit(precision) + sharedParents(precision)*(firstVariants+sharedVariants)
  return initialLimit(precision) + parentCount(precision) * (firstVariants + secondLimit(options))
}

// Keep parents in the race. After the larger sample, also try a pair of
// replacements in the berry team and a rolling, cross-day ingredient reserve.
function neighbours(request: ScoreRequest, pool: ScorePolicy[], parents: number[], optimize: ReturnType<typeof optimizer>, second = false) {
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
    const donors = new Set([...parents.map(i => pool[i]!), ...pool].flatMap(p => p.day[slot] ?? p.day[0]!))
    if (second) {
      for (const variant of optimize(parent, id)) {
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
            foodTeamByMeal: parent.foodTeamByMeal?.map(row => row === primary ? team : row) })) break pairs
        }
      }
      continue
    }
    let swaps = 0
    for (let i = primary.length - 1; i >= 0 && swaps < 2; i--) {
      if (request.options.fixed?.includes(primary[i]!)) continue
      for (const uid of donors) {
        if (primary.includes(uid)) continue
        const team = primary.map((member, j) => j === i ? uid : member)
        if (teamRestrictionError(team.map(member => box.get(member)!))) continue
        const day = parent.day.map((row, j) => j === slot ? team : row)
        const foodTeamByMeal = parent.foodTeamByMeal?.map(row => row === primary ? team : row)
        if (add({ ...parent, day, foodTeamByMeal })) { swaps++; break }
      }
    }
  }
  return variants
}

function policyPool(request: ScoreRequest, profiles: Map<string, FastProfile>): ScorePolicy[] {
  const { settings, options: o } = request
  const { candidates } = scoreCandidates(request.box)
  if (!candidates.length) throw new Error('Box 中没有可参与规划的个体，请先添加并确认生产资料')
  const random = seededRandom(o.seed)
  const production=memberProduction(request)
  const ranked = candidates.map(p => {
    const poke = pokeById(p.pokeId)!
    const result = production(p)
    const roles = scoreSkillRoles(resolveMemberSkill(poke, p).name, p.pokeId)
    const batch: Record<number,number> = {}
    const quantity: Record<number,number> = {}
    for (const drop of selectedIngredientDrops(poke.ingredients,p.ingredientSlots,p.level)) {
      batch[drop.id] = (batch[drop.id] ?? 0) + drop.amount ** 2
      quantity[drop.id] = (quantity[drop.id] ?? 0) + drop.amount
    }
    for (const id in batch) batch[+id] = batch[+id]! / quantity[+id]!
    profiles.set(p.uid, { batch, direct: result.berryEnergy + result.skillEnergy, ingredients: result.ingredients, healer: roles.teamHeal })
    return { pokemon: p, poke, result, roles }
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
    estimatedIngredient[ingredient.id] ??= ranked.map(candidate => candidate.result.ingredients[ingredient.id] ?? 0)
      .sort((a, b) => b - a).slice(0, scoreSearch_policyPool_runtimeParameters.p002).reduce((sum, count) => sum + count, 0)
    return ((o.bag[ingredient.id] ?? 0) + estimatedIngredient[ingredient.id]!) / ingredient.count
  }))
  const accessible = [...recipes].sort((a, b) => Math.min(3, coverage(b)) - Math.min(3, coverage(a)))
  const recipeChoices = [...new Set(recipes.flatMap((recipe, index) => [recipe, accessible[index]!]))]
  // Pair ambitious expansion targets with recipes accessible without a pot skill.
  const attainable = recipes.filter(r => feasibleEnergy.has(r.id) && coverage(r) > 0)
    .map(recipe => ({ recipe, score: feasibleEnergy.get(recipe.id)! * Math.min(o.meals.length, coverage(recipe)) }))
    .sort((a, b) => b.score - a.score).map(entry => entry.recipe)
  type Candidate = { uid: string, pokeId: number, score: number, roles: ReturnType<typeof scoreSkillRoles>, ingredients: Record<string, number> }
  const team = (scores: Candidate[], healer: 'include' | 'exclude' | 'any' = 'any', recipe?: typeof RECIPES[number],
    support: readonly ('pot' | 'crit')[] = []) => {
    let special: SpecialTeamState = 'none'
    const selected: string[] = [...(o.fixed ?? [])]
    const remaining = scores.filter(s => !selected.includes(s.uid)).filter(s => healer !== 'exclude' || !s.roles.teamHeal)
    const selectedRoles = new Set<'pot' | 'crit'>()
    const available = { ...o.bag }
    for (const uid of selected) {
      const entry = ranked.find(r => r.pokemon.uid === uid)!
      special = nextSpecialTeamState(special, entry.pokemon.pokeId)!
      if (entry.roles.crit) selectedRoles.add('crit')
      if (entry.roles.pot) selectedRoles.add('pot')
      for (const [id,n] of Object.entries(entry.result.ingredients)) addIngredient(available, id, n)
    }
    while (remaining.length && selected.length < scoreSearch_policyPool_runtimeParameters.p002) {
      const value = (candidate: Candidate) => candidate.score + (recipe?.ingredients.reduce((sum, ingredient) => {
        const missing = Math.max(0, o.meals.length * ingredient.count - (available[ingredient.id] ?? 0))
        return sum + Math.min(missing, candidate.ingredients[ingredient.id] ?? 0) / ingredient.count
      }, 0) ?? 0) * scoreSearch_policyPool_runtimeParameters.p015
      const legal = remaining.filter(candidate => nextSpecialTeamState(special, candidate.pokeId) != null)
      const required = healer === 'include' && !selected.some(uid => profiles.get(uid)?.healer) && legal.some(candidate => candidate.roles.teamHeal)
        ? 'teamHeal' : support.find(role => !selectedRoles.has(role) && legal.some(candidate => candidate.roles[role]))
      let candidate: Candidate | undefined
      let best = -Infinity
      for (const row of legal) {
        if (required && !row.roles[required]) continue
        const score = value(row)
        if (score > best || score === best && (!candidate || row.uid.localeCompare(candidate.uid) < 0)) {
          candidate = row
          best = score
        }
      }
      if (!candidate) break
      special = nextSpecialTeamState(special, candidate.pokeId)!
      selected.push(candidate.uid)
      if (candidate.roles.pot) selectedRoles.add('pot')
      if (candidate.roles.crit) selectedRoles.add('crit')
      remaining.splice(remaining.indexOf(candidate), 1)
      for (const [name, amount] of Object.entries(candidate.ingredients)) addIngredient(available, name, amount)
    }
    return selected
  }
  const policies: ScorePolicy[] = []
  const count = initialLimit(o.precision) / 2
  const alternatives: ScorePolicy[] = []
  for (let index = 0; index < count; index++) {
    const recipeIndex = Math.floor(index / 3) % Math.min(recipeChoices.length, o.precision === 'high' ? (scoreSearch_policyPool_runtimeParameters.p005 as 12) : (scoreSearch_policyPool_runtimeParameters.p006 as 6))
    const recipe = recipeChoices[recipeIndex]
    const noise = index < (scoreSearch_policyPool_runtimeParameters.p007 as 6) ? 0 : index < (scoreSearch_policyPool_runtimeParameters.p008 as 24) ? (scoreSearch_policyPool_runtimeParameters.p009 as 0.45) : (scoreSearch_policyPool_runtimeParameters.p010 as 1.2)
    const scores = (kind: 'berry' | 'food' | 'sleep' | 'settle') => ranked.map(r => {
      const berry = r.result.berryEnergy + r.result.skillEnergy
      const support = unlockedSubskills(r.pokemon.level, r.pokemon.subskills).includes('helpingBonus') ? (scoreSearch_policyPool_runtimeParameters.p012 as 6000) : 0
      const value = kind === 'settle' ? (unlockedSubskills(r.pokemon.level, r.pokemon.subskills).includes('sleepExp') ? (scoreSearch_policyPool_runtimeParameters.p013 as 30000) : 0) + berry * (scoreSearch_policyPool_runtimeParameters.p014 as 0.2)
        : kind === 'food' ? berry * (scoreSearch_policyPool_runtimeParameters.p016 as 0.25) + support
        : kind === 'sleep' ? berry + r.poke.carry * 100 + support * (scoreSearch_policyPool_runtimeParameters.p017 as 0.5) : berry + support
      return { uid: r.pokemon.uid, pokeId: r.pokemon.pokeId, roles: r.roles, ingredients: r.result.ingredients,
        score: value * (1 + (random() - (scoreSearch_policyPool_runtimeParameters.p018 as 0.5)) * noise) }
    })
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
  return [...unique.values()]
}
// Keep final ranking and all its paired controls disjoint from screening.
const reviewSeed = (request: ScoreRequest, index: number) => request.options.seed + (1000 + index) * 7919
function evaluate(request: ScoreRequest, run: ReturnType<typeof createScoreSimulator>, policy: ScorePolicy, iterations: number, rollback = 1, record = false, reuse?: (number | null)[], decay?: ([number,number] | null)[]): ScoreSolution {
  const traces = Array.from({ length: iterations }, (_, i) => run(policy, reviewSeed(request, i), rollback, record && i === 0))
  if (reuse) for (const trace of traces) reuse.push(trace.rollbackSensitive === false ? trace.total : null)
  const mean = traces.reduce((sum, t) => sum + t.total, 0) / iterations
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
  return { policy, mean, p10: percentile10(traces.map(t => t.total)),
    averageSwaps: traces.reduce((n,t) => n + Math.max(0,t.segments.length - 1),0) / iterations, min: Math.min(...traces.map(t => t.total)), max: Math.max(...traces.map(t => t.total)),
    deviation: Math.sqrt(traces.reduce((sum, t) => sum + (t.total - mean) ** 2, 0) / iterations),
    berry: average('berry'), zone: average('zone'), skill: average('skill'), cooking: average('cooking'), simulations: iterations, trace: traces[0]!, sensitivity: [], mealDistribution,
    skillReleases: traces.reduce((sum, trace) => sum + (trace.skillReleases ?? 0), 0) / iterations }
}
export function scoreSearchProgress(state: ScoreCheckpoint & { policies?: ScorePolicy[] }) {
  const { policies: _pool, ...checkpoint } = state
  return { type: 'progress' as const, checkpoint, completed: checkpoint.completed, total: checkpoint.total }
}

// Stop only new challengers that consistently trail enough fully measured
// plans on the same seeds. Never shorten a finalist or a paired control.
export function trailingCandidate(totals: number[], references: ScoreTrial[], needed: number) {
  if (totals.length < 4) return false
  let ahead = 0
  for (const ref of references) {
    if (ref.stopped || ref.count <= totals.length) continue
    if (totals.every((x,i) => x < ref.totals[i]! * 0.95) && ++ahead >= needed) return true
  }
  return false
}

function screen(trials: ScoreTrial[], policies: ScorePolicy[], limit: number, diversify: boolean, goal: ScoreRequest['options']['goal']) {
  if (limit <= 0) return []
  const ranked = rankPlans(trials.filter(t => !t.stopped).sort((a,b) => a.id - b.id), goal, t => ({
    mean: t.sum / t.count, p10: percentile10(t.totals), swaps: t.swaps / t.count,
  }))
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
// reference), the best lower tail and the lowest-switch competitive option.
export function paretoTrials(rows:ScoreTrial[]) {
  const metrics=rows.filter(t=>!t.stopped && t.count).map(t=>({
    t,mean:t.sum/t.count,tail:percentile10(t.totals),cost:t.swaps/t.count
  }))
  return metrics.filter(a=>!metrics.some(b=>b.mean>=a.mean && b.tail>=a.tail && b.cost<=a.cost &&
    (b.mean>a.mean || b.tail>a.tail || b.cost<a.cost))).map(a=>a.t)
}

// One-sided paired upper bound for the margin below the easy threshold.
// This is a screening heuristic, not a confidence guarantee after selection.
export function pairedBehind(totals:number[],swaps:number,refs:ScoreTrial[],needed:number) {
  const n=totals.length
  if (n<6) return false
  let ahead=0
  for (const ref of refs) {
    if (ref.stopped || ref.count<=n || ref.swaps/ref.count>swaps/n) continue
    const d=totals.map((x,i)=>x-0.95*ref.totals[i]!)
    const mean=d.reduce((a,b)=>a+b,0)/n
    if (mean>=0 || percentile10(totals)>=percentile10(ref.totals.slice(0,n))) continue
    const se=Math.sqrt(d.reduce((sum,x)=>sum+(x-mean)**2,0)/(n*(n-1)))
    if (mean+3*se<0 && ++ahead>=needed) return true
  }
  return false
}

function multiScreen(rows: ScoreTrial[], pool: ScorePolicy[], limit: number, quota: number, diversify = false) {
  if (!limit) return []
  const lists = objectives.map(goal => screen(rows,pool,limit,diversify,goal))
  const primary = rows.filter(t => pool[t.id]!.switchCap == null && !pool[t.id]!.lowSwitchVariant)
  const selected = new Set(screen(primary,pool,Math.min(limit,quota),diversify,'maximum'))
  const frontier=paretoTrials(rows)
  if (limit>=4 && frontier.length) {
    for (const list of [lists[1]!,lists[2]!,lists[0]!]) {
      if (selected.size>=limit) break
      if (list[0]) selected.add(list[0])
    }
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

export function rankedSolutions(solutions: ScoreSolution[], goal: ScoreRequest['options']['goal']) {
  return rankPlans(solutions, goal, s => ({ mean:s.mean,p10:s.p10!,swaps:s.averageSwaps! }))
}

// A secondary engine can precompute the last finalists. The main generator
// remains the sole owner of ordering, progress, checkpoints and controls.
export type ReviewBatch={ fingerprint:string, first:number, policies:ScorePolicy[] }
function reviewOne(request:ScoreRequest, run:ReturnType<typeof createScoreSimulator>, policy:ScorePolicy) {
  const reuse:(number|null)[]=[], decay:([number,number]|null)[]=[]
  const solution=evaluate(request,run,policy,request.options.precision==='high'?100:50,1,true,reuse,decay)
  return {reuse,decay,solution}
}
export type ReviewRows=ReturnType<typeof reviewOne>[]
export function reviewBatch(state:ScoreCheckpoint & {policies:ScorePolicy[]}):ReviewBatch|undefined {
  if (state.phase!=='review' || state.index!==0 || state.trials.length<6) return
  const first=Math.ceil(state.trials.length*0.6)
  return {fingerprint:state.fingerprint,first,policies:state.trials.slice(first).map(t=>state.policies[t.id]!)}
}
export function runReviewBatch(input:ScoreRequest,batch:ReviewBatch) {
  const request={...input,settings:snapshotActivity(input.settings,'week')}
  if (scoreFingerprint(request)!==batch.fingerprint) throw Error('Resource revision mismatch')
  const blocked=new Set(request.options.excluded)
  request.box=request.box.filter(p=>!blocked.has(p.uid))
  const run=createScoreSimulator(request)
  return batch.policies.map(policy=>reviewOne(request,run,policy))
}
export class ReviewBuffer {
  private readonly results=new Map<number,{fingerprint:string,row:ReviewRows[number]}>()
  accept(job:ReviewBatch,rows:ReviewRows) {
    if (!Array.isArray(rows) || job.policies.length!==rows.length) return
    rows.forEach((row,i)=>{
      const n=row?.solution?.simulations
      if ((n!==50 && n!==100) || !row.solution.trace || !Number.isFinite(row.solution.mean) ||
          !Array.isArray(row.reuse) || row.reuse.length!==n || !Array.isArray(row.decay) || row.decay.length!==n) return
      if (JSON.stringify(row.solution.policy)===JSON.stringify(job.policies[i]))
        this.results.set(job.first+i,{fingerprint:job.fingerprint,row})
    })
  }
  take(index:number,policy:ScorePolicy,fingerprint:string,iterations:number) {
    const entry=this.results.get(index)
    if (!entry || entry.fingerprint!==fingerprint || entry.row.solution.simulations!==iterations) return
    const row=entry.row
    this.results.delete(index)
    if (row && JSON.stringify(row.solution.policy)===JSON.stringify(policy)) return row
  }
}

/** 每个检查点是完整方案评估边界；中断的评估以相同种子重做，不重复累加收益。 */
export function* scoreSearchSteps(request: ScoreRequest, measuredLookahead = defaultLookaheadNodes, reviews?:ReviewBuffer): Generator<ScoreCheckpoint & { policies: ScorePolicy[] }, ScoreResult> {
  request = { ...request, settings: snapshotActivity(request.settings, 'week') }
  if (request.options.carryMeals) request.timezoneOffsetMinutes ??= new Date().getTimezoneOffset()
  const invalid = validateScoreOptions(request.options, request.settings)
  if (invalid) throw new Error(invalid)
  const fingerprint = scoreFingerprint(request, measuredLookahead)
  const saved = request.checkpoint
  const problem = rosterError(request)
  if (problem) throw new Error(problem)
  const excluded = scoreCandidates(request.box).excluded
  const blocked = new Set(request.options.excluded)
  if (blocked.size) request = { ...request, box: request.box.filter(p => !blocked.has(p.uid)) }
  const profiles = new Map<string, FastProfile>()
  const policies = policyPool(request, profiles).map(policy => measuredLookahead > 1 ? { ...policy, lookaheadNodes: measuredLookahead } : policy)
  const optimize = optimizer(request, profiles)
  const initialCount = policies.length
  const shared = !!request.allGoals
  const parentLimit = shared ? sharedParents(request.options.precision) : parentCount(request.options.precision)
  const secondVariants = shared ? sharedVariants : secondLimit(request.options)
  const seedGoal = request.options.goal === 'easy' ? 'maximum' : request.options.goal
  if (saved && (saved.version !== SCORE_RULE_VERSION || saved.fingerprint !== fingerprint ||
    !Array.isArray(saved.parents) || saved.parents.length > parentLimit ||
    saved.parents.some(id => !Number.isInteger(id) || !policies[id]))) throw new Error('规划参数或规则已变化，请重新规划')
  if (saved?.parents.length) policies.push(...neighbours(request, policies, saved.parents, optimize))
  const firstCount = policies.length
  if (saved && (!Array.isArray(saved.secondParents) || saved.secondParents.length > parentLimit ||
    saved.secondParents.some(id => !Number.isInteger(id) || !policies[id]))) throw new Error('规划参数或规则已变化，请重新规划')
  if (saved?.secondParents.length) policies.push(...neighbours(request, policies, saved.secondParents, optimize, true))
  const policyCount = policies.length
  const high = request.options.precision === 'high'
  const shortlist = Math.min(initialCount, shared ? (high ? 64 : 32) : high ? 48 : 24)
  const regularRefine = Math.min(shortlist, shared ? (high ? 24 : 12) : high ? 16 : 8)
  const resultLimit = Math.min(regularRefine, scoreSearch_scoreSearchSteps_runtimeParameters.p005)
  // Keep the incumbent search independent of the new schedule lane. A lucky
  // rotation on eight seeds must not displace an existing finalist.
  const extraLane = Math.min(shortlist-regularRefine, shared ? 3 : 1)
  const refine = regularRefine + extraLane
  const finalists = Math.min(regularRefine,resultLimit + (shared ? 2 : 0)) + extraLane
  const reviewIterations = high ? 100 : 50
  const rollbacks = scoreSearch_config_ruleCatalogs.scoreSearchStepsList0.values
  const reviewWork = finalists + resultLimit * rollbacks.length
  const rounds = {
    search: { size: initialCount, samples: 3 },
    shortlist: { size: shortlist + policyCount - initialCount, samples: high ? 12 : 8 },
    refine: { size: refine, samples: high ? 30 : 20 },
    review: { size: finalists, samples: reviewIterations },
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
  const remaining = (saved?.parents.length ? 0 : firstVariants) + (saved?.secondParents.length ? 0 : secondVariants)
  const total = work('review', reviewWork, policyCount - initialCount + remaining * parentLimit)
  if (saved && (saved.policyCount !== policyCount || !Object.hasOwn(rounds, saved.phase) || saved.total !== total ||
    saved.completed !== work(saved.phase, saved.index, policyCount - initialCount) ||
    !Number.isInteger(saved.index) || saved.index < 0 ||
    (saved.phase === 'review' ? saved.index > reviewWork : saved.index >= rounds[saved.phase].size) ||
    Boolean(saved.secondParents.length) !== (saved.phase === 'review' || saved.phase === 'refine' ||
      saved.phase === 'shortlist' && saved.index >= shortlist + firstCount - initialCount) ||
    saved.parents.length !== (saved.phase === 'search' ? 0 : Math.min(shortlist, parentLimit)) ||
    (saved.phase === 'review' && saved.index > 0 && !saved.reviewReuse) ||
    !Array.isArray(saved.trials) || saved.trials.length !== rounds[saved.phase].size ||
    new Set(saved.trials.map(t => t.id)).size !== saved.trials.length ||
    saved.trials.some((t, i) => {
      if(t.changes && (!Array.isArray(t.changes) || t.changes.length!==t.count ||
        t.changes.some(row=>!Array.isArray(row)||row.length!==2||!row.every(n=>Number.isSafeInteger(n)&&n>=0)||row[0]>row[1]) ||
        t.changes.reduce((n,row)=>n+row[1],0)!==t.swaps))return true
      const previous = saved.phase === 'refine' ? rounds.shortlist.samples :
        saved.phase === 'shortlist' && i < shortlist ? rounds.search.samples : 0
      if (t.stopped && (saved.phase !== 'shortlist' || i < shortlist || i >= saved.index ||
        !Array.isArray(t.totals) || !(t.count===rounds.shortlist.samples/2 && trailingCandidate(t.totals,saved.trials.slice(0,i),refine) ||
          shared && t.count===rounds.shortlist.samples-2 && pairedBehind(t.totals,t.swaps,saved.trials.slice(0,i),refine)))) return true
      const expected = t.stopped ? t.totals.length : saved.phase === 'review' ? rounds.refine.samples :
        i < saved.index ? rounds[saved.phase].samples : previous
      return !Number.isInteger(t.id) || !policies[t.id] || !Number.isFinite(t.sum) || !Number.isSafeInteger(t.swaps) || t.swaps < 0 || t.count !== expected ||
        !Array.isArray(t.totals) || t.totals.length !== expected || t.totals.reduce((sum, x) => sum + x, 0) !== t.sum
    }) ||
    (saved.phase === 'review' && saved.index > 0 && (!Array.isArray(saved.decayReuse) ||
      saved.decayReuse.length !== Math.min(saved.index,finalists) ||
      saved.decayReuse.some(row => !Array.isArray(row) || row.length !== reviewIterations ||
        row.some(x => x !== null && (!Array.isArray(x) || x.length !== 2 || !x.every(Number.isFinite)))))) ||
    (saved.reviewReuse != null && (!Array.isArray(saved.reviewReuse) || saved.reviewReuse.length !== Math.min(saved.index,finalists) ||
      saved.reviewReuse.some(row => !Array.isArray(row) || row.length !== reviewIterations ||
        row.some(x => x !== null && !Number.isFinite(x))))) ||
    !Array.isArray(saved.solutions) || saved.solutions.length !== (saved.phase === 'review' ? Math.min(saved.index,finalists) : 0))) {
    throw new Error('规划参数或规则已变化，请重新规划')
  }
  const newTrial = (id: number): ScoreTrial => ({ id, sum: 0, count: 0, swaps: 0, totals: [] })
  const state: ScoreCheckpoint = saved ? { ...saved, trials: [...saved.trials], solutions: [...saved.solutions] } : {
    version: SCORE_RULE_VERSION, fingerprint, phase: 'search', index: 0, policyCount, completed: 0, total,
    parents: [], secondParents: [], trials: policies.map((_, id) => newTrial(id)), solutions: [], elapsedMs: 0, simulations: 0 }
  const run = createScoreSimulator(request,true)
  run.track(state.parents.map(id=>policies[id]!))
  const solutions: ScoreSolution[] = state.solutions.map(solution => ({ ...solution,
    trace: run(solution.policy, reviewSeed(request, 0), 1, true) }))
  function expand(second: boolean) {
    const ids = (shared ? multiScreen(state.trials,policies,parentLimit,parentCount(request.options.precision)) :
      screen(state.trials,policies,parentLimit,false,seedGoal)).map(row => row.id)
    if (second) { state.secondParents = ids; run.clearPrefixes() }
    else { state.parents = ids; run.track(ids.map(id=>policies[id]!)) }
    for (const policy of neighbours(request, policies, ids, optimize, second)) {
      state.trials.push(newTrial(policies.length))
      policies.push(policy)
    }
    if(second)run.branches(policies.slice(firstCount))
    state.policyCount = policies.length
    state.total = work('review', reviewWork, policies.length - initialCount + (second ? 0 : secondVariants * parentLimit))
  }
  const snapshot = () => ({ ...state, policies: [...policies], trials: [...state.trials], solutions: [...state.solutions] })
  while (state.phase !== 'review') {
    const began = Date.now()
    const trial = state.trials[state.index]!
    const count = rounds[state.phase].samples
    let sum = trial.sum, swaps = trial.swaps
    const totals = [...trial.totals]
    const policy=policies[trial.id]!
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
    let stopped = false
    for (let i = trial.count; i < count; i++) {
      // The tighter limit cannot affect an execution that never exceeded
      // it. Keep this proof per seed, including sleep, wakes and night swaps.
      const prior=reference?.changes?.[i]
      let score:number
      if(prior && prior[0]<=policy.switchCap!){
        score=reference!.totals[i]!
        changes.push(prior)
        swaps+=prior[1]
      } else {
        const trace=run(policy,request.options.seed+i*7919,1,false)
        state.simulations++
        score=trace.total
        let day=-Infinity, daily=0, maximum=0
        for(let j=1;j<trace.segments.length;j++){
          const next=Math.floor((trace.segments[j]!.start-240)/1440)
          if(day!==next){day=next;daily=0}
          maximum=Math.max(maximum,++daily)
        }
        const total=Math.max(0,trace.segments.length-1)
        swaps+=total
        changes.push([maximum,total])
      }
      totals.push(score)
      sum += score
      if (challenger && (totals.length === count / 2 && trailingCandidate(totals,state.trials,refine) ||
        shared && totals.length===count-2 && pairedBehind(totals,swaps,state.trials,refine))) {
        stopped = true
        break
      }
    }
    state.trials[state.index] = { id: trial.id, count: totals.length, sum, totals, swaps, stopped, changes }
    // Progress measures resolved budget, simulations counts actual executions.
    state.completed += count - trial.count
    state.index++
    if (state.phase === 'shortlist' && !state.secondParents.length && state.index === state.trials.length) expand(true)
    if (state.index === state.trials.length) {
      const next: 'shortlist' | 'refine' | 'review' = state.phase === 'search' ? 'shortlist' : state.phase === 'shortlist' ? 'refine' : 'review'
      if (next === 'shortlist') {
        state.trials = shared ? multiScreen(state.trials,policies,shortlist,high ? 48 : 24,true) : screen(state.trials, policies, shortlist, true, seedGoal)
      } else {
        const regular = state.trials.filter(t => !policies[t.id]!.rotation)
        const rotations = state.trials.filter(t => policies[t.id]!.rotation)
        const limit = rounds[next].size
        const select = (rows: ScoreTrial[], n: number) => shared ? multiScreen(rows,policies,n,rows === rotations ? 1 : next === 'review' ? 5 : high ? 16 : 8) :
          screen(rows,policies,n,false,request.options.goal)
        const promoted = select(rotations,extraLane)
        state.trials = [...select(regular,limit-promoted.length),...promoted]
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
  function order() {
    const ranks = (shared ? objectives : [request.options.goal]).map(g => rankedSolutions(solutions,g))
    const chosen = new Set<number>()
    for (let i=0; i<resultLimit; i++) for (const list of ranks) {
      chosen.add(solutions.indexOf(list[i]!))
      if (chosen.size === resultLimit) return [...chosen]
    }
    return [...chosen]
  }
  while (state.index < reviewWork) {
    const began = Date.now()
    const control = state.index - finalists
    const slot = control < 0 ? state.index : order()[Math.floor(control / rollbacks.length)]!
    let executed = reviewIterations
    if (control < 0) {
      const policy = policies[state.trials[slot]!.id]!
      const {reuse,decay,solution}=reviews?.take(slot,policy,fingerprint,reviewIterations) ?? reviewOne(request,run,policy)
      state.decayReuse = [...(state.decayReuse ?? []),decay]
      state.reviewReuse = [...(state.reviewReuse ?? []),reuse]
      solutions.push(solution)
    } else {
      const solution = solutions[slot]!
      if (control % rollbacks.length === 0) {
        let energy = 0, releases = 0, additionalSimulations = 0
        for (let i=0; i<reviewIterations; i++) {
          const cached = state.decayReuse![slot]![i]
          if (cached) { energy += cached[0]; releases += cached[1] }
          else {
            const trace = run(solution.policy,reviewSeed(request,i),1,false,1)
            energy += trace.total
            releases += trace.skillReleases ?? 0
            additionalSimulations++
          }
        }
        solution.withoutDecay = { mean: energy/reviewIterations, skillReleases: releases/reviewIterations, additionalSimulations }
        state.simulations += additionalSimulations
      }
      const rollback = rollbacks[control % rollbacks.length]!
      let sum = 0
      executed = 0
      for (let i=0; i<reviewIterations; i++) {
        const same = rollback >= 1 ? state.reviewReuse?.[slot]?.[i] : null
        if (same != null) sum += same
        else {
          sum += run(solution.policy,reviewSeed(request,i),rollback,false).total
          executed++
        }
      }
      solutions[slot] = { ...solution, sensitivity: [...solution.sensitivity, { rollback, mean: sum / reviewIterations }] }
    }
    state.simulations += executed
    const { trace: _trace, ...summary } = solutions[slot]!
    state.solutions[slot] = summary
    state.index++
    state.completed += reviewIterations
    state.elapsedMs += Date.now() - began
    yield snapshot()
  }
  const ordered = rankedSolutions(order().map(i => solutions[i]!),request.options.goal)
  const baselineStart = Date.now()
  const baselineMembers = request.baseline?.members.map(member => member.uid)
  const baselineRequest = request.baseline && { ...request, box: request.baseline.members,
    options: { ...request.options, fixed: [], excluded: [], maxSwaps: null, minStay: 0 } }
  const baseline = request.baseline && baselineRequest ? {
    name: request.baseline.name,
    solution: evaluate(baselineRequest, createScoreSimulator(baselineRequest), {
      day: [baselineMembers!], sleep: [baselineMembers!, baselineMembers!],
      settle: [baselineMembers!, baselineMembers!], recipeId: null, reserveMeals: 0,
      rotateMinutes: request.options.collectMinutes, fill: true, juiceAt: 80,
    }, reviewIterations, 1, true)
  } : undefined
  return { version: SCORE_RULE_VERSION, options: request.options, solutions: ordered, baseline, excluded,
    compared: state.policyCount, simulations: state.simulations + (baseline ? reviewIterations : 0), elapsedMs: state.elapsedMs + Date.now() - baselineStart,
    warnings: [...SCORE_ASSUMPTIONS, '技能衰退为模拟假设', ...new Set(solutions.flatMap(s => s.trace.warnings))] }
}
