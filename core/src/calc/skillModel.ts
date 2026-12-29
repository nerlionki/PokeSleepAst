import type { ActivityValues } from '../resources/activityModel'
import meta from '../data/meta.resource'
import type { CatalogV3 } from '../resources/modelV3'
import tables from '../data/skill-tables.resource'
import { INGREDIENTS, berryByName, pokeById } from './data'
import { MAIN_SKILLS, clampSkillLevel, type MainSkill, skillByPokedexName } from './mainSkills'
import type { SkillEffect, SkillAmount, SkillBonusTrigger, SkillChance, SkillCondition, SkillProfile, SkillTarget } from './skillModelTypes'

// Personal modifiers are already included in the base. Apply camp and
// event adjustments exactly once before capping the two independent values.
export function adjustedSkill(rate: number, level: number, cap: number,
  camp: {skillMultiplier: number, skillLevels: number},
  activity: Pick<ActivityValues, 'skillRateMultiplier' | 'skillLevelBonus'>) {
  return {
    rate: Math.min(1, rate * camp.skillMultiplier * activity.skillRateMultiplier),
    level: Math.min(cap, level + camp.skillLevels + activity.skillLevelBonus),
  }
}
export function rewardModifiers(effects: ActivityValues) {
  return { ingredient: effects.skillIngredientMultiplier, berry: effects.skillBerryMultiplier,
    shards: effects.skillDreamShardsMultiplier, healing: effects.skillHealingMultiplier }
}
export const SKILL_EXECUTION = tables.modules.mainSkills.execution
export interface SkillModelState {
  disguiseReady?: number
  disguise?: boolean
  activationBonus?: SkillBonusTrigger
  /** Marginal probability of a pending nonstacking collection activation. */
  expectedActivationBonus?: number
}
export const lifecycleEvents = {
  sleepStart: 1, sleepEnd: 2, sleepResearch: 3, gameDay: 4, week: 5,
  teamChange: 6, campChange: 7, collection: 8, activation: 9, expiration: 10,
} as const
type LifecycleEvent = keyof typeof lifecycleEvents
// Use the actor instance as owner, including when executing a copied skill.
// Keep the original fields so persisted checkpoints retain their meaning.
export function resetSkillModelState(actor: SkillModelState, event: LifecycleEvent) {
  const reset = SKILL_EXECUTION.stateResets.onceBonus
  if (reset.event === event) { actor.disguiseReady = reset.expected; actor.disguise = reset.sampled }
  if (event === 'sleepResearch' || event === 'campChange') {
    actor.activationBonus = undefined
    actor.expectedActivationBonus = undefined
  }
}

export function grantActivation(actor: SkillModelState, trigger: SkillBonusTrigger) {
  if (actor.activationBonus) return false
  actor.activationBonus = trigger
  return true
}

/** Expected-state approximation: only the previously empty probability mass can acquire a bonus. */
export function grantExpectedActivation(actor: SkillModelState, probability: number) {
  const ready = actor.expectedActivationBonus ?? 0
  actor.expectedActivationBonus = ready + (1 - ready) * Math.min(1, Math.max(0, probability))
}

/** Consume only the mass present at the start of collection; retain new grants from regular skills. */
export function takeExpectedActivation(actor: SkillModelState, beforeCollection: number): number {
  const amount = Math.min(actor.expectedActivationBonus ?? 0, Math.max(0, beforeCollection))
  actor.expectedActivationBonus = (actor.expectedActivationBonus ?? 0) - amount
  return amount
}

export function consumeOnce(actor: SkillModelState, chance: number, attempts: number, sample?: () => number) {
  if (sample) {
    if (!actor.disguise || !(sample() < chance)) return 0
    actor.disguise = false
    return 1
  }
  const ready = actor.disguiseReady ?? SKILL_EXECUTION.stateResets.onceBonus.expected
  const success = ready * (1 - (1 - chance) ** attempts)
  actor.disguiseReady = ready - success
  return success
}

