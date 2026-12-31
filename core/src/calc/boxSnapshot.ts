import compatibility from '../data/compatibility-maps.resource'
import type { BoxPokemon, IngredientSlots, OcrMissingField } from '../types'
import { NATURES, pokeById } from './data'
import { INGREDIENT_GATES } from './ingredients'
import { newUid } from './uid'

interface Selection { unlockLevel: number, ingredientId: number | null, unresolved?: boolean, deferredIndex?: number }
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
  // A less complete snapshot cannot re-derive the stable IDs from slot positions.
  const retained = !lines?.length ? item.ingredientSelections : undefined
  const ingredientSelections = retained ?? INGREDIENT_GATES.map((unlockLevel, i) => {
    const slot = item.ingredientSlots[i]
    const ingredientId = slot == null ? null : lines?.[slot]?.id ?? null
    const pending = item.ocrMissing?.includes(('ingredient' + i) as OcrMissingField)
    if (!lines?.length && slot != null) return { unlockLevel, ingredientId: null, deferredIndex: slot, unresolved: true }
    return { unlockLevel, ingredientId, ...(pending || slot !== null && ingredientId == null ? { unresolved: true } : {}) }
  })
  const natureId = NATURES.find(row => row.name === item.nature)?.id ?? natureIds.get(item.nature)
  return { ...item, natureId, ingredientSelections }
}

// Older clients kept the original V2 selection inside the conflict record
// when a fallback catalog had no ingredient table for this species.
function previousSelection(value: unknown, gate: number) {
  const record = value as { previous?: number, choices?: Selection[] } | undefined
  const choices = record?.choices
  if (!Array.isArray(choices) || choices.length !== 1) return
  const saved = choices[0]
  if (saved?.unlockLevel === gate && saved.ingredientId != null && Number.isSafeInteger(saved.ingredientId)) {
    return { saved, slot: record?.previous }
  }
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
  const deferred: Selection[] = []
  const slots = INGREDIENT_GATES.map((gate, i) => {
    const field = ('ingredient' + i) as OcrMissingField
    let previous: number | null | undefined = row.ingredientSlots?.[i]
    let choices = ingredientSelections?.filter(s => s.unlockLevel === gate)
    let selected = choices?.length === 1 ? choices[0] : undefined
    if (version === 2 && selected?.unresolved && selected.ingredientId === null && previous == null) {
      const prior = previousSelection(unresolved[gate], gate)
      if (prior) {
        selected = prior.saved
        choices = [selected]
        previous = prior.slot
        if (!selected.unresolved) missing.delete(field)
        delete unresolved[gate]
      }
    }
    const id = version === 2 ? selected?.ingredientId : previous === null ? null : previous == null ? undefined : old?.[previous]
    if (!lines?.length) {
      if (version === 2 && choices?.length) deferred.push(...choices)
      else if (id !== undefined) deferred.push({ unlockLevel: gate, ingredientId: id })
      else deferred.push({ unlockLevel: gate, ingredientId: null, unresolved: true })
      return previous != null && Number.isSafeInteger(previous) && previous >= 0 ? previous : null
    }
    // Only explicit positional imports (sdrice, A/B/C) can defer an index.
    if (version === 2 && id === null && selected?.deferredIndex != null &&
        Number.isSafeInteger(selected.deferredIndex) && lines[selected.deferredIndex]) return selected.deferredIndex
    if (id === null && !selected?.unresolved) return null
    const indices = lines.flatMap((line, j) => line.id === id ? [j] : [])
    if (selected?.unresolved) missing.add(field)
    if (indices.length === 1) return indices[0]!
    missing.add(field)
    unresolved[gate] ??= { previous, choices }
    return null
  }) as IngredientSlots
  if (deferred.length) row.ingredientSelections = deferred
  if (Object.keys(unresolved).length) row.unresolvedSlots = unresolved
  else delete row.unresolvedSlots
  if (natureId != null) {
    const name = Number.isSafeInteger(natureId) ? natureById.get(natureId) ?? names[natureId] : undefined
    if (!name || (row.nature && name !== row.nature && natureIds.has(row.nature))) {
      row.unresolvedNature = { natureId, name: row.nature }
      missing.add('nature')
    } else row.nature = name
  }
  if (missing.size) row.ocrMissing = [...missing]
  else delete row.ocrMissing
  return { ...row, ingredientSlots: slots }
}

export function restoreBox(file: BoxFile) {
  if (![1,2].includes(file.schemaVersion) || !Array.isArray(file.pokemon)) throw new Error('Invalid box schema')
  const seen = new Set<string>()
  return file.pokemon.map(row => {
    // Keep the V1 source untouched for the verified migration backup.
    const uid = file.schemaVersion === 1 && (row.uid == null || row.uid === '') ? newUid() : row.uid
    if (!uid || seen.has(uid) || !Number.isInteger(row.pokeId)) throw new Error('Invalid box identity')
    seen.add(uid)
    return restorePokemon(uid === row.uid ? row : { ...row, uid }, file.schemaVersion)
  })
}

