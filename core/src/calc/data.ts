import berries from '../data/berries.resource'
import clientDefaults from '../data/client-defaults.resource'
import compatibility from '../data/compatibility-maps.resource'
import candyDrops from '../data/candy-drops.resource'
import encounterBands from '../data/encounter-bands.resource'
import ingredients from '../data/ingredients.resource'
import islands from '../data/islands.resource'
import mealRecovery from '../data/meal-recovery.resource'
import natures from '../data/natures.resource'
import pokedex from '../data/pokedex.resource'
import potTiers from '../data/pot-tiers.resource'
import ranks from '../data/ranks.resource'
import recipes from '../data/recipes.resource'
import sleepStyles from '../data/sleep-styles.resource'
import { bindRaeSleepStyle } from './sleepStyleIdentity'
import subskills from '../data/subskills.resource'
import subskillDraw from '../data/subskill-draw.resource'
import xp from '../data/xp.resource'
import type { IslandId } from '../types'
import { resolveRecipeReferences } from '../resources/catalogReferences'
import { foldText } from './text'
import { ANNOUNCED, type AnnouncedPokemon } from './announcedContent'
import { MAIN_SKILL_CATALOG } from './mainSkills'

export const BERRIES = berries
const berryIds = new Map(BERRIES.map(row => [row.name, row.id]))
const berryIdsByType = new Map(BERRIES.map(row => [row.type, row.id]))
const berriesById = new Map(BERRIES.map(row => [row.id, row]))
export const INGREDIENTS = ingredients
export const RECIPES = resolveRecipeReferences(recipes, ingredients, compatibility.modules.raeImage.MEAL_ID)
export interface PokeRow {
  id: number
  name: string
  specialty: string
  sleepType: string
  berry: string
  berryId?: number
  berryType: string
  interval: number
  carry: number
  ingredientRate: number
  skillRate: number
  mainSkill: string
  mainSkillId?: number
  specialtyId?: number
  sleepTypeId?: number
  friendship: number
  medalGroup: number | null
  ingredients: { id: number, name: string, amounts: number[] }[]
  formKey: string
}

export type PokemonCatalogRow = Partial<PokeRow> & Omit<Partial<AnnouncedPokemon>, keyof PokeRow> & {
  id: number
  name: string
  status?: 'partial'
  mainSkillId?: number
}

const catalogRows = new Map((pokedex as PokemonCatalogRow[]).map(row => [row.id, row]))
// Read older published snapshots through the same catalog as current resources.
for (const legacy of ANNOUNCED.pokemon) {
  const id = legacy.runtimeId ?? legacy.imageId
  if (id == null) continue
  const row = catalogRows.get(id)
  if (row && legacy.runtimeId == null && row.name !== legacy.name) continue
  const normalized = {
    ...legacy, id, berryType: legacy.type, berry: legacy.berry ?? undefined, carry: legacy.carry ?? undefined,
    friendship: legacy.friendship ?? undefined, mainSkill: legacy.mainSkill ?? undefined,
  }
  catalogRows.set(id, row ? { ...normalized, ...row, status: row.status } : { ...normalized, status: 'partial' })
}

export const POKEDEX_CATALOG = Array.from(catalogRows.values(), row => {
  // Older snapshots name the berry, while announced Pokémon may list only their type.
  const berryId = row.berryId ?? (row.berry
    ? berryIds.get(row.berry)
    : berryIdsByType.get(row.berryType ?? ''))
  const berry = berryId == null ? undefined : berriesById.get(berryId)
  const mainSkill = row.mainSkillId == null ? row.mainSkill : MAIN_SKILL_CATALOG.find(skill => skill.id === row.mainSkillId)?.name
  return { ...row, berryId, berry: berry?.name ?? row.berry, berryType: berry?.type ?? row.berryType, mainSkill }
})
export const POKEDEX = POKEDEX_CATALOG.filter(row => row.status !== 'partial') as PokeRow[]
export const ISLANDS = islands
export const ENCOUNTER_BANDS = encounterBands
export const XP_TABLE = xp
export const CANDY_DROPS = candyDrops
export const MEAL_RECOVERY = mealRecovery
export const POT_TIERS = potTiers
export const RANKS = ranks
export interface SleepStyleRow {
  /** Canonical RAE ID for a row bound by the runtime. */
  id: number
  /** Canonical RAE sleep-style ID shared across islands. */
  raeStyleId?: number
  pokeId: number
  name: string
  island: string
  sleepType: string
  stars: number
  styleName: string
  dpr: number
  /** RAE SPO ID: distinct from the internal sleep-style ID and DPR value. */
  spoId?: number
  dprSource?: string
  dprSettled?: boolean
  /** User-approved EX2 fallback or an explicitly unverified legacy estimate. */
  dprEstimated?: boolean
  /** 同一星级有多条睡姿时的睡姿 id。百变怪四星、五星特殊睡姿用它拆开。 */
  styleId?: number
  /** 五星活动限定睡姿。每张地图都展示，不进入平时抽选。 */
  limited?: boolean
  /** Event-specific rank, verified against the event sleep-style override source. */
  unlockRank?: number
}

export const SLEEP_STYLES = (sleepStyles as SleepStyleRow[]).map(bindRaeSleepStyle).filter(row => row != null)
export const NATURES = natures
export const NEUTRAL_NATURE = clientDefaults.modules.natureLabels.neutralNature
export const SUBSKILLS = subskills
/** 抽选设定：概率为研究推定；先选颜色，再在同色未选技能中等概率选取。
 * 完整候选池时每种金/蓝/白分别为 2%/5.5%/13.25%，后续槽位不能直接沿用。
 * 来源与适用范围见 ../data/subskill-draw.md；此处仅导出设定，不新增随机生成流程。
 */
export const SUBSKILL_DRAW = subskillDraw

export function pokeById(id: number) {
  return POKEDEX.find((p) => p.id === id)
}

export function pokeCatalogById(id: number) {
  return POKEDEX_CATALOG.find(pokemon => pokemon.id === id)
}

export function islandById(id: IslandId) {
  return ISLANDS.find((i) => i.id === id)
}

export function berryByName(name: string) {
  const direct = BERRIES.find((b) => b.name === name || name.startsWith(b.name))
  if (direct) return direct
  const folded = foldText(name)
  return BERRIES.find((b) => folded.startsWith(foldText(b.name)))
}

export function berryByType(type: string) {
  return BERRIES.find(berry => berry.type === type)
}

export function natureByName(name: string) {
  return NATURES.find((n) => n.name === name) ?? NATURES.find(n => n.name === NEUTRAL_NATURE)!
}

export function ingredientById(id: number) {
  return INGREDIENTS.find((i) => i.id === id)
}

export function ingredientByName(name: string) {
  return INGREDIENTS.find((i) => i.name === name)
}