export function advanceStockpile(actor: { stockpile?: number[] | number }, max: number, chance: number,
  row: readonly (string | number)[], attempts: number, sample?: () => number) {
  if (sample) {
    const stack = typeof actor.stockpile === 'number' ? actor.stockpile : 0
    if (stack >= max || sample() < chance) {
      actor.stockpile = 0
      return Number(row[stack])
    }
    actor.stockpile = stack + 1
    return undefined
  }
  let state = Array.isArray(actor.stockpile) ? actor.stockpile : [1, ...Array<number>(max).fill(0)]
  let strength = 0
  for (let remaining = attempts; remaining > 1e-10; remaining -= 1) {
    const weight = Math.min(1, remaining), next = state.map(mass => mass * (1 - weight))
    state.forEach((mass, stack) => {
      const release = stack === max ? 1 : chance
      strength += mass * weight * release * Number(row[stack])
      next[0]! += mass * weight * release
      if (stack < max) next[stack + 1]! += mass * weight * (1 - release)
    })
    state = next
  }
  actor.stockpile = state
  return strength
}

export function takeSkillActivationBonus(actor: SkillModelState, hasStoredSkill: boolean): boolean {
  if (actor.activationBonus !== 'collection' && !(hasStoredSkill && actor.activationBonus === 'storedSkill')) return false
  actor.activationBonus = undefined
  return true
}

