import compatibility from '../data/compatibility-maps.resource'
import type { BoxPokemon, IngredientSlots, OcrMissingField } from '../types'
import { NATURES, pokeById } from './data'
import { INGREDIENT_GATES } from './ingredients'

interface Selection { unlockLevel: number, ingredientId: number | null, unresolved?: boolean }
type Member = Pick<BoxPokemon, 'pokeId' | 'nature' | 'ingredientSlots' | 'ocrMissing'> & {
  ingredientSelections?: Selection[]
  natureId?: number
  unresolvedSlots?: Record<string, unknown>
  unresolvedNature?: unknown
}
export type SavedPokemon = BoxPokemon & Member
export interface BoxFile { schemaVersion: 1 | 2, pokemon: SavedPokemon[] }
const names = compatibility.modules.boxio.NATURE_ID as Record<number,string>
const original = compatibility.modules.boxio.legacyIngredientIds as Record<number,number[]> | undefined
const natureById = new Map(NATURES.map(row => [row.id, row.name]))
const natureIds = new Map(Object.entries(names).map(([id,name]) => [name, Number(id)]))

export function saveBox(pokemon: BoxPokemon[]) {
  return { schemaVersion: 2 as const, pokemon: pokemon.map(saveMember) }
}

export function saveMember<T extends Member>(item: T) {
  const lines = pokeById(item.pokeId)?.ingredients
  const ingredientSelections = INGREDIENT_GATES.map((unlockLevel, i) => {
    const slot = item.ingredientSlots[i]
    const ingredientId = slot == null ? null : lines?.[slot]?.id ?? null
    const pending = item.ocrMissing?.includes(('ingredient' + i) as OcrMissingField)
    return { unlockLevel, ingredientId, ...(pending || slot !== null && ingredientId == null ? { unresolved: true } : {}) }
  })
  const natureId = NATURES.find(row => row.name === item.nature)?.id ?? natureIds.get(item.nature)
  return { ...item, natureId, ingredientSelections }
}

// Slot zero is a real choice. Never resolve an unknown ID using the current row position.
export function restorePokemon<T extends Member>(item: T, version: 1 | 2, lines = pokeById(item.pokeId)?.ingredients) {
  const { ingredientSelections, natureId } = item
  const row = { ...item }
  delete row.ingredientSelections
  delete row.natureId
  const missing = new Set(row.ocrMissing)
  const unresolved = { ...row.unresolvedSlots }
  const old = original?.[item.pokeId]
  const slots = INGREDIENT_GATES.map((gate, i) => {
    const field = ('ingredient' + i) as OcrMissingField
    const previous = row.ingredientSlots?.[i]
    const choices = ingredientSelections?.filter(s => s.unlockLevel === gate)
    const selected = choices?.length === 1 ? choices[0] : undefined
    const id = version === 2 ? selected?.ingredientId : previous === null ? null : previous == null ? undefined : old?.[previous]
    if (id === null && !selected?.unresolved) return null
    const indices = lines?.flatMap((line, j) => line.id === id ? [j] : []) ?? []
    if (selected?.unresolved) missing.add(field)
    if (indices.length === 1) return indices[0]!
    missing.add(field)
    unresolved[gate] ??= { previous, choices }
    return null
  }) as IngredientSlots
  if (Object.keys(unresolved).length) row.unresolvedSlots = unresolved
  if (natureId != null) {
    const name = Number.isSafeInteger(natureId) ? natureById.get(natureId) ?? names[natureId] : undefined
    if (!name || (row.nature && name !== row.nature && natureIds.has(row.nature))) {
      row.unresolvedNature = { natureId, name: row.nature }
      missing.add('nature')
    } else row.nature = name
  }
  if (missing.size) row.ocrMissing = [...missing]
  return { ...row, ingredientSlots: slots }
}

export function restoreBox(file: BoxFile) {
  if (![1,2].includes(file.schemaVersion) || !Array.isArray(file.pokemon)) throw new Error('Invalid box schema')
  const seen = new Set<string>()
  return file.pokemon.map(row => {
    if (!row.uid || seen.has(row.uid) || !Number.isInteger(row.pokeId)) throw new Error('Invalid box identity')
    seen.add(row.uid)
    return restorePokemon(row, file.schemaVersion)
  })
}

