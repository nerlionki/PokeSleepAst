import { adjustedSkill, ownedSelectionSkill } from './skillModel'
import runtimeParameters from '../data/runtime-parameters.resource'
import ruleCatalogs from '../data/rule-catalogs.resource'
import ruleParameters from '../data/rule-parameters.resource'
import { resolveMemberSkill } from './mew'
import { activityBerrySettings, activityValues, snapshotActivity, assertActivitySupported } from './activities'
import { carryLimit, parseHm, simulateTeam } from './timeline'
import { expectedLoad, trainingInventory, trainingWindow } from './trainingInventory'
import { skillStorageLimit } from './specialty'
import type { ProduceInput, ProduceResult, Settings } from '../types'
import { exEffects } from './exEffects'
import { skillMaxFor, skillByPokedexName } from './mainSkills'
import { berryUnitEnergy } from './berry'
import { pokeById } from './data'
import { instantInterval } from './helpSpeed'
import { berriesPerHelp, findingChance, selectedIngredientDrops, unlockedIngredientSlots } from './ingredients'
import { addIngredient } from './catalogIds'
import { effectiveSkillLevel, unlockedSubskills } from './member'
import { withEffectiveNature } from './natureLabels'
import { ribbonBonus, stagesLeft } from './ribbon'
import { chargeStrength } from './skills'
const produce_berryPerHelp_ruleParameters = ruleParameters.modules.produce.berryPerHelp
const produce_findingRate_ruleParameters = ruleParameters.modules.produce.findingRate
const produce_splitHelps_runtimeParameters = runtimeParameters.modules.produce.splitHelps.values
const produce_config_ruleCatalogs = ruleCatalogs.modules.produce
const produce_produce_ruleParameters = ruleParameters.modules.produce.produce
const produce_produce_runtimeParameters = runtimeParameters.modules.produce.produce.values


const emptyProduceResult = (): ProduceResult => ({ helps: 0, berries: 0, berryEnergy: 0, ingredients: {}, skillProcs: 0, skillEnergy: 0, sneaky: 0, curve: [] })

export function findingRate(base: number, nature: string, stat: 'ingredient' | 'skill', subskills: string[], small: string, medium: string): number {
  return Math.min(1, findingChance(base, nature, stat, subskills.includes(small), subskills.includes(medium), produce_findingRate_ruleParameters.findingS, produce_findingRate_ruleParameters.findingM))
}

function cutDecimal(value: number, places: number): number {
  const scale = 10 ** places
  return Math.floor(value * scale) / scale
}

/**
 * 一次帮忙只出一种：树果，或已解锁的某一槽食材。技能不占用这次帮忙。
 * 食材次数、技能次数按期望计算，不人为补足一次。
 */
export function splitHelps(
  helps: number,
  ingRate: number,
  skillRate: number,
  slots: { id: number, amount: number }[],
  snacking: boolean,
  slotCount = slots.length,
): { berryHelps: number, ingredients: Record<string, number>, skillProcs: number } {
  let skillProcs = cutDecimal(helps * skillRate, 1)
  if (snacking) skillProcs = 0
  let foodHelps = slots.length ? cutDecimal(helps * ingRate * slots.length / Math.max(slots.length, slotCount), 2) : 0
  if (snacking) foodHelps = 0
  const berryHelps = Math.max(0, cutDecimal(helps - foodHelps, 2))
  const ingredients: Record<string, number> = {}
  if (foodHelps > 0 && slots.length) {
    for (const slot of slots) {
      let count = cutDecimal(foodHelps / slots.length * slot.amount, 1)
      if (count >= (produce_splitHelps_runtimeParameters.p001 as 100)) count = Math.floor(count)
      addIngredient(ingredients, slot.id, count)
    }
  }
  return { berryHelps, ingredients, skillProcs }
}

