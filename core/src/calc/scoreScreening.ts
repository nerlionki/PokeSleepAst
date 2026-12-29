import { recipeById } from './catalogIds'
import { recipeEnergy } from './cook'
import { pokeById } from './data'
import { actorSkill } from './mainSkills'
import { resolveMemberSkill } from './mew'
import { PokemonSpecialty } from './pokemonCategories'
import { stagesLeft } from './ribbon'
import type { FastProfile } from './scoreOptimizer'
import { scoreBounds, type ScorePolicy, type ScoreRequest, type ScoreTrial } from './scorePlan'
import { sampledEffects } from './scoreSkills'
import { specialtyHit } from './specialty'
import { nextSpecialTeamState, type SpecialTeamState } from './teamRestrictions'

type Member = ScoreRequest['box'][number]

// Search-only cutoffs. Do not restrict the Box picker, meal planner or baseline.
function passesScreen(member: Member) {
  if (member.pokeId === 113) return true // Chansey
  const poke = pokeById(member.pokeId)!
  if (member.level >= 30 && specialtyHit(poke.specialty, PokemonSpecialty.Ingredient)) return true
  if (member.level >= 50 && stagesLeft(member.pokeId) === 0) return true
  const skill = resolveMemberSkill(poke,member)
  const model = actorSkill(skill.name,poke.id,skill.id)?.model
  return model?.classification === 'healAll' || model?.classification === 'healOne' ||
    sampledEffects(model?.effects ?? []).some(effect => effect.op === 'heal' &&
      (effect.target?.kind === 'team' || effect.target?.kind === 'random'))
}

// Count the largest legal team for each special-species combination. A greedy
// pick could miss the allowed pair, or fill a slot needed by a fixed member.
function canFillTeam(pool: Member[], fixed: Set<string>) {
  let start: SpecialTeamState = 'none'
  for (const member of pool) if (fixed.has(member.uid)) {
    const next = nextSpecialTeamState(start, member.pokeId)
    if (!next) return false
    start = next
  }
  const sizes = new Map<SpecialTeamState,number>([[start,fixed.size]])
  for (const member of pool) {
    if (fixed.has(member.uid)) continue
    for (const [state,count] of [...sizes]) {
      const next = nextSpecialTeamState(state,member.pokeId)
      if (!next) continue
      if (count + 1 >= 5) return true
      sizes.set(next,Math.max(sizes.get(next) ?? 0,count+1))
    }
  }
  return false
}

/** Input is the validated roster, in Box order. Always respect explicit exclusions. */
export function fastRoster(candidates: Member[], options: ScoreRequest['options']) {
  const fixed = new Set(options.fixed)
  const blocked = new Set(options.excluded)
  const eligible = candidates.filter(p => !blocked.has(p.uid))
  const filtered = eligible.filter(p => fixed.has(p.uid) || passesScreen(p))
  return canFillTeam(filtered,fixed) ? filtered : eligible
}

/** Order only new challengers. Estimated production never enters a trial's
 * score. Keep the original policy IDs for tie breaks and checkpoint replay. */
export function orderChallengers(rows: ScoreTrial[], policies: ScorePolicy[],
  profiles: ReadonlyMap<string, FastProfile>, request: ScoreRequest) {
  const { options, settings } = request
  const estimates = new Map<number, number>()
  for (const { id } of rows) {
    const policy = policies[id]!
    const recipe = policy.recipeId == null ? undefined : recipeById(policy.recipeId)
    const energy = recipe ? recipeEnergy(recipe,settings) * (1 + settings.areaBonus) : 0
    let best = 0
    for (const team of policy.day) {
      let direct = 0
      const supply = { ...options.bag }
      for (const uid of team) {
        const profile = profiles.get(uid)!
        direct += profile.direct
        if (recipe) for (const item of recipe.ingredients)
          supply[item.id] = (supply[item.id] ?? 0) + (profile.ingredients[item.id] ?? 0)
      }
      let portions: number = options.meals.length
      if (recipe) for (const item of recipe.ingredients)
        portions = Math.min(portions, (supply[item.id] ?? 0) / item.count)
      best = Math.max(best, direct + portions * energy)
    }
    estimates.set(id,best)
  }
  return rows.sort((a,b) => estimates.get(b.id)! - estimates.get(a.id)! || a.id - b.id)
}

export const rotationSeats = 3

// A shared timetable is evidence for an earlier check, never a shared score.
// Menu and response variants must still be sampled on their own seeds.
export function hasSampledRotation(refs:ScoreTrial[], policies:ScorePolicy[], id:number, samples:number) {
  const rotation=policies[id]?.rotation
  if (!rotation) return false
  const times=Object.keys(rotation).map(Number)
  if (!times.length) return false
  return refs.some(ref=>{
    if (ref.id===id || ref.count<samples) return false
    const other=policies[ref.id]?.rotation
    if (!other) return false
    if (other===rotation) return true
    return times.every(time=>{
      const team=rotation[time]!, prior=other[time]
      return prior && prior.length===team.length && team.every((uid,i)=>uid===prior[i])
    }) && Object.keys(other).length===times.length
  })
}

