import runtimeParameters from '../data/runtime-parameters.resource'
import type { BoxPokemon } from '../types'
import { addIngredient } from './catalogIds'
import { pokeById } from './data'
import { unlockedSubskills } from './member'
import { resolveMemberSkill } from './mew'
import { scoreSkillRoles } from './scoreSkills'
import { nextSpecialTeamState, type SpecialTeamState } from './teamRestrictions'

const weights = runtimeParameters.modules.scoreSearch.policyPool.values

interface TeamMember {
  uid: string
  pokeId: number
  roles: ReturnType<typeof scoreSkillRoles>
  ingredients: Record<string, number>
}

export interface TeamCandidate extends TeamMember { score: number }
type Recipe = { ingredients: readonly { id: number; count: number }[] }

// Inputs have already passed scoreCandidates. Score search can perturb this
// base score for exploration. A single meal request uses it as-is.
export function foodTeamCandidate(pokemon: BoxPokemon,
  production: { ingredients: Record<string, number>; berryEnergy: number; skillEnergy: number }) {
  const { uid, pokeId } = pokemon
  const poke = pokeById(pokeId)!
  const roles = scoreSkillRoles(resolveMemberSkill(poke, pokemon).name, pokeId)
  const subs = unlockedSubskills(pokemon.level, pokemon.subskills)
  const support = subs.includes('helpingBonus') ? weights.p012 : 0
  const direct = production.berryEnergy + production.skillEnergy
  const candidate: TeamCandidate = { uid, pokeId, roles, ingredients: production.ingredients, score: direct * weights.p016 + support }
  return { candidate, poke, subs, support, direct }
}

// Both planners fill the same remaining slots. Inputs define the starting
// roster, stock, number of meals, role priorities and non-food scores.
export function createTeamSelector(fixed: readonly TeamMember[], bag: Record<string, number>, meals: number) {
  const starters = fixed.map(member => member.uid)
  return (scores: readonly TeamCandidate[], healer: 'include' | 'exclude' | 'any' = 'any',
    recipe?: Recipe, support: readonly ('pot' | 'crit')[] = []) => {
    const selected: string[] = []
    const remaining = scores.filter(row => !starters.includes(row.uid) && (healer !== 'exclude' || !row.roles.teamHeal))
    const available = { ...bag }
    let special: SpecialTeamState = 'none'
    const roles = new Set<'teamHeal' | 'pot' | 'crit'>()
    function add(member: TeamMember) {
      special = nextSpecialTeamState(special, member.pokeId)!
      selected.push(member.uid)
      if (member.roles.teamHeal) roles.add('teamHeal')
      if (member.roles.pot) roles.add('pot')
      if (member.roles.crit) roles.add('crit')
      for (const [id, amount] of Object.entries(member.ingredients)) addIngredient(available, id, amount)
    }
    for (const member of fixed) add(member)
    while (remaining.length && selected.length < weights.p002) {
      const legal = remaining.filter(row => nextSpecialTeamState(special, row.pokeId) != null)
      const required = healer === 'include' && !roles.has('teamHeal') && legal.some(row => row.roles.teamHeal)
        ? 'teamHeal' : support.find(role => !roles.has(role) && legal.some(row => row.roles[role]))
      let candidate: TeamCandidate | undefined
      let best = -Infinity
      for (const row of legal) {
        if (required && !row.roles[required]) continue
        const coverage = recipe?.ingredients.reduce((sum, { id, count }) => {
          const missing = Math.max(0, meals * count - (available[id] ?? 0))
          return sum + Math.min(missing, row.ingredients[id] ?? 0) / count
        }, 0) ?? 0
        const score = row.score + coverage * weights.p015
        if (score > best || score === best && (!candidate || row.uid.localeCompare(candidate.uid) < 0)) {
          candidate = row
          best = score
        }
      }
      if (!candidate) break
      add(candidate)
      remaining.splice(remaining.indexOf(candidate), 1)
    }
    return selected
  }
}