/** 计算和预演说明按同一模拟窗口划分活动生效时段。 */
export function productionBoundaries(period: Settings['period'], start = 0) {
  const end = start + (period === 'week' ? (produce_produce_runtimeParameters.p001 as 7) : 1) * 1440
  const reset = produce_produce_runtimeParameters.p003 as 240
  const firstReset = start >= reset ? reset + 1440 : reset
  const count = period === 'week' ? (produce_produce_runtimeParameters.p002 as 7) : 1
  return [start, ...Array.from({ length: count }, (_, day) => day * 1440 + firstReset).filter(time => time < end), end]
}

/**
 * 个体对比用的日产量。按全天维持传入活力（对比页传满活力）的固定间隔取期望值。
 * 产量拆法对齐 pokeSleepCalc 的 getOneDayHelpCount / getOneDayEnergy。
 */
export function produce(settings: Settings, input: ProduceInput, helpingBonus = settings.helpingBonus, slice?: { minute: number, minutes: number }, comparison?: { naturalOnly?: boolean; skipCooking?: boolean; training?: boolean }): ProduceResult {
  input = withEffectiveNature(input)
  const snapshot = snapshotActivity(settings)
  assertActivitySupported(snapshot.activity, 'production', slice?.minute ?? 240, settings.island)
  settings = snapshot
  const species = pokeById(input.pokeId)
  const selected = species ? resolveMemberSkill(species, input) : null
  const poke = species && selected ? { ...species, mainSkillId: selected.id, mainSkill: selected.name, skillRate: selected.rate } : undefined
  if (!poke) return emptyProduceResult()
  // 纯能量/回复技能在固定活力比较中可使用等价快速公式，其余统一技能结算。
  if (!comparison?.naturalOnly && input.carryMode !== 'full' && (ownedSelectionSkill(input.pokeId) || !skillByPokedexName(poke.mainSkill)?.model.comparisonFastPath)) {
    const sim = simulateTeam(settings, [input], helpingBonus, {
      expectedProcs: true,
      fixedEnergy: input.wakeEnergy ?? produce_produce_ruleParameters.fixedComparisonEnergy,
      skipCooking: comparison?.skipCooking,
      training: comparison?.training,
      expectedNaturalYield: true,
    })
    const result = sim.members[0]!
    return { ...result, cooking: { energy: sim.meals.reduce((sum, meal) => sum + meal.energy, 0), remain: sim.remain } }
  }
  const subs = unlockedSubskills(input.level, input.subskills)
  const window = comparison?.training && input.carryMode !== 'full'
    ? trainingWindow(parseHm(settings.sleepStart), parseHm(settings.sleepEnd)) : undefined
  if (!slice && (snapshot.activity.catalog.activities.length || Object.keys(snapshot.activity.overrides ?? {}).length)) {
    const boundaries = productionBoundaries(settings.period, window?.firstMinute)
    const keys = [...produce_config_ruleCatalogs.produceList1.values, 'carryCapacityBonus', 'carryCapacityMultiplier'] as (keyof import('./activities').ActivityValues)[]
    const signatures = boundaries.slice(0, -1).map(minute => { const row = activityValues(snapshot.activity, settings.island, poke, minute); return JSON.stringify([keys.map(key => row[key]), row.fixedIngredientDrops, activityBerrySettings(snapshot, snapshot.activity, minute).berries]) })
    if (new Set(signatures).size > 1) {
      // 跨活动边界的同一晚仍共用背包和技能库存，不能把各段当作独立的夜晚。
      if (window) {
        return simulateTeam(settings, [input], helpingBonus, {
          expectedProcs: true, fixedEnergy: input.wakeEnergy ?? produce_produce_ruleParameters.fixedComparisonEnergy,
          skipCooking: true, training: true,
        }).members[0]!
      }
      const result = emptyProduceResult()
      for (let i = 0; i < boundaries.length - 1; i++) {
        const row = produce(settings, input, helpingBonus, { minute: boundaries[i]!, minutes: boundaries[i + 1]! - boundaries[i]! }, comparison)
        for (const key of (produce_config_ruleCatalogs.produceList2.values as unknown as readonly ["helps","berries","berryEnergy","skillProcs","skillEnergy","sneaky"])) result[key] += row[key]
        for (const [name, amount] of Object.entries(row.ingredients)) addIngredient(result.ingredients, name, amount)
      }
      return result
    }
  }
  const activity = activityValues(snapshot.activity, settings.island, poke, slice?.minute ?? (produce_produce_runtimeParameters.p004 as 240))
  settings = activityBerrySettings(snapshot, snapshot.activity, slice?.minute ?? 240)
  const ribbon = ribbonBonus(input.ribbonHours ?? 0, stagesLeft(poke.id))
  const energy = Math.min(produce_produce_ruleParameters.energyCap, Math.max(0, input.wakeEnergy ?? settings.sleepScore))
  const favored = settings.berries.includes(poke.berry)
  const ex = exEffects(settings, poke.berry, poke.specialty)
  const seconds = instantInterval(
    poke.interval,
    input.level,
    input.nature,
    subs,
    helpingBonus,
    energy,
    settings.goodCamp,
    settings.island,
    favored,
    ribbon.speedCut,
    ex.speed,
  ) * activity.helpIntervalMultiplier
  const days = settings.period === 'week' ? (produce_produce_runtimeParameters.p005 as 7) : 1
  const helps = seconds > 0 ? ((slice?.minutes ?? days * 1440) * 60) / seconds : 0
  const ingRate = findingRate(poke.ingredientRate, input.nature, 'ingredient', subs, 'ingS', 'ingM')
  const {rate: skillRate, level: skillLv} = adjustedSkill(
    findingRate(poke.skillRate, input.nature, 'skill', subs, 'skillS', 'skillM'),
    effectiveSkillLevel(input.level, input.skillLevel, input.subskills, poke.mainSkill), skillMaxFor(poke.mainSkill), ex, activity)
  const per = berriesPerHelp(poke.specialty, subs, produce_berryPerHelp_ruleParameters.berrySFruitBonus) + activity.berryCountBonus
  const snacking = input.carryMode === 'full'
  const unlocked = unlockedIngredientSlots(input.level)
  const slots = selectedIngredientDrops(poke.ingredients, input.ingredientSlots, input.level)
    .map(drop => ({ id: drop.id, amount: drop.amount + ex.ingredientExtra + activity.ingredientCountBonus }))
  let sneaky = snacking ? helps : 0
  let skillProcs: number | undefined
  if (window) {
    const night = helps / days * window.sleepFraction
    const carry = carryLimit(poke.carry, subs, settings.goodCamp, input.carryMode, ribbon.carry,
      ex.carryExtra + activity.carryCapacityBonus, activity.carryCapacityMultiplier)
    const load = expectedLoad(per, ingRate, slots, activity.fixedIngredientDrops)
    const inventory = trainingInventory(night, load, carry)
    sneaky = days * inventory.sneaky
    const stored = Math.min(skillStorageLimit(poke.specialty), inventory.rolls * skillRate)
    skillProcs = cutDecimal((helps - night * days) * skillRate + stored * days, 1)
  }
  const regular = snacking ? helps : helps - sneaky
  const split = splitHelps(regular, ingRate, skillRate, slots, snacking, comparison?.naturalOnly ? unlocked : slots.length)
  if (skillProcs !== undefined) split.skillProcs = skillProcs
  if (!snacking && slots.length) {
    const foodHelps = cutDecimal(regular * ingRate * slots.length / Math.max(slots.length, comparison?.naturalOnly ? unlocked : slots.length), 2)
    for (const [name, amount] of Object.entries(activity.fixedIngredientDrops)) addIngredient(split.ingredients, name, cutDecimal(foodHelps * amount, 1))
  }
  const berries = cutDecimal((split.berryHelps + (snacking ? 0 : sneaky)) * per, 1)
  const unit = berryUnitEnergy(poke.berry, input.level, settings.areaBonus, ex.berryMultiplier) * activity.berryEnergyMultiplier
  return {
    helps,
    berries,
    berryEnergy: Math.floor(berries * unit),
    ingredients: split.ingredients,
    skillProcs: split.skillProcs,
    skillEnergy: Math.floor(split.skillProcs * chargeStrength(poke.mainSkill, skillLv) * (1 + settings.areaBonus) * activity.skillStrengthMultiplier),
    sneaky,
    curve: [],
  }
}
