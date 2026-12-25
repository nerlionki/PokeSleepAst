import { reliefRosters } from './scoreSelection'
import { proposalAttempts, scoreCandidatePools } from './scoreCandidatePools'
import { solveMeals } from './scoreMeals'
import { crossSlotRosters, exploreRosters, rosterMoves } from './scoreRoster'
import { jointRotation } from './scoreJointRotation'
export { solveMeals } from './scoreMeals'
import ruleParameters from '../data/rule-parameters.resource'
import { forecastRotation, rotationClock, timeRotation, planDailyRotation, rotationSearch, rotationDurations,
  type MealSlot, type SelectFoodTeam } from './scoreRotation'
import { activityRecipeCategories, activityValues, snapshotActivity } from './activities'
import { RECIPES } from './data'
import { recipeEnergy } from './cook'
import { cookingPotCapacity } from './cookingSkillState'
import { teamRestrictionError } from './teamRestrictions'
import { scoreBounds, scoreCandidates, scoreMealMinute, scoreSleeps, seededRandom,
  type ScoreGoal, type ScorePolicy, type ScoreRequest, type ScoreSolution } from './scorePlan'

export interface FastProfile {
  specialty?: string
  berryEnergy?: number
  helps?: number
  procs?: number
  skillEnergy?: number
  natural?: Record<number,number>
  subs?: string[]
  pot?: boolean
  crit?: boolean
  batch?: Record<number,number>
  direct: number
  ingredients: Record<number, number>
  healer: boolean
}

export function rosterError({ options, box }: ScoreRequest) {
  const fixed = options.fixed ?? [], excluded = options.excluded ?? []
  if (fixed.length > 4 || new Set(fixed).size !== fixed.length || fixed.some(uid => excluded.includes(uid))) {
    return '最多固定4只，固定与排除不能重复'
  }
  const pool = scoreCandidates(box).candidates.filter(p => !excluded.includes(p.uid))
  if (fixed.some(uid => !pool.some(p => p.uid === uid))) return '固定成员不可用，请重新选择'
  if (!pool.length) return '没有可用成员，请调整排除名单'
  return teamRestrictionError(pool.filter(p => fixed.includes(p.uid)))
}

export function percentile10(values: number[]) {
  return [...values].sort((a, b) => a - b)[Math.ceil(values.length / 10) - 1]!
}

// Each value is the strength gained in one simulation of the same plan.
// Use the same population denominator as the displayed standard deviation.
export function scoreVariance(values: number[], mean = values.reduce((sum, x) => sum + x, 0) / values.length) {
  return values.reduce((sum, x) => sum + (x - mean) ** 2, 0) / values.length
}

export function scoreDistribution(values: number[]) {
  const mean = values.reduce((sum, x) => sum + x, 0) / values.length
  const variance = scoreVariance(values, mean)
  return { mean, variance, deviation: Math.sqrt(variance), p10: percentile10(values),
    min: Math.min(...values), max: Math.max(...values) }
}

export function rankPlans<T>(rows: T[], goal: ScoreGoal | undefined,
  stats: (row: T) => { mean: number, variance: number, p10: number, swaps: number }) {
  const scored = rows.map(row => ({ row, ...stats(row) }))
  const floor = Math.max(...scored.map(s => s.mean)) * 0.95
  // Stable uses the actual easy winner of this pool, including all its tie breaks.
  const compare = (a: typeof scored[number], b: typeof scored[number]) => {
    if ((goal === 'easy' || goal === 'stable') && a.mean >= floor && b.mean >= floor)
      return a.swaps - b.swaps || b.mean - a.mean || b.p10 - a.p10
    return b.mean - a.mean || b.p10 - a.p10 || a.swaps - b.swaps
  }
  if (goal !== 'stable' || !scored.length) return scored.sort(compare).map(s => s.row)
  const easy = scored.reduce((a, b) => compare(a, b) <= 0 ? a : b)
  // Initial strength is common to all plans. Compare unrounded mean gains
  // directly so even a small advantage over easy survives a large starting value.
  const eligible = scored.filter(s => s.mean > easy.mean)
  if (!eligible.length) return [easy.row]
  return eligible.sort((a, b) => a.variance - b.variance || b.mean - a.mean || a.swaps - b.swaps)
    .map(s => s.row)
}

