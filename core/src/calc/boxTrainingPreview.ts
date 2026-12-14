import type { BoxPokemon, Settings } from '../types'
import clientDefaults from '../data/client-defaults.resource'
import { snapshotActivity } from './activities'
import { criticalOverviewFields } from './boxOverview'
import { calculateCandy, CANDY_PLANNING_ACTIVITY, candyBoostPolicy, createCandyRowFromBox, type CandyBoostId, type CandyResult } from './candyPlan'
import { pokeById } from './data'
import { INGREDIENT_GATES, ingredientColumns, validUnlockedIngredients, unlockedIngredientSlots } from './ingredients'
import {
  applySilverSeed, compareHelpingBonus, defaultTune, effectiveSkillLevel, silverSeedCandidates,
  stepGoldSeed, subskillLevelBonus, SUBSKILL_GATES, unlockedSubskills, type MemberDraft,
} from './member'
import { MEMBER_PRESETS } from './memberPresets'
import { skillByPokedexName } from './mainSkills'
import { resolveMemberSkill } from './mew'
import { produce } from './produce'
import { breakdownProduceIngredients, produceEnergy } from './produceDisplay'
import type { SkillEffect } from './skillModelTypes'
import { isAllRounder } from './specialty'
import { carryLimit } from './timeline'
import { trainingActivityGroups } from './trainingActivity'
import { GAME_LEVEL_MAX, POKEMON_LEVEL_MAX } from './xp'

export function trainingTargetLevels(current: number) {
  if (!Number.isInteger(current) || current < 1 || current > POKEMON_LEVEL_MAX) return []
  const presets = clientDefaults.modules.components_team_ComparePane.LEVELS
  return [current, ...presets.filter(level => level > current)]
}

export function trainingMilestone(member: BoxPokemon, goal: 'ingredient' | 'subskill' | number) {
  if (member.ocrMissing?.includes('level') || !Number.isInteger(member.level) || member.level < 1) return undefined
  const species = pokeById(member.pokeId)
  const gate = typeof goal === 'number' ? goal : (goal === 'ingredient' ? INGREDIENT_GATES : SUBSKILL_GATES)
    .find(level => level > member.level && level <= POKEMON_LEVEL_MAX)
  if (!species || gate == null || !Number.isInteger(gate) || gate < member.level || gate > POKEMON_LEVEL_MAX) return undefined
  const missing = new Set<string>(member.ocrMissing)
  const projected: BoxPokemon = { ...member, level: gate }
  const reached = (level: number) => level > member.level && level <= gate
  const showUnlock = (level: number) => reached(level) && (typeof goal === 'number' || level === gate)
  const columns = ingredientColumns(species.ingredients)
  const ingredients = goal === 'subskill' ? [] : INGREDIENT_GATES.flatMap((level, slot) => showUnlock(level) ? [{
    level, ingredient: missing.has(`ingredient${slot}`) ? undefined
      : columns[slot]?.find(drop => drop.index === member.ingredientSlots?.[slot]),
  }] : [])
  const subskills = goal === 'ingredient' ? [] : SUBSKILL_GATES.flatMap((level, slot) => showUnlock(level) ? [{
    level, id: missing.has(`subskill${slot}`) ? undefined : member.subskills?.[slot],
  }] : [])
  const unlocksHelpingBonus = SUBSKILL_GATES.some((level, index) =>
    reached(level) &&
    member.subskills?.[index] === 'helpingBonus' && !missing.has(`subskill${index}`))
  return { projected, ingredients, subskills, unlocksHelpingBonus }
}

type TrainingCandyCost = { error: string } | { costs: (CandyResult & { mode: CandyBoostId })[]; quota: number }

export function trainingCandyCost(member: BoxPokemon, target: number): TrainingCandyCost | undefined {
  if (target > GAME_LEVEL_MAX) return { error: '超出糖果增强支持的等级，暂无消耗资料。' }
  if (member.ocrMissing?.includes('level') || (member.ocrMissing?.includes('nature') && !member.natureMinted)) return undefined
  const row = { ...createCandyRowFromBox(member, member.uid), start: member.level, target }
  const modes = ['normal', 'christmas', 'mini'] as const
  const costs = modes.map(mode => {
    const result = calculateCandy(row, mode, undefined, CANDY_PLANNING_ACTIVITY)
    return { mode, ...result }
  })
  const error = costs.find(result => result.error)?.error
  if (error) return { error }
  return { costs, quota: candyBoostPolicy('christmas', CANDY_PLANNING_ACTIVITY).quota }
}

