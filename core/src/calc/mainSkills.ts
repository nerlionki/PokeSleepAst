import skillRouting from '../data/compatibility-maps.resource'
import extracted0 from '../data/skill-tables.resource'
import { cloneData } from './dataClone'
import { foldText } from './text'
import { ANNOUNCED } from './announcedContent'
import type { PokemonCatalogRow } from './data'
import type { MainSkillModel } from './skillModelTypes'
const mainSkills_config_extracted0 = extracted0.modules.mainSkills


export interface SkillTable {
  title?: string
  columns: string[]
  levels: string[][]
}

export interface MainSkill {
  id: number
  group: string
  name: string
  aliases: string[]
  maxLevel: number
  summary: string
  detail: string
  columns: string[]
  levels: string[][]
  extra?: SkillTable[]
  model: MainSkillModel
  imageFile: string
  imageAvailable: boolean
}
export type MainSkillCatalogEntry = Omit<MainSkill, 'model' | 'maxLevel' | 'detail'> & {
  model: MainSkillModel | null
  maxLevel: number | null
  detail?: string
}

export const SKILL_GROUPS = (cloneData(mainSkills_config_extracted0.SKILL_GROUPS) as unknown as readonly ["能量","梦之碎片","活力","额外帮忙","额外掉落","额外技能","料理","特殊"])

// Table provenance retained: RAE mainSkillEffectMap[41], verified 2026-10-26; see rae-misdreavus-source.json.
export const MAIN_SKILL_CATALOG = cloneData(mainSkills_config_extracted0.MAIN_SKILLS) as unknown as MainSkillCatalogEntry[]
// Already published bundles used Pokémon announcement records for skill previews.
for (const pokemon of ANNOUNCED.pokemon) {
  const name = pokemon.mainSkill
  if (!name || MAIN_SKILL_CATALOG.some(skill => [skill.name, ...skill.aliases].includes(name))) continue
  const levels = pokemon.mainSkillHelpCounts?.map(count => [String(count)]) ?? []
  MAIN_SKILL_CATALOG.push({
    id: -MAIN_SKILL_CATALOG.length - 1, group: '额外帮忙', name, aliases: [name],
    maxLevel: levels.length || null, columns: ['帮忙次数'], levels,
    summary: pokemon.mainSkillDescription ?? '', imageFile: '', imageAvailable: false, model: null,
  })
}
export const MAIN_SKILLS = MAIN_SKILL_CATALOG.filter((skill): skill is MainSkill => skill.model != null)

export const skillsById = new Map(MAIN_SKILLS.map(skill => [skill.id, skill]))
export const skillFamilies = skillRouting.modules.mainSkills.families as Record<string, number[]> | undefined
const exactSkills = new Map<string, MainSkill>()
const foldedSkills = new Map<string, MainSkill>()
const foldedNames = new Map<string, string>()
for (const skill of MAIN_SKILLS) {
  for (const name of [skill.name, ...skill.aliases]) {
    if (!exactSkills.has(name)) exactSkills.set(name, skill)
    const folded = foldText(name)
    foldedNames.set(name, folded)
    if (!foldedSkills.has(folded)) foldedSkills.set(folded, skill)
  }
}
const SELECT_ALIAS = foldText(skillRouting.modules.mainSkills.selectAlias)
const PLUS_ALIAS = foldText(skillRouting.modules.mainSkills.plusAlias)

export function skillByPokedexName(name: string, pokeId?: number): MainSkill | undefined {
  // 模拟每次发动会多次查询，固定名称与别名只折叠一次。
  if (pokeId == null && exactSkills.has(name)) return exactSkills.get(name)
  const folded = foldedNames.get(name) ?? foldText(name)
  // 同名技能依物种分流；使用唯一规范名的复制/挥指保持选中的变体。
  if (folded === SELECT_ALIAS) {
    const id = (skillRouting.modules.mainSkills.selectByPokemon as Record<string, number>)[String(pokeId)] ?? skillRouting.modules.mainSkills.selectDefault
    return skillsById.get(id)
  }
  if (folded === PLUS_ALIAS && pokeId === skillRouting.modules.mainSkills.plusPokemon) return MAIN_SKILLS.find(skill => skill.id === skillRouting.modules.mainSkills.plusSkill)
  return exactSkills.get(name) ?? foldedSkills.get(folded)
}

export function actorSkill(name: string, pokeId: number, skillId?: number) {
  const skill = skillId == null ? undefined : skillsById.get(skillId)
  // Callers can intentionally substitute a different skill (copy or preview).
  if (skill && (name === skill.name || skill.aliases.includes(name))) return skill
  return skillByPokedexName(name, pokeId)
}

export function catalogSkillForPokemon(pokemon: PokemonCatalogRow) {
  if (pokemon.mainSkillId != null) return MAIN_SKILL_CATALOG.find(skill => skill.id === pokemon.mainSkillId)
  const name = pokemon.mainSkill
  if (!name) return undefined
  return skillByPokedexName(name, pokemon.id) ?? MAIN_SKILL_CATALOG.find(skill => [skill.name, ...skill.aliases].includes(name))
}

export function skillMaxFor(name: string): number {
  return skillByPokedexName(name)?.maxLevel ?? skillRouting.modules.mainSkills.unknownSkillMaxLevel
}

export function clampSkillLevel(name: string, level: number): number {
  return Math.min(skillMaxFor(name), Math.max(1, Math.floor(level) || 1))
}

/** 当前技能对应等级的指定数值列；缺少该效果时为 0。 */
export function mainSkillValue(name: string, level: number, column: string): number {
  const skill = skillByPokedexName(name)
  if (!skill) return 0
  const index = skill.columns.indexOf(column)
  if (index < 0) return 0
  return Number(skill.levels[clampSkillLevel(name, level) - 1]?.[index]) || 0
}