export type RankedPlan = Pick<ScoreSolution, 'policy' | 'mean' | 'variance' | 'p10' | 'averageSwaps'>
export function rankedSolutions<T extends RankedPlan>(solutions: T[], goal: ScoreGoal | undefined) {
  return rankPlans(solutions, goal, s => ({
    mean: s.mean, variance: s.variance, p10: s.p10!, swaps: s.averageSwaps!,
  }))
}

// Emit candidate plans only. Estimated food is never credited to the live bag.
export function optimizer(request: ScoreRequest, profiles: Map<string, FastProfile>, selectFoodTeam?: SelectFoodTeam) {
  const { options: o } = request
  const settings = snapshotActivity(request.settings, 'week')
  const { start, end } = scoreBounds(o)
  const roster = new Map(request.box.map(p => [p.uid, p]))
  const fixed = new Set(o.fixed)
  const sessions = scoreSleeps(o, settings)
  const mealTimes = o.meals.map(scoreMealMinute)
  const slots: { minute: number, recipes: { r: typeof RECIPES[number], energy: number }[] }[] = []
  const expectedSlots: MealSlot[] = []
  const cooking = ruleParameters.modules.scoreSimulation.cook
  for (let day = Math.floor((start - 240) / 1440); day * 1440 + 240 < end; day++) {
    for (const offset of mealTimes) {
      const minute = day * 1440 + offset
      if (minute < start || minute >= end || sessions.some(s => s.start <= minute && minute < s.end && !s.collect)) continue
      const a = activityValues(settings.activity, settings.island, undefined, minute)
      const categories = activityRecipeCategories(a, o.category)
      const pot = cookingPotCapacity(settings.potSize + a.potCapacityBonus, day === 6, settings.goodCamp,
        slots.length ? 0 : o.initialPot, a.potSizeMultiplier)
      const recipes = RECIPES.filter(r => !r.mix && categories.includes(r.category) && r.pot <= pot)
        .map(r => ({ r, energy: recipeEnergy(r, settings, a.recipeEnergyModifiers) * a.cookingEnergyMultiplier }))
        .sort((a,b) => b.energy - a.energy)
      slots.push({ minute, recipes })
      const chance = Math.min(1,(day === 6 ? cooking.sundayCritChance : cooking.normalCritChance) + a.cookingCritBonus)
      const hit = (day === 6 ? cooking.sundayCritMultiplier : cooking.normalCritMultiplier) * a.cookingCritMultiplier
      const factor = 1+chance*(hit-1)
      expectedSlots.push({minute,recipes:recipes.map(({r,energy}) => ({r,energy:energy*factor}))})
    }
  }
  const productions = new Map<string, FastProfile>()
  function production(team: string[], previous?: string[]) {
    const key = JSON.stringify(team)
    const cached = productions.get(key)
    if (cached) return cached
    const base = previous && productions.get(JSON.stringify(previous))
    if (base && previous) {
      const ingredients = { ...base.ingredients }
      let direct = base.direct
      const update = (uid: string, sign: number) => {
        const p = profiles.get(uid)!
        direct += sign*p.direct
        for (const id in p.ingredients) ingredients[+id] = (ingredients[+id] ?? 0) + sign*p.ingredients[+id]!
      }
      for (const uid of previous) if (!team.includes(uid)) update(uid,-1)
      for (const uid of team) if (!previous.includes(uid)) update(uid,1)
      const rate = { ingredients, direct, healer: team.some(uid => profiles.get(uid)!.healer) }
      productions.set(key,rate)
      return rate
    }
    const ingredients: Record<number, number> = {}
    let direct = 0, healer = false
    for (const uid of team) {
      const p = profiles.get(uid)!
      direct += p.direct
      healer ||= p.healer
      for (const [id, n] of Object.entries(p.ingredients)) ingredients[+id] = (ingredients[+id] ?? 0) + n
    }
    const rate = { ingredients,direct,healer }
    productions.set(key,rate)
    return rate
  }

  const mealCache = new Map<string, ReturnType<typeof solveMeals>>()
  function solve(income: Record<number,number>[], expected = false) {
    const key = Number(expected) + JSON.stringify(income)
    const prior = mealCache.get(key)
    if (prior) return prior
    const result = solveMeals(expected ? expectedSlots : slots,income,o.bag,o.precision === 'high')
    mealCache.set(key,result)
    return result
  }
  const pools = scoreCandidatePools(request, profiles, slots)
  const search = rotationSearch({ ...request, settings }, slots, profiles, selectFoodTeam, pools)
  // Leave the bounded two/three-member challengers free to find complementary
  // suppliers and support roles that cannot win an individual swap.
  const moves = rosterMoves(request,profiles)
  const optimize = (parent: ScorePolicy, id: number, joint=false, restarts: number[] = []) => {
    const original = parent.day[0]!
    const food = parent.day.at(-1)!
    const foodRate = production(food)
    const target = RECIPES.find(r => r.id === parent.recipeId)
    const preserveHeal = original.some(uid => profiles.get(uid)!.healer)
    const pool = pools(parent.recipeId)
    const movable = original.map((_,i) => i).filter(i => !fixed.has(original[i]!))
    const windows: [number, number][] = []
    for (let i = 0; i < mealTimes.length; i++) {
      const end = mealTimes[i]!
      for (const length of rotationDurations(o.collectMinutes, parent)) {
        const start = Math.max(240, end - Math.max(length, o.minStay ?? 0))
        if (end > start) windows.push([start, end])
      }
    }
    const values = new Map<string, number>()
    function estimate(team: string[], window: [number, number], previous?: string[]) {
      const key = JSON.stringify([team,window])
      const prior = values.get(key)
      if (prior != null) return prior
      const rate = production(team,previous)
      if (preserveHeal && !rate.healer) return -Infinity
      const share = (window[1] - window[0]) / 1440
      const direct = rate.direct * (1-share) + foodRate.direct * share
      const servings = target ? Math.min(3, ...target.ingredients.map(i =>
        ((rate.ingredients[i.id] ?? 0) * (1-share) + (foodRate.ingredients[i.id] ?? 0) * share) / i.count)) : 0
      // Meals can only use production that has already happened. Discount
      // inventory generated after the relevant meal instead of just ranking duration.
      let onTime = 0
      if (target) {
        for (const meal of mealTimes) {
          const foodMinutes = Math.max(0, Math.min(meal, window[1]) - window[0])
          const otherMinutes = meal - 240 - foodMinutes
          const throughMeal = Math.min(...target.ingredients.map(i =>
            ((o.bag[i.id] ?? 0) + ((rate.ingredients[i.id] ?? 0) * otherMinutes +
              (foodRate.ingredients[i.id] ?? 0) * foodMinutes) / 1440) / i.count))
          onTime += Math.min(1, Math.max(0, throughMeal - onTime))
        }
      }
      const score = direct + (target ? (servings + onTime) / 2 * recipeEnergy(target, settings) : 0)
      values.set(key,score)
      return score
    }
    function anneal(seedSlot: number) {
      const random = seededRandom(o.seed + 104729 * (seedSlot + 1))
      const pick = <T>(list: T[]) => list[Math.floor(random() * list.length)]!
      let team = original, window = windows[0] ?? [240, 240] as [number, number]
      let current = estimate(team, window), best = { team, window, score: current }
      const steps = proposalAttempts(o.precision === 'high' ? 768 : 256)
      for (let i = 0; i < steps && movable.length; i++) {
        const trial = [...team]
        const pos = pick(movable)
        const uid = pool.draw(random, trial, trial[pos])
        if (!uid) continue
        trial[pos] = uid
        if (teamRestrictionError(trial.map(uid => roster.get(uid)!))) continue
        const w = windows.length ? pick(windows) : window
        const score = estimate(trial, w,team)
        const temperature = Math.max(1, current) * 0.08 * (1 - i / steps) ** 2
        if (score > current || random() < Math.exp((score-current) / temperature)) {
          current = score; team = trial; window = w
        }
        if (score > best.score) best = { team: trial, window: w, score }
      }
      return best
    }
    const best = anneal(id)
    const proposals: ScorePolicy[] = [{ ...parent, day: [best.team, ...parent.day.slice(1)] }]
    const unique = new Map(search(parent,id,best.team).map(row => [JSON.stringify(row.forecast.changes),row] as const))
    const schedules = [...unique.values()].map(({ layout,forecast }) => {
      const meals = solve(forecast.income)
      return { layout,forecast,meals,score: forecast.direct + meals.score * (1+settings.areaBonus) }
    }).sort((a,b) => b.score-a.score)
    const selected = schedules.slice(0,2)
    if (request.allGoals && expectedSlots.length && o.maxSwaps !== 0 && schedules.length) {
      const { layout,forecast } = planDailyRotation(request,expectedSlots,profiles,parent,schedules[0]!.layout,pools)
      const meals = solve(forecast.income,true)
      selected.push({ layout,forecast,meals, score:forecast.direct+meals.score*(1+settings.areaBonus) })
    }
    let rolling: typeof selected[number] | undefined
    const anchor = selected[0]
    if (request.allGoals && anchor && expectedSlots.length && o.maxSwaps !== 0) {
      const { layout } = anchor
      const forecast = timeRotation(request,expectedSlots,profiles,parent,layout,anchor.forecast,anchor.meals.plan)
      const meals = solve(forecast.income,true)
      rolling = { layout, forecast, meals, score:forecast.direct+meals.score*(1+settings.areaBonus) }
      selected.push(rolling)
      if(joint){
        const route=jointRotation(request,expectedSlots,profiles,parent,layout)
        if(route)proposals.push({...parent,day:layout.teams.slice(0,5),rotation:route.changes,
          sleep:parent.sleep.map((_,i)=>layout.teams[5+2*i]!),
          sleepWithHealer:parent.sleep.map((_,i)=>production(layout.teams[5+2*i]!).healer),
          sleepAfterCollect:undefined,foodTeamByMeal:undefined,dayAlternates:undefined,
          weeklyRecipes:route.plan,mealRecipeIds:mealTimes.map(()=>parent.recipeId),collectMode:'all',rotateMinutes:o.collectMinutes,
          rollingPlan:true,jointMeals:true,rollingReserve:true,reserveMeals:o.meals.length,
          planMeals:false,mealFallback:'surplus'})
      }
    }
    const seen = new Set<string>()
    for (const { layout,forecast,meals } of selected) {
      const rollingPlan = forecast===rolling?.forecast
      const key = JSON.stringify([forecast.changes,meals.plan,rollingPlan])
      if (seen.has(key)) continue
      seen.add(key)
      const sleep = parent.sleep.map((_,i) => layout.teams[5+2*i]!)
      const day = [...new Map(layout.teams.slice(0,5).map(t => [JSON.stringify([...t].sort()),t] as const)).values()]
      proposals.push({ ...parent, day, sleep, rotation: forecast.changes, weeklyRecipes: meals.plan,
        dayAlternates: undefined, sleepAfterCollect: undefined, foodTeamByMeal: undefined, sleepWithHealer: sleep.map(t => production(t).healer),
        collectMode: 'all', rotateMinutes: o.collectMinutes, mealRecipeIds: mealTimes.map(() => parent.recipeId),
        rollingPlan: rollingPlan || undefined, rollingReserve: true, reserveMeals: 3, planMeals: false, mealFallback: 'surplus' })
      if (rollingPlan && day.length>1) proposals.push({...proposals[proposals.length-1]!,responsive:true})

    }
    // Keep a simple day/night option when a reordering changes the annealing
    // start. Rebuild the food plan from natural income under current rules.
    if (rolling && restarts.length && movable.length) {
      const clock = rotationClock(request, expectedSlots)
      const cap = Math.min(o.maxSwaps ?? Infinity, parent.switchCap ?? Infinity)
      const seenTeams = new Set<string>()
      for (const slot of [id, ...restarts]) {
        const team = slot === id ? best.team : anneal(slot).team
        const key = JSON.stringify([...team].sort())
        if (seenTeams.has(key)) continue
        seenTeams.add(key)
        const teams = [team,team,team,team,team,...parent.sleep.flatMap(t => [t,t])]
        const forecast = forecastRotation(request,clock,{teams,lengths:[0,0,0,0]},profiles,cap)
        proposals.push({ ...parent, day:[team], rotation:forecast.changes, weeklyRecipes:solve(forecast.income,true).plan,
          dayAlternates:undefined, sleepAfterCollect:undefined, foodTeamByMeal:undefined,
          collectMode:'all', rotateMinutes:o.collectMinutes, mealRecipeIds:mealTimes.map(() => parent.recipeId),
          rollingPlan:true, rollingReserve:true, reserveMeals:3, planMeals:false, mealFallback:'surplus' })
        if (seenTeams.size === 2) break
      }
    }
    if (parent.day.length > 1 && windows.length) {
      let bestWindow = windows[0]!
      for (const w of windows) if (estimate(original,w) > estimate(original,bestWindow)) bestWindow = w
      proposals.push({ ...parent, foodWindow: bestWindow, rotateMinutes: o.collectMinutes })
    }
    if (request.allGoals || o.goal === 'easy' || o.maxSwaps === 0) {
      const steady = (roster: string[]): ScorePolicy => ({ ...parent, lowSwitchVariant: true,
        day: [roster], sleep: [roster,roster], settle: [roster,roster],
        dayAlternates: undefined, sleepAfterCollect: undefined, foodTeamByMeal: undefined, adaptiveDay: false })
      proposals.push(steady(original))
      // Recompute coverage after removing this member. Only spend a
      // simulation on an improving legal swap.
      const base = production(original)
      const portions = (removed?: FastProfile, added?: FastProfile) => target ?
        Math.min(mealTimes.length, ...target.ingredients.map(({id,count}) =>
          ((base.ingredients[id] ?? 0) - (removed?.ingredients[id] ?? 0) + (added?.ingredients[id] ?? 0)) / count)) : 0
      const currentPortions = portions()
      const energy = target ? recipeEnergy(target,settings) * (1+settings.areaBonus) : 0
      let gain = 0, replacement: string[] | undefined
      for (const pos of movable) {
        const removed = profiles.get(original[pos]!)!
        const needsHealer = removed.healer && !original.some((uid,i) => i!==pos && profiles.get(uid)!.healer)
        const rest = original.filter((_,i) => i !== pos)
        for (const uid of pools(parent.recipeId, rest).shortlist) {
          const added = profiles.get(uid)!
          if (original.includes(uid) || needsHealer && !added.healer) continue
          const delta = added.direct - removed.direct + energy * (portions(removed,added) - currentPortions)
          if (delta <= gain) continue
          const candidate = [...original]
          candidate[pos] = uid
          if (teamRestrictionError(candidate.map(id => roster.get(id)!))) continue
          gain = delta
          replacement = candidate
        }
      }
      if (replacement) proposals.push(steady(replacement))
    }
    return proposals
  }
  const high=o.precision==='high'
  const crossSlot = (pool:ScorePolicy[],limit:number) => crossSlotRosters(request,profiles,pool,limit)
  const relief = (pool:ScorePolicy[],limit:number) => reliefRosters(request,profiles,pool,expectedSlots,limit)
  return Object.assign(optimize,{pools,crossSlot,relief,explore:(parents:ScorePolicy[])=>exploreRosters(parents,high,(parent,team)=>{
    const dish=RECIPES.find(r=>r.id===parent.recipeId)
    return moves(team,dish,dish?recipeEnergy(dish,settings)*(1+settings.areaBonus):0,high?4:2)
  })})
}