export interface ModelActor { activationBonus?: SkillBonusTrigger; pokeId: number; skill: string; berry: string; energy: number; rate?: number }
export interface ModelContext {
  profile: SkillProfile; skill: MainSkill; level: number; actor: ModelActor; team: ModelActor[]
  random(): number; firstIngredient: string; target?: ModelActor; supportTeamSize?: number
}
export function ownedSelectionSkill(pokeId: number) {
  return MAIN_SKILLS.find(skill => skill.model.selection?.kind === 'choose' && skill.model.selection.owners?.includes(pokeId))
}
export function modelFirstIngredient(pokeId: number, slot: number | null | undefined) {
  const id = slot == null ? undefined : pokeById(pokeId)?.ingredients[slot]?.id
  return id == null ? '' : String(id)
}
export function modelCondition(condition: SkillCondition | undefined, ctx: ModelContext): boolean {
  if (!condition) return true
  if ('all' in condition) return condition.all.every(item => modelCondition(item, ctx))
  if ('firstIngredient' in condition) return Boolean(ctx.firstIngredient)
  if ('targetTypeNot' in condition) return berryByName((ctx.target ?? ctx.actor).berry)?.type !== condition.targetTypeNot
  return ctx.team.some(target => (!condition.excludeSelf || target !== ctx.actor)
    && ('teamPokemon' in condition ? condition.teamPokemon.includes(target.pokeId)
      : condition.teamSkillTags.some(tag => skillByPokedexName(target.skill, target.pokeId)?.model.tags.includes(tag))))
}
export function conditionNeedsTarget(condition: SkillCondition): boolean {
  return 'targetTypeNot' in condition || 'all' in condition && condition.all.some(conditionNeedsTarget)
}
// Preserve catalog order and sampled RNG calls. Cache only immutable snapshot inputs.
const ingredientPools = new WeakMap<number[], typeof INGREDIENTS>()
export function modelIngredientPool(ids?: number[]) {
  if (!ids) return INGREDIENTS
  let pool = ingredientPools.get(ids)
  if (!pool) {
    pool = INGREDIENTS.filter(item => ids.includes(item.id))
    if (!pool.length || pool.length !== ids.length) throw new Error('Invalid skill ingredient pool')
    ingredientPools.set(ids, pool)
  }
  return pool
}
const parameters = (meta as { modelV3?: CatalogV3 }).modelV3?.skillParameters
const ids = new Map<number, Map<string, number>>()
const byId = new Map<number, Map<number, { unit: number, values: number[] }>>()
for (const [key, rows] of Object.entries(parameters ?? {})) {
  ids.set(Number(key), new Map(rows.map(row => [row.label, row.id])))
  byId.set(Number(key), new Map(rows.map(row => [row.id, row])))
}
export function skillParameter(skillId: number, parameterId: number, level: number) {
  const parameter = byId.get(skillId)?.get(parameterId)
  const value = parameter?.values[level - 1]
  if (!parameter || value == null) throw new Error('Invalid skill parameter ' + skillId + '/' + parameterId)
  return { value, unit: parameter.unit }
}
const numericLevels = new WeakMap<MainSkill, Map<string, number[]>>()
function columnValues(skill: MainSkill) {
  let levels = numericLevels.get(skill)
  if (!levels) {
    levels = new Map(skill.columns.map((label, index) => [label, skill.levels.map(row => Number(row[index]?.replace('%','')))]))
    numericLevels.set(skill, levels)
  }
  return levels
}
export function modelAmount(value: SkillAmount | undefined, ctx: ModelContext): number {
  if (value == null) return 0
  if (typeof value === 'number') return value
  if ('column' in value) {
    if (parameters) {
      const id = ids.get(ctx.skill.id)?.get(value.column)
      if (id == null) throw new Error('Unknown skill parameter')
      const parameter = skillParameter(ctx.skill.id, id, ctx.level)
      if ((parameter.unit === 2) !== !!value.percent) throw new Error('Invalid skill unit')
      return parameter.value
    }
    const raw = columnValues(ctx.skill).get(value.column)?.[ctx.level - 1]
    if (raw == null || !Number.isFinite(raw)) throw new Error('Invalid skill parameter ' + ctx.skill.id + '/' + value.column)
    return value.percent ? raw / 100 : raw
  }
  if ('range' in value) {
    const lo = modelAmount({ column: value.range[0] }, ctx), hi = modelAmount({ column: value.range[1] }, ctx)
    return ctx.profile === 'expected' ? (lo + hi) / 2 : Math.floor(lo + ctx.random() * (hi - lo + 1))
  }
  if ('table' in value) {
    const table = (tables.modules.skillEffects as unknown as Record<string, number[][]>)[value.table]
    const same = Math.min(SKILL_EXECUTION.sameSpeciesCap, Math.max(1, new Set(ctx.team.filter(member => member.berry === ctx.actor.berry).map(member => member.pokeId)).size)) - 1
    return table?.[ctx.level - 1]?.[same] ?? 0
  }
  if ('add' in value) return value.add.reduce<number>((sum, item) => sum + modelAmount(item, ctx), 0)
  if ('multiply' in value) return value.multiply.reduce<number>((product, item) => product * modelAmount(item, ctx), 1)
  if ('divide' in value) return modelAmount(value.divide[0], ctx) / modelAmount(value.divide[1], ctx)
  if ('maximum' in value) return Math.max(...value.maximum.map(item => modelAmount(item, ctx)))
  if ('level' in value) return ctx.level
  if ('expected' in value) return modelAmount(value[ctx.profile], ctx)
  if ('when' in value) return modelAmount(modelCondition(value.when, ctx) ? value.then : value.otherwise, ctx)
  if ('skill' in value) {
    const skill = MAIN_SKILLS.find(skill => skill.id === value.skill)
    return skill ? modelAmount(value.value, { ...ctx, skill, level: clampSkillLevel(skill.name, ctx.level) }) : 0
  }
  const { chance, hit, miss } = value.randomMultiplier
  return ctx.profile === 'sampled' ? ctx.random() < chance ? hit : miss : chance * hit + (1 - chance) * miss
}
/** Target rate is evaluated only after resolving the effect's own or inherited target. */
export function targetSkillProbability(chance: Extract<SkillChance, { targetSkillRolls: unknown }>, ctx: ModelContext): number {
  const { rate, trials } = chance.targetSkillRolls
  const target = ctx.target ?? ctx.actor
  const raw = rate === 'effective' ? target.rate : pokeById(target.pokeId)?.skillRate
  const p = Math.min(1, Math.max(0, raw ?? 0))
  const count = typeof trials === 'number' ? trials : modelAmount(trials, ctx)
  return 1 - (1 - p) ** count
}

export interface SkillStep {
  profile: SkillProfile
  sourceSkill: number
  executedSkill: number
  level: number
  actorIndex: number
  targetIndex: number
  effect: SkillEffect['op']
  weight: number
}