// 按目标等级逐颗应用，保留顺序，避免跨过被其它槽位占用的中间档。
export function trainingSeeds(target: BoxPokemon, gold: number, silverSlots: readonly number[]) {
  const species = pokeById(target.pokeId)
  const skill = species && skillByPokedexName(resolveMemberSkill(species, target).name, species.id)
  const missingSubs = target.ocrMissing?.some(field => field.startsWith('subskill'))
  let draft: MemberDraft = { ...target, tune: target.tune ?? defaultTune(target.pokeId) }
  const upgrades: { index: number; from: string; to: string }[] = []
  const choices: { index: number; from: string; to: string; count: number }[] = []
  if (!missingSubs) {
    for (const index of silverSlots) {
      const next = applySilverSeed(draft, index)
      if (!next) break
      upgrades.push({ index, from: draft.subskills[index]!, to: next.subskills[index]! })
      draft = next
    }
    for (const { index, from } of silverSeedCandidates(draft.level, draft.subskills)) {
      let next = applySilverSeed(draft, index)
      for (let count = 1; next; count++) {
        choices.push({ index, from, to: next.subskills[index]!, count })
        next = applySilverSeed(next, index)
      }
    }
  }
  const knownLevel = !target.ocrMissing?.includes('skillLevel') &&
    !criticalOverviewFields(target, 'ingredients').some(field => field.startsWith('subskill'))
  const bonus = subskillLevelBonus(draft.level, draft.subskills)
  const maxGold = skill && knownLevel ? Math.max(0, skill.maxLevel - draft.skillLevel - bonus) : 0
  const goldUsed = Number.isInteger(gold) ? Math.min(maxGold, Math.max(0, gold)) : 0
  if (goldUsed && skill) {
    const step = stepGoldSeed({ skillLevel: draft.skillLevel, goldSeeds: draft.tune.goldSeeds }, goldUsed, skill.maxLevel, bonus)
    if (step) draft = { ...draft, skillLevel: step.skillLevel, tune: { ...draft.tune, goldSeeds: step.goldSeeds } }
  }
  const projected: BoxPokemon = { ...target, ...draft }
  const levelOf = (row: BoxPokemon) => skill && knownLevel
    ? effectiveSkillLevel(row.level, row.skillLevel, row.subskills, skill.name) : undefined
  const before = levelOf(target)
  const after = levelOf(projected)
  const effects = skill && before && after && before !== after ? skill.columns.flatMap((label, index) => {
    const from = skill.levels[before - 1]?.[index]
    const to = skill.levels[after - 1]?.[index]
    return from && to && from !== to ? [{ label, from, to }] : []
  }) : []
  return { projected, goldUsed, maxGold, upgrades, choices, missingSubs, before, after, effects, skillName: skill?.name }
}

type Metric = { key: 'energy' | 'ingredients' | 'skill' | 'dreamShards' | 'candies' | 'berryJuice'; label: string; delta: number | null }
type IngredientChange = { name: string; before: number; after: number; delta: number; added: boolean }
type ProductionPreview = { error: string } | {
  metrics: Metric[]
  ingredients: IngredientChange[]
  skillIngredients: IngredientChange[]
  carryBonus: number
  activities: ReturnType<typeof trainingActivityGroups>
}

function ingredientChanges(first: Record<string, number>, next: Record<string, number>): IngredientChange[] {
  return Array.from(new Set([...Object.keys(first), ...Object.keys(next)]), name => {
    const before = first[name] ?? 0
    const after = next[name] ?? 0
    return { name, before, after, delta: after - before, added: before === 0 && after > 0 }
  })
}

function energyEffects(effects: readonly SkillEffect[]): boolean {
  return effects.some(effect => effect.op === 'charge' || effect.op === 'berries' ||
    (effect.effects ? energyEffects(effect.effects) : false))
}

export function previewTrainingProduction(settings: Settings, member: BoxPokemon, projected: BoxPokemon): ProductionPreview {
  const species = pokeById(member.pokeId)
  if (!species || criticalOverviewFields(projected, 'ingredients').some(field => field !== 'nature' || !projected.natureMinted) ||
    !validUnlockedIngredients(species.ingredients, projected.ingredientSlots ?? [null, null, null],
      unlockedIngredientSlots(projected.level), isAllRounder(species))) {
    return { error: '请先补全个体的识别资料。' }
  }
  const inventory = (row: BoxPokemon) => carryLimit(0, unlockedSubskills(row.level, row.subskills), false)
  const carryBonus = inventory(projected) - inventory(member)
  const activity = { ...snapshotActivity(settings).activity, teamPokemonIds: [species.id] }
  const calculate = (row: BoxPokemon) => produce({ ...settings, activity }, {
    ...row, wakeEnergy: MEMBER_PRESETS.comparisonWakeEnergy, carryMode: row.tune?.carryMode, ribbonHours: row.tune?.ribbonHours,
  }, compareHelpingBonus(row.level, row.subskills, settings.helpingBonus), undefined, { training: true })
  const before = calculate(member)
  const after = calculate(projected)
  const allRounder = isAllRounder(species)
  const model = skillByPokedexName(resolveMemberSkill(species, member).name, species.id)?.model
  const metrics: Metric[] = []
  const seeded = member.skillLevel !== projected.skillLevel || member.subskills.some((id, i) => id !== projected.subskills[i])
  const first = breakdownProduceIngredients(before)
  const next = breakdownProduceIngredients(after)
  const ingredients = first && next ? ingredientChanges(first.natural, next.natural) : []
  const skillIngredients = first && next ? ingredientChanges(first.skill, next.skill) : []
  if (species.specialty === '食材型' || allRounder || seeded) {
    metrics.push({ key: 'ingredients', label: '自然食材产量', delta: first && next
      ? ingredients.reduce((sum, row) => sum + row.delta, 0) : null })
  }
  if (species.specialty === '技能型' || allRounder || seeded) {
    metrics.push({ key: 'skill', label: '主技能发动次数', delta: after.skillProcs - before.skillProcs })
  }
  if (species.specialty === '树果型' || allRounder || seeded || model?.classification === 'charge' ||
    model?.berryRanking === 'unlimited' || (model && energyEffects(model.effects))) {
    const first = produceEnergy(before)
    const next = produceEnergy(after)
    metrics.push({ key: 'energy', label: '总能量', delta: first.unknownFoodEnergy || next.unknownFoodEnergy
      ? null : next.totalEnergy - first.totalEnergy })
  }
  if (seeded) {
    const rewards = { dreamShards: '梦之碎片', candies: '糖果', berryJuice: '树果汁' } as const
    for (const key of Object.keys(rewards) as (keyof typeof rewards)[]) {
      const from = before.rewards?.[key] ?? 0
      const to = after.rewards?.[key] ?? 0
      if (from || to) metrics.push({ key, label: rewards[key], delta: to - from })
    }
  }
  return { metrics, ingredients, skillIngredients, carryBonus, activities: trainingActivityGroups(settings, activity, member, projected) }
}
