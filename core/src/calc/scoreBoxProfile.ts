import rules from '../data/rule-parameters.resource'
import { resourceRevision } from '../resources/runtime'
import { berryEnergyAt } from './berry'
import { pokeById } from './data'
import { berriesPerHelp, selectedIngredientDrops, unlockedIngredientSlots } from './ingredients'
import { actorSkill } from './mainSkills'
import { effectiveSkillLevel, unlockedSubskills } from './member'
import { resolveMemberSkill } from './mew'
import { withEffectiveNature } from './natureLabels'
import { PokemonSpecialty, specialtyId } from './pokemonCategories'
import { findingRate } from './produce'
import { scoreCandidates, type ScoreRequest } from './scorePlan'
import { fastRoster } from './scoreScreening'
import { sampledEffects } from './scoreSkills'
import { modelIngredientPool } from './skillModel'
import { specialtyHit } from './specialty'
import { SPECIAL_TEAM_POKEMON, teamRestrictionError } from './teamRestrictions'

type Member = ScoreRequest['box'][number]

// P0. Quantities are per 100 ordinary, unblocked helps. No weekly modifiers.
function describe(member: Member) {
  const m = withEffectiveNature(member)
  const poke = pokeById(m.pokeId)!
  const selected = resolveMemberSkill(poke, m)
  const skill = actorSkill(selected.name, poke.id, selected.id)
  const model = skill?.model
  const effects = sampledEffects(model?.effects ?? [])
  const subs = unlockedSubskills(m.level, m.subskills)
  const level = effectiveSkillLevel(m.level, m.skillLevel, m.subskills, selected.name)
  const drops = selectedIngredientDrops(poke.ingredients, m.ingredientSlots, m.level)
  const slots = unlockedIngredientSlots(m.level)
  const foodRate = findingRate(poke.ingredientRate, m.nature, 'ingredient', subs, 'ingS', 'ingM')
  const skillRate = findingRate(selected.rate, m.nature, 'skill', subs, 'skillS', 'skillM')
  const natural: Record<number, number> = {}
  for (const d of drops) natural[d.id] = (natural[d.id] ?? 0) + 100 * foodRate * d.amount / drops.length
  const berries = berriesPerHelp(poke.specialty, subs, rules.modules.produce.berryPerHelp.berrySFruitBonus)
  const bonusBerries = effects.some(e => e.op === 'berries')
  const burst = bonusBerries && model?.classification !== 'healAll' && model?.classification !== 'healOne'
  const supply = effects.some(e => e.op === 'ingredients' && !!e.pool)
  const incidental = effects.some(e => e.op === 'firstIngredient' || (e.op === 'ingredients' && !e.pool))
  const skillFoods = [...new Set(effects.flatMap(e => e.op === 'ingredients'
    ? modelIngredientPool(e.pool).map(i => i.id) : e.op === 'firstIngredient' && drops[0] ? [drops[0].id] : []))]
  const roles = {
    berry: specialtyHit(poke.specialty, PokemonSpecialty.Berry) || burst,
    food: specialtyHit(poke.specialty, PokemonSpecialty.Ingredient) || supply,
    burst, supply, incidental, bonusBerries,
    charge: effects.some(e => e.op === 'charge' || e.op === 'accumulateRelease'),
    heal: model?.classification === 'healAll' || model?.classification === 'healOne' ||
      effects.some(e => e.op === 'heal' && (e.target?.kind === 'team' || e.target?.kind === 'random')),
    self: model?.classification === 'healSelf' || effects.some(e => e.op === 'heal' && e.target?.kind === 'self'),
    support: effects.some(e => e.op === 'help' || e.op === 'skillOnlyHelp' || e.op === 'grantSkillActivation'),
    pot: effects.some(e => e.op === 'pot'), crit: effects.some(e => e.op === 'crit'),
  }
  return { uid: m.uid, pokeId: poke.id, name: poke.name, level: m.level, type: poke.berryType,
    specialty: specialtyId(poke.specialty), roles, subs, skill: selected.name, skillLevel: level,
    max: skill?.maxLevel, full: level === skill?.maxLevel, skillRate, skillFoods, foodRate,
    slots, choices: [...m.ingredientSlots], drops, natural, special: SPECIAL_TEAM_POKEMON.has(poke.id),
    berryEnergy: 100 * (1 - (drops.length ? foodRate : 0)) * berries * berryEnergyAt(poke.berry, m.level) }
}

export type BoxProfileMember = ReturnType<typeof describe>

/** Each instance keeps only the last Box. Recompute legality and screening on every call. */
export function createBoxProfileScanner() {
  let cache = new Map<string, BoxProfileMember>()
  return (box: Member[], options: ScoreRequest['options']) => {
    const { candidates, excluded } = scoreCandidates(box)
    const blocked = new Set(options.excluded)
    const fixed = new Set(options.fixed)
    const pool = fastRoster(candidates, options)
    const retained = new Set(pool.map(m => m.uid))
    const next = new Map<string, BoxProfileMember>()
    let hits = 0
    const revision = resourceRevision()
    const members = candidates.map(m => {
      const key = JSON.stringify([revision, m])
      const saved = cache.get(key)
      if (saved) hits++
      const profile = saved ?? describe(m)
      next.set(key, profile)
      return profile
    })
    cache = next
    const training = members.filter(m => !blocked.has(m.uid))
    const screened = training.filter(m => retained.has(m.uid))
    const locked = screened.filter(m => fixed.has(m.uid))
    if (locked.length !== fixed.size || locked.length > 5 || teamRestrictionError(locked))
      throw new Error('固定个体缺失、被排除或不符合组队限制')
    // Ordinary members are interchangeable for legality. Only special pairs can
    // increase the number of simultaneous special slots beyond one.
    const flexible = screened.filter(m => !fixed.has(m.uid))
    const ordinary = flexible.filter(m => !m.special)
    const special = flexible.filter(m => m.special && !teamRestrictionError([...locked, m]))
    const pairs = special.flatMap((a, i) => special.slice(i + 1)
      .filter(b => !teamRestrictionError([...locked, a, b])).map(b => [a.uid, b.uid]))
    const free = 5 - locked.length
    const possible = ordinary.length + (pairs.length ? 2 : Number(special.length > 0)) >= free
    const paired = new Set(pairs.flat())
    const available = possible ? screened.filter(m => fixed.has(m.uid) || (free > 0 &&
      (!m.special || (special.includes(m) && (ordinary.length >= free - 1 || paired.has(m.uid)))))) : []
    return { imported: box.length, excluded, members, training, screened, available, hits,
      fixed: [...fixed], possible, pairs: possible && free >= 2 ? pairs : [] }
  }
}
