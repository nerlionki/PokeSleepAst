import type { FastProfile } from './scoreOptimizer'
import { scoreCandidates, type ScoreRequest } from './scorePlan'
import type { MealSlot } from './scoreRotation'
import { specialtyHit } from './specialty'
import { PokemonSpecialty, specialtyId } from './pokemonCategories'
import { RECIPES, pokeById } from './data'
import { actorSkill } from './mainSkills'
import { effectiveSkillLevel } from './member'

// Scale proposal attempts only. Screening and final review use their original seeds and counts.
const attemptPercent = 50
export function proposalAttempts(full: number) {
  return Math.ceil(full * attemptPercent / 100)
}

type Dish = MealSlot['recipes'][number]['r']
type Stock = Record<number,number>

// Mean fraction of each requirement covered, capped separately so surplus
// of one ingredient cannot compensate for a missing ingredient.
export function coverageGain(dish: Dish, meals: number, stock: Stock, supply: Stock) {
  let gain = 0
  for (const {id,count} of dish.ingredients) {
    const need = count * meals
    const gap = Math.max(0, need - (stock[id] ?? 0))
    gain += Math.min(gap, supply[id] ?? 0) / need
  }
  return gain / dish.ingredients.length
}

// Teammate recovery includes single-target and team heals. Check the member's
// own unlocked levels, independent of temporary activity and island bonuses.
function maxRecoverySpecialist(p: ScoreRequest['box'][number]) {
  const poke = pokeById(p.pokeId)!
  if (specialtyId(poke.specialty) !== PokemonSpecialty.Skill) return false
  const skill = actorSkill(poke.mainSkill, poke.id, poke.mainSkillId)
  const kind = skill?.model.classification
  return !!skill && (kind === 'healAll' || kind === 'healOne')
    && effectiveSkillLevel(p.level, p.skillLevel, p.subskills, skill.name) === skill.maxLevel
}

export function scoreCandidatePools(request: ScoreRequest, profiles: Map<string,FastProfile>, slots: MealSlot[]) {
  const { options } = request
  const fixed = options.fixed ?? []
  const blocked = new Set([...fixed,...(options.excluded ?? [])])
  const members = [...profiles.keys()].filter(uid => !blocked.has(uid))
  const profile = (uid: string) => profiles.get(uid)!
  // Production already resolves favorite berries, EX and each activity phase.
  const berry = (uid: string) => profile(uid).berryEnergy ?? 0
  const berries = members.filter(uid => specialtyHit(profile(uid).specialty, PokemonSpecialty.Berry))
    .sort((a,b) => berry(b)-berry(a)).slice(0,10)
  const ingredients = members.filter(uid => specialtyHit(profile(uid).specialty, PokemonSpecialty.Ingredient))
  const recovery = scoreCandidates(request.box).candidates
    .filter(p => profiles.has(p.uid) && !blocked.has(p.uid) && maxRecoverySpecialist(p))
    .map(p => p.uid)
  const direct = members.slice().sort((a,b) => profile(b).direct-profile(a).direct)
  const menu = new Map<number,Dish>()
  for (const slot of slots) for (const {r} of slot.recipes) menu.set(r.id,r)
  // Profiles report daily output. Use at most a day's worth of portions,
  // including short planning intervals with fewer remaining meal slots.
  const meals = Math.min(options.meals.length,slots.length)

  function build(recipeId: number | null, rest: string[]) {
    // A named target can require a pot skill. Without a target, use the
    // feasible menu generated for this request, including event overrides.
    const target = recipeId == null ? undefined : menu.get(recipeId) ?? RECIPES.find(r => r.id === recipeId)
    const dishes = !meals ? [] : target ? [target] : [...menu.values()]
    const stock: Stock = {...options.bag}
    for (const uid of rest) {
      const rates = profile(uid).ingredients
      for (const id in rates) stock[+id] = (stock[+id] ?? 0) + rates[+id]!
    }
    // The starting coverage is common to every donor, so sort by the
    // increase and omit members who only add already-covered ingredients.
    const food = ingredients.filter(uid => !rest.includes(uid)).map(uid => ({
      uid, gain: dishes.reduce((n,dish) => n + coverageGain(dish,meals,stock,profile(uid).ingredients),0),
    })).filter(row => row.gain > 0)
      .sort((a,b) => b.gain-a.gain || profile(b.uid).direct-profile(a.uid).direct)
      .slice(0,10).map(row => row.uid)
    const preferred = new Set([...berries,...food,...recovery].filter(uid => !rest.includes(uid)))
    const inside = [...preferred]
    const outside = direct.filter(uid => !preferred.has(uid) && !rest.includes(uid))
    // Keep strong direct and support alternatives in deterministic searches.
    const support = outside.find(uid => profile(uid).healer || profile(uid).crit ||
      profile(uid).pot || profile(uid).subs?.includes('helpingBonus'))
    const shortlist = inside.length ? [...inside,...outside.slice(0,2)] : outside
    if (support && !shortlist.includes(support)) shortlist.push(support)
    // Sample uniformly among available replacements. Never waste an
    // attempt on a member already present or strand a small Box.
    function draw(random: () => number, team: string[]) {
      let free = inside.length, other = outside.length
      for (const uid of team) {
        if (preferred.has(uid)) free--
        else if (!blocked.has(uid) && !rest.includes(uid)) other--
      }
      if (!free && !other) return
      const explore = other > 0 && (!free || random() < 0.1)
      const list = explore ? outside : inside
      let n = Math.floor(random() * (explore ? other : free))
      for (const uid of list) if (!team.includes(uid) && n-- === 0) return uid
    }
    return { berries, food, preferred, shortlist, draw }
  }

  // Cache only the fixed-roster pools reused across random walks. A specific
  // swap can instead include all retained team members in its stock estimate.
  const cache = new Map<number | null,ReturnType<typeof build>>()
  function forRecipe(recipeId: number | null, rest?: string[]) {
    if (rest) return build(recipeId,rest)
    if (!cache.has(recipeId)) cache.set(recipeId,build(recipeId,fixed))
    return cache.get(recipeId)!
  }
  return forRecipe
}