// Rotations have their own seats. A strong conventional plan can establish
// a gap without actually displacing the challenger in the rotation bracket.
function competitiveRotation(mean:number, swaps:number, refs:ScoreTrial[], count:number, policies:ScorePolicy[]) {
  let ahead=0
  for (const ref of refs) {
    if (ref.stopped || ref.count!==count || !policies[ref.id]?.rotation || policies[ref.id]!.relief) continue
    const score=ref.sum/count
    if (mean<0.95*score) return false
    if (score>mean && ref.swaps/count<=swaps && ++ahead>=rotationSeats) return false
  }
  return true
}

// All three goals need a competitive mean. Use common seeds and require
// evidence from distinct score sequences, not policy aliases.
// This is a screening margin, not a confidence interval after selection.
export function clearShortlistGap(totals:number[], swaps:number, refs:ScoreTrial[],
  count:number, policies:ScorePolicy[], id:number, highPrecision=false) {
  const candidate=policies[id]
  const n=totals.length
  if (!candidate || candidate.relief || n<3 || n>=count) return false
  // Through four seeds an ordinary challenger may still win on stability or
  // fewer switches. Require three ordinary witnesses that beat both tests.
  const earlyRegular=highPrecision && n<=4 && !candidate.rotation
  const witnesses=new Set<string>()
  // Let the rotation bracket fill before comparing it to ordinary plans.
  let rotationsNeeded=candidate.rotation ? rotationSeats : 0
  const mean=totals.reduce((sum,x)=>sum+x,0)/n
  const spread=earlyRegular ? totals.reduce((sum,x)=>sum+(x-mean)**2,0) : 0
  for (const ref of refs) {
    if (ref.stopped || ref.count!==count || !policies[ref.id] || policies[ref.id]!.relief) continue
    if (rotationsNeeded && policies[ref.id]!.rotation) rotationsNeeded--
    if (witnesses.size<3 && mean<0.95*ref.sum/count) {
      if (earlyRegular) {
        if (policies[ref.id]!.rotation || ref.swaps/count>swaps/n) continue
        let center=0, squared=0
        for (let i=0;i<n;i++) center+=ref.totals[i]!
        center/=n
        for (let i=0;i<n;i++) squared+=(ref.totals[i]!-center)**2
        if (squared>spread) continue
      }
      let sum=0, squares=0, every=true
      for (let i=0;i<n;i++) {
        const gap=totals[i]!-0.95*ref.totals[i]!
        sum+=gap
        squares+=gap*gap
        if (gap>=0) every=false
      }
      // If the challenger switches less, require a loss on every seed.
      if (sum<0 && (every || ref.swaps/count<=swaps/n)) {
        const error=Math.sqrt(Math.max(0,squares-sum*sum/n)/(n*(n-1)))
        if (sum/n+3*error<0) witnesses.add(ref.totals.join(','))
      }
    }
    if (!rotationsNeeded && witnesses.size>=3) {
      return !(highPrecision && candidate.rotation && competitiveRotation(mean,swaps/n,refs,count,policies))
    }
  }
  return false
}

// Only canonicalize fields that the simulator cannot read in this mode.
// A rotation may still consult day[0] at start or when enforcing fixed slots.
export function screeningKey(p: ScorePolicy, request: ScoreRequest) {
  const rotation = p.rotation?.[scoreBounds(request.options).start] && !p.dayAlternates && !p.relief
  const normalized = {
    ...p, kind: undefined, lowSwitchVariant: undefined, sleepWithHealer: undefined,
    collectMode: p.collectMode ?? 'all', lookaheadNodes: p.lookaheadNodes ?? 1,
    recipeId: p.mealRecipeIds ? undefined : p.recipeId,
    // A timed route starting on its own scheduled roster never consults
    // the day pool unless it may respond or fall back to pinned members.
    day: rotation && !p.responsive && !request.options.fixed?.length ? undefined : p.day,
    // With a weekly plan only the presence of mealRecipeIds enables reserves.
    mealRecipeIds: rotation && p.weeklyRecipes && p.mealRecipeIds ? [] : p.mealRecipeIds,
    juiceAt: rotation && !request.options.useJuice ? undefined : p.juiceAt,
    rollingReserve: p.mealFallback ? undefined : p.rollingReserve,
    allowHealerRest: p.dayAlternates ? p.allowHealerRest : undefined,
    adaptiveDay: p.dayAlternates ? p.adaptiveDay : undefined,
    foodTeamByMeal: rotation || p.day.length === 1 ? undefined : p.foodTeamByMeal,
    foodWindow: rotation || p.day.length === 1 ? undefined : p.foodWindow,
    rotateMinutes: rotation ? undefined : p.rotateMinutes,
    settle: request.options.device || p.dayAlternates ? p.settle : undefined,
  }
  return JSON.stringify(Object.entries(normalized).filter(([,v]) => v !== undefined)
    .sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0))
}