// Both engines bind the target once per branch. Never roll while tracing.
export function* effectBranches(effect: SkillEffect, base: ModelContext, bound: ModelActor | undefined,
  weight: number, trace?: SkillStep[]) {
  if (effect.profiles && !effect.profiles.includes(base.profile)) return
  if (effect.condition && !conditionNeedsTarget(effect.condition) && !modelCondition(effect.condition, base)) return
  const sampled = base.profile === 'sampled'
  const chance = effect.chance
  if (chance && 'probability' in chance) {
    if (sampled) {
      const roll = base.random()
      if (!(chance.test === 'gte' ? roll >= chance.probability : roll < chance.probability)) return
    } else weight *= chance.expectedProbability ?? (chance.test === 'gte' ? 1 - chance.probability : chance.probability)
  }
  if (weight <= 0) return
  for (const {target, probability} of modelTargets(effect.target, base, bound)) {
    const ctx = { ...base, target }
    if (!modelCondition(effect.condition, ctx)) continue
    if (sampled && effect.op === 'grantSkillActivation' && target.activationBonus) continue
    let mass = weight * probability
    if (chance && 'targetSkillRolls' in chance) {
      if (sampled) {
        if (!(base.random() < targetSkillProbability(chance, ctx))) continue
      } else {
        mass *= targetSkillProbability(chance, ctx)
        if (mass <= 0) continue
      }
    }
    if (trace && trace.length < 200) trace.push({
      profile: base.profile, sourceSkill: skillByPokedexName(base.actor.skill, base.actor.pokeId)?.id ?? base.skill.id,
      executedSkill: base.skill.id, level: base.level, actorIndex: base.team.indexOf(base.actor),
      targetIndex: base.team.indexOf(target), effect: effect.op, weight: mass,
    })
    yield { target, ctx, mass }
  }
}

export function* modelTargets(spec: SkillTarget | undefined, ctx: ModelContext, bound?: ModelActor): Generator<{ target: ModelActor; probability: number }> {
  const target = bound ?? ctx.actor
  if (!spec || spec.kind === 'self') { yield { target, probability: 1 }; return }
  if (spec.kind === 'team') { yield* ctx.team.map(target => ({ target, probability: 1 })); return }
  const team = spec.excludeSelf ? ctx.team.filter(member => member !== ctx.actor) : ctx.team
  const count = Math.min(spec.count ?? 1, team.length)
  if (!count) return
  if (ctx.profile === 'sampled') {
    const available = [...team]
    const pick = (rows: ModelActor[]) => rows[Math.floor(ctx.random() * rows.length)]!
    for (let i = 0; i < count; i++) {
      let chosen: ModelActor
      if (spec.sampled) {
        const ranked = [...available].sort((a, b) => a.energy - b.energy)
        const lowest = spec.sampled.randomLowestTies ? ranked.filter(member => member.energy === ranked[0]!.energy) : [ranked[0]!]
        chosen = ctx.random() < spec.sampled.lowestChance ? spec.sampled.randomLowestTies ? pick(lowest) : lowest[0]! : pick(available)
      } else chosen = pick(available)
      available.splice(available.indexOf(chosen), 1)
      yield { target: chosen, probability: 1 }
    }
    return
  }
  const config = spec.expected
  if (!config && spec.sampled && count === 1) {
    const minimum = Math.min(...team.map(target => target.energy))
    const lowest = team.filter(target => target.energy === minimum)
    const priority = spec.sampled.randomLowestTies ? lowest : lowest.slice(0, 1)
    const bias = spec.sampled.lowestChance
    yield* team.map(target => ({ target, probability: (1 - bias) / team.length + (priority.includes(target) ? bias / priority.length : 0) }))
    return
  }
  if (!config || config.supportSize) { yield* team.map(target => ({ target, probability: count / Math.max(team.length, config?.supportSize ? ctx.supportTeamSize ?? team.length : team.length) })); return }
  const ranked = [...team].sort((a, b) => a.energy - b.energy)
  const weights = config.rankWeights && team.length === config.fullTeamSize ? config.rankWeights
    : config.rankWeights ? ranked.map(() => count / team.length)
      : ranked.map((_, index) => index === 0 ? config.firstWeight! : config.otherWeight!)
  const total = weights.reduce((sum, value) => sum + value, 0)
  yield* team.map(target => {
    const ties = config.shareTies ? ranked.flatMap((member, index) => member.energy === target.energy ? [index] : []) : [ranked.indexOf(target)]
    return { target, probability: ties.reduce((sum, index) => sum + weights[index]!, 0) / ties.length * count / total }
  })
}
