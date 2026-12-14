import type { BoxPokemon, Settings } from '../types'
import {
  ACTIVITY_FIELDS, activeActivities, activityBerrySettings, activityValues, offsetActivityDate,
  type ActivityContext, type NumericActivityField,
} from './activities'
import { ingredientLabel } from './catalogIds'
import { pokeById } from './data'
import { exEffects } from './exEffects'
import { skillByPokedexName } from './mainSkills'
import { effectiveSkillLevel } from './member'
import { resolveMemberSkill } from './mew'
import { productionBoundaries } from './produce'
import { clockOf, parseHm } from './timeline'
import { trainingWindow } from './trainingInventory'

const labels = {
  helpIntervalMultiplier: '帮忙间隔', berryCountBonus: '树果', berryEnergyMultiplier: '树果能量',
  ingredientCountBonus: '食材', skillRateMultiplier: '主技能发动率', skillLevelBonus: '主技能等级',
  skillStrengthMultiplier: '主技能直接能量', skillIngredientMultiplier: '技能食材',
  skillBerryMultiplier: '技能获得的树果', skillDreamShardsMultiplier: '技能获得的梦之碎片',
  carryCapacityBonus: '持有上限', carryCapacityMultiplier: '持有上限',
  potCapacityBonus: '锅容量', potSizeMultiplier: '锅容量', cookingEnergyMultiplier: '料理能量',
  cookingCritBonus: '料理大成功率', cookingCritMultiplier: '料理大成功能量',
} satisfies Partial<Record<NumericActivityField, string>>
type Bonus = { key: string; label: string; value: string; item?: string }
type Group = {
  events: { id: string; name: string }[]
  custom: boolean
  bonuses: Bonus[]
  levels?: { before: number; after: number }
}

/** 只列参与该个体产能计算的效果，数值沿用活动引擎叠加、覆盖后的结果。 */
export function trainingActivityGroups(settings: Settings, context: ActivityContext, before: BoxPokemon, after: BoxPokemon) {
  const species = pokeById(before.pokeId)
  if (!species || (!context.catalog.activities.length && !context.overrides)) return []
  const poke = { ...species, mainSkill: resolveMemberSkill(species, before).name }
  const skill = skillByPokedexName(poke.mainSkill, poke.id)
  const full = before.tune?.carryMode === 'full'
  const unlimited = before.tune?.carryMode === 'unlimited'
  const cooking = !full && !skill?.model.comparisonFastPath && settings.meals
  const start = full ? 0 : trainingWindow(parseHm(settings.sleepStart), parseHm(settings.sleepEnd)).firstMinute
  const times = productionBoundaries(settings.period, start)
  const stamp = (minute: number) => offsetActivityDate(context.startDate, Math.floor(minute / 1440)).slice(5) + ' ' + clockOf(minute)
  const groups: (Group & { start: number; end: number; signature: string })[] = []
  for (const [index, minute] of times.slice(0, -1).entries()) {
    const values = activityValues(context, settings.island, poke, minute)
    const applied = activityBerrySettings(settings, context, minute)
    const bonuses: Bonus[] = []
    for (const key of Object.keys(labels) as (keyof typeof labels)[]) {
      if (full && key !== 'helpIntervalMultiplier' && !key.startsWith('berry')) continue
      if (unlimited && key.startsWith('carry')) continue
      const meal = key.startsWith('pot') || key.startsWith('cooking')
      if (meal && !cooking) continue
      const value = meal ? activityValues(context, settings.island, undefined, minute)[key] : values[key]
      const multiply = ACTIVITY_FIELDS[key].kind === 'multiply'
      if (value === (multiply ? 1 : 0)) continue
      const amount = key === 'cookingCritBonus' ? Number((value * 100).toFixed(4)) + '%' : String(Number(value.toFixed(6)))
      bonuses.push({ key, label: labels[key], value: (multiply ? '×' : value > 0 ? '+' : '') + amount })
    }
    if (!full) {
      for (const [id, count] of Object.entries(values.fixedIngredientDrops)) {
        if (count) bonuses.push({ key: 'fixedIngredientDrops', label: '固定追加食材', item: ingredientLabel(id), value: '+' + count })
      }
    }
    if (applied.berries.join() !== settings.berries.join()) {
      bonuses.push({ key: 'favoredBerries', label: '喜好树果', item: applied.berries[0], value: '' })
    }
    if (!bonuses.length) continue

    const custom = bonuses.some(row => Object.hasOwn(context.overrides ?? {}, row.key))
    const events = activeActivities(context, minute).filter(event => {
      const single = { ...context, overrides: undefined, catalog: { ...context.catalog, activities: [event] } }
      return bonuses.some(({ key }) => {
        if (Object.hasOwn(context.overrides ?? {}, key)) return false
        if (key === 'favoredBerries') return activityBerrySettings(settings, single, minute).berries.join() === applied.berries.join()
        const target = key.startsWith('pot') || key.startsWith('cooking') ? undefined : poke
        const row = activityValues(single, settings.island, target, minute)
        if (key === 'fixedIngredientDrops') return Object.keys(row.fixedIngredientDrops).length > 0
        const field = key as NumericActivityField
        return row[field] !== (ACTIVITY_FIELDS[field].kind === 'multiply' ? 1 : 0)
      })
    }).map(({ id, name }) => ({ id, name }))
    const bonus = exEffects(applied, poke.berry, poke.specialty).skillLevels + values.skillLevelBonus
    const level = (row: BoxPokemon) => Math.min(skill!.maxLevel,
      effectiveSkillLevel(row.level, row.skillLevel, row.subskills, poke.mainSkill) + bonus)
    const levels = skill && values.skillLevelBonus && !full ? { before: level(before), after: level(after) } : undefined
    const group = { events, custom, bonuses, levels }
    const signature = JSON.stringify(group)
    const previous = groups.at(-1)
    const end = times[index + 1]!
    if (previous?.signature === signature && previous.end === minute) previous.end = end
    else groups.push({ ...group, signature, start: minute, end })
  }
  return groups.map(({ start, end, events, custom, bonuses, levels }) => ({
    events, custom, bonuses, levels,
    range: start === times[0] && end === times.at(-1) ? '' : stamp(start) + ' – ' + stamp(end),
  }))
}
