import type { FastProfile } from './scoreOptimizer'
import { scoreCandidates, type ScoreRequest } from './scorePlan'
import type { MealSlot } from './scoreRotation'
import { specialtyHit } from './specialty'
import { PokemonSpecialty, specialtyId } from './pokemonCategories'
import { RECIPES, pokeById } from './data'
import { actorSkill } from './mainSkills'
import { effectiveSkillLevel } from './member'
import { resolveMemberSkill } from './mew'
import { sampledEffects } from './scoreSkills'
import { nextSpecialTeamState, SPECIAL_TEAM_POKEMON, type SpecialTeamState } from './teamRestrictions'

const outsideProbability = 0.05
type Reason = 'berry' | 'food' | 'direct' | 'recovery' | 'burst' | 'pot' | 'crit' |
  'legacyDirect' | 'legacySupport' | 'legacyFallback' | `ingredient:${number}`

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

// Only the member's own unlocked levels qualify. Composite heals which
// also grant berries (e.g. Lunar Blessing) belong to recovery, never both.
function protectedRole(p: ScoreRequest['box'][number]) {
  const poke = pokeById(p.pokeId)!
  const resolved = resolveMemberSkill(poke,p)
  const skill = actorSkill(resolved.name,poke.id,resolved.id)
  if (!skill || effectiveSkillLevel(p.level,p.skillLevel,p.subskills,skill.name) !== skill.maxLevel) return
  const kind = skill.model.classification
  if (kind === 'healAll' || kind === 'healOne') return 'recovery'
  if (sampledEffects(skill.model.effects).some(effect => effect.op === 'berries')) return 'burst'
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
  const recovery: string[] = [], burst: string[] = [], legacyRecovery: string[] = []
  const special = new Map<string,number>()
  for (const p of scoreCandidates(request.box).candidates) {
    if (!profiles.has(p.uid)) continue
    if (SPECIAL_TEAM_POKEMON.has(p.pokeId)) special.set(p.uid,p.pokeId)
    if (blocked.has(p.uid)) continue
    const role = protectedRole(p)
    if (role === 'burst') burst.push(p.uid)
    if (role === 'recovery') {
      recovery.push(p.uid)
      if (specialtyId(pokeById(p.pokeId)!.specialty) === PokemonSpecialty.Skill) legacyRecovery.push(p.uid)
    }
  }
  const diagnostics = { maxSize: 0, over40: 0 }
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
    // Keep V32's deterministic candidates in their original order, including
    // the old outside donors even when the enlarged priority pool absorbs them.
    const legacy = new Set([...berries,...food,...legacyRecovery].filter(uid => !rest.includes(uid)))
    const available = direct.filter(uid => !rest.includes(uid))
    const extras = available.filter(uid => !legacy.has(uid))
    const support = extras.find(uid => profile(uid).healer || profile(uid).crit ||
      profile(uid).pot || profile(uid).subs?.includes('helpingBonus'))
    const reasons = new Map<string,Set<Reason>>()
    function mark(uid: string | undefined, reason: Reason) {
      if (uid == null || rest.includes(uid)) return
      let tags = reasons.get(uid)
      if (!tags) reasons.set(uid,tags = new Set())
      tags.add(reason)
    }
    for (const uid of berries) mark(uid,'berry')
    for (const uid of food) mark(uid,'food')
    for (const uid of recovery) mark(uid,'recovery')
    for (const uid of burst) mark(uid,'burst')
    for (const uid of available.slice(0,10)) mark(uid,'direct')
    if (target && meals) for (const {id,count} of target.ingredients) {
      if ((stock[id] ?? 0) >= count*meals) continue
      let best: string | undefined, amount = 0
      for (const uid of available) {
        const supply = profile(uid).ingredients[id] ?? 0
        if (supply > amount) { best = uid; amount = supply }
      }
      mark(best,`ingredient:${id}`)
    }
    mark(available.find(uid => profile(uid).pot),'pot')
    mark(available.find(uid => profile(uid).crit),'crit')
    const preferred = new Set(reasons.keys())
    const inside = [...preferred]
    const outside = available.filter(uid => !preferred.has(uid))
    const legacyExtras = legacy.size ? extras.slice(0,2) : extras
    for (const uid of legacyExtras) mark(uid,legacy.size ? 'legacyDirect' : 'legacyFallback')
    mark(support,'legacySupport')
    const shortlist = [...new Set([...legacy,...legacyExtras,...(support ? [support] : []),...inside])]
    diagnostics.maxSize = Math.max(diagnostics.maxSize,shortlist.length)
    if (shortlist.length > 40) diagnostics.over40++

    // A five-member team includes the member about to leave. Exclude it
    // from the legality check but never draw it back as its own replacement.
    const legal = new Map<SpecialTeamState, [string[],string[]]>()
    function draw(random: () => number, team: string[], outgoing?: string) {
      let state: SpecialTeamState = 'none'
      for (const uid of team) {
        const id = special.get(uid)
        if (id == null || uid === outgoing) continue
        const next = nextSpecialTeamState(state,id)
        if (!next) return
        state = next
      }
      let lists = legal.get(state)
      if (!lists) {
        const allowed = (uid: string) => !special.has(uid) || nextSpecialTeamState(state,special.get(uid)!) != null
        lists = state === 'none' ? [inside,outside] : [inside.filter(allowed),outside.filter(allowed)]
        legal.set(state,lists)
      }
      const [pool,other] = lists
      let free = pool.length, remaining = other.length
      for (const uid of team) {
        if (blocked.has(uid) || rest.includes(uid) || !profiles.has(uid)) continue
        if (special.has(uid) && !nextSpecialTeamState(state,special.get(uid)!)) continue
        if (preferred.has(uid)) free--
        else remaining--
      }
      if (!free && !remaining) return
      const explore = remaining > 0 && (!free || random() < outsideProbability)
      const list = explore ? other : pool
      let n = Math.floor(random() * (explore ? remaining : free))
      for (const uid of list) if (!team.includes(uid) && n-- === 0) return uid
    }
    return { berries, food, preferred, shortlist, draw, reasons }
  }

  // Cache only the fixed-roster pools reused across random walks. A specific
  // swap can instead include all retained team members in its stock estimate.
  const cache = new Map<number | null,ReturnType<typeof build>>()
  function forRecipe(recipeId: number | null, rest?: string[]) {
    if (rest) return build(recipeId,rest)
    if (!cache.has(recipeId)) cache.set(recipeId,build(recipeId,fixed))
    return cache.get(recipeId)!
  }
  return Object.assign(forRecipe,{diagnostics})
}
