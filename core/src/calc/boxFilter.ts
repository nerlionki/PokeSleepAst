import runtimeParameters from '../data/runtime-parameters.resource'
import extracted0 from '../data/client-defaults.resource'
import { cloneData } from './dataClone'
import { BERRIES, berryByType, INGREDIENTS, pokeCatalogById, SUBSKILLS } from './data'
import { catalogSkillForPokemon, MAIN_SKILLS, skillByPokedexName } from './mainSkills'
import { SUBSKILL_GATES } from './member'
import { selectionList } from './multiChoice'
import { sleepTypeId, type PokemonSleepType, type PokemonSpecialty } from './pokemonCategories'
import { specialtyHit } from './specialty'
import { pokeHit } from './pokeSearch'
import { ingredientKey } from './catalogIds'
import type { SavedPokemon } from './boxSnapshot'
import { INGREDIENT_GATES } from './ingredients'
import type { BoxPokemon } from '../types'
const boxFilter_config_extracted0 = extracted0.modules.boxFilter
const boxFilter_slotOpen_runtimeParameters = runtimeParameters.modules.boxFilter.slotOpen.values


export type LockMode = 'unlocked' | 'locked'
export type Combine = 'and' | 'or'

export interface BoxQuery {
  text: string
  berryType: string | string[]
  specialty: string | (string | PokemonSpecialty)[]
  mainSkill: string | string[]
  sleepTypes?: (string | PokemonSleepType)[]
  ingredients: string[]
  ingredientLock: LockMode
  subskills: string[]
  subskillLock: LockMode
  subskillCombine: Combine
}

export const EMPTY_BOX_QUERY: BoxQuery = (cloneData(boxFilter_config_extracted0.EMPTY_BOX_QUERY) as unknown as BoxQuery)

export function speciesName(pokeId: number): string {
  return pokeCatalogById(pokeId)?.name ?? `#${pokeId}`
}

export function boxLabel(pokemon: { pokeId: number, name?: string }): string {
  const custom = pokemon.name?.trim()
  return custom || speciesName(pokemon.pokeId)
}

function slotOpen(level: number, slot: number): boolean {
  if (slot <= 0) return true
  if (slot === 1) return level >= (boxFilter_slotOpen_runtimeParameters.p001 as 30)
  return level >= (boxFilter_slotOpen_runtimeParameters.p002 as 60)
}

interface Tagged {
  id: string
  open: boolean
}

export function savedIngredientId(pokemon: Pick<SavedPokemon, 'ingredientSelections'>, level: number) {
  const saved = pokemon.ingredientSelections?.filter(item => item.unlockLevel === level)
  return saved?.length === 1 ? saved[0]?.ingredientId : undefined
}

function ingredientTags(pokemon: SavedPokemon): Tagged[] {
  const lines = pokeCatalogById(pokemon.pokeId)?.ingredients
  return INGREDIENT_GATES.flatMap((level, slot) => {
    const index = pokemon.ingredientSlots[slot]
    const id = savedIngredientId(pokemon, level) ?? (index == null ? undefined : lines?.[index]?.id)
    return id == null ? [] : [{ id: String(id), open: slotOpen(pokemon.level, slot) }]
  })
}

function subskillTags(pokemon: BoxPokemon): Tagged[] {
  return pokemon.subskills.flatMap((id, index) => {
    if (!id) return []
    return [{ id, open: pokemon.level >= (SUBSKILL_GATES[index] ?? 1) }]
  })
}

function presence(have: Tagged[], id: string): 'missing' | 'open' | 'locked' {
  const rows = have.filter((item) => item.id === id)
  if (!rows.length) return 'missing'
  return rows.some((item) => item.open) ? 'open' : 'locked'
}

export function matchTagged(have: Tagged[], selected: readonly string[], mode: LockMode, how: Combine): boolean {
  if (!selected.length) return true
  const states = selected.map((id) => presence(have, id))
  if (how === 'or') return mode === 'unlocked' ? states.includes('open') : states.includes('locked')
  if (states.some((state) => state === 'missing')) return false
  if (mode === 'unlocked') return states.every((state) => state === 'open')
  return states.includes('locked')
}

function selectedSpecialties(value: BoxQuery['specialty']) {
  return typeof value === 'string' ? selectionList(value) : value.filter(option => option !== '' && option !== '全部')
}

export function boxMatches(pokemon: BoxPokemon, query: BoxQuery): boolean {
  const poke = pokeCatalogById(pokemon.pokeId)
  if (!pokeHit(poke ?? { id: pokemon.pokeId, name: '' }, query.text, boxLabel(pokemon))) return false
  const berries = selectionList(query.berryType)
  const berryIds = berries.map(value => berryByType(value)?.id ?? Number(value))
  if (berryIds.length && (poke?.berryId == null || !berryIds.includes(poke.berryId))) return false
  const specialties = selectedSpecialties(query.specialty)
  if (specialties.length && !specialties.some(value => specialtyHit(poke?.specialty, value))) return false
  if (query.sleepTypes?.length && !query.sleepTypes.some(value => {
    const id = sleepTypeId(value)
    return id !== undefined && id === sleepTypeId(poke?.sleepType)
  })) return false
  // Existing callers can pass the old skill labels; resolve them before matching IDs.
  const skillIds = selectionList(query.mainSkill).map(value => skillByPokedexName(value)?.id ?? Number(value))
  if (skillIds.length) {
    const skill = poke && catalogSkillForPokemon(poke)
    if (!skill || !skillIds.includes(skill.id)) return false
  }
  if (query.ingredients.length && !matchTagged(ingredientTags(pokemon), query.ingredients.map(value => ingredientKey(value) ?? value), query.ingredientLock, 'or')) return false
  if (!matchTagged(subskillTags(pokemon), query.subskills, query.subskillLock, query.subskillCombine)) return false
  return true
}

export interface FilterCatalog {
  berries: { id: number, name: string, type: string }[]
  skills: { id: number, name: string }[]
  ingredients: { id: number, name: string }[]
  subskills: { id: string, name: string }[]
}

export const FILTER_CATALOG: FilterCatalog = {
  berries: BERRIES.map(({ id, name, type }) => ({ id, name, type })),
  skills: MAIN_SKILLS.map(({ id, name }) => ({ id, name })),
  ingredients: INGREDIENTS.map((item) => ({ id: item.id, name: item.name })),
  subskills: SUBSKILLS.map((item) => ({ id: item.id, name: item.name })),
}

export function filterCount(query: BoxQuery): number {
  return [query.text.trim(), selectionList(query.berryType).length, selectedSpecialties(query.specialty).length, selectionList(query.mainSkill).length, query.sleepTypes?.length, query.ingredients.length, query.subskills.length].filter(Boolean).length
}
