import type { ResourceSnapshot } from '../resources/runtime'
import { restorePokemon, saveBox, type SavedPokemon } from './boxSnapshot'
import { sha256, utf8 } from '../resources/sha256'
import { INGREDIENT_GATES } from './ingredients'
import ruleCatalogs from '../data/rule-catalogs.resource'
import extracted0 from '../data/compatibility-maps.resource'
import { cloneData } from './dataClone'
import { normalizeMewSkill } from './mew'
import type { BoxPokemon } from '../types'
import { effectiveNature } from './natureLabels'
import { NEUTRAL_NATURE, INGREDIENTS, NATURES, POKEDEX_CATALOG, SUBSKILLS, pokeById } from './data'
import { englishName, normalizeEnglishForm } from './pokeSearch'
import { foldText } from './text'
import { boxPendingFields, normalizeOcrMissing } from './ocrCompletion'
import { parseIqdoohEntry } from './iqdoohBox'
import { defaultSkillLevel, defaultTune, parseImportedSkillLevel } from './member'
import { evolutionDepth } from './evolutionTree'
import { isAllRounderId } from './specialty'
const boxio_config_extracted0 = extracted0.modules.boxio
const boxio_config_ruleCatalogs = ruleCatalogs.modules.boxio



export type BoxSource = 'native' | 'sdrice' | 'iqdooh' | 'rae' | 'mixed'
interface BoxImportOptions { iqdoohMaxSkillLevel?: boolean; catalog?: ReturnType<typeof identityCatalog> }

const NATURE_EN: Record<string, string> = (cloneData(boxio_config_extracted0.NATURE_EN) as unknown as Record<string, string>)

const NATURE_ID: Record<number, string> = (cloneData(boxio_config_extracted0.NATURE_ID) as unknown as Record<number, string>)

const SUB_ALIAS: Record<string, string> = (cloneData(boxio_config_extracted0.SUB_ALIAS) as unknown as Record<string, string>)

const ING_ALIAS: Record<string, number> = (cloneData(boxio_config_extracted0.ING_ALIAS) as unknown as Record<string, number>)

const EN_NAME: Record<number, string> = (cloneData(boxio_config_extracted0.EN_NAME) as unknown as Record<number, string>)

function keyOf(s: unknown): string {
  return foldText(String(s ?? ''))
}

function natureOf(raw: unknown): string {
  if (raw == null || raw === '') return NEUTRAL_NATURE
  if (typeof raw === 'number' && NATURE_ID[raw]) return NATURE_ID[raw]
  const k = keyOf(raw)
  if (NATURE_EN[k]) return NATURE_EN[k]
  const hit = NATURES.find((n) => keyOf(n.name) === k)
  if (hit) return hit.name
  if (k.includes('hup')) return NATURE_EN.adamant ?? NEUTRAL_NATURE
  if (k.includes('hdown')) return NATURE_EN.bold ?? NEUTRAL_NATURE
  return NEUTRAL_NATURE
}

function subOf(raw: unknown): string {
  if (raw == null || raw === '') return ''
  if (typeof raw === 'object') {
    const o = raw as Record<string, unknown>
    return subOf(o.id ?? o.name ?? o.subSkill ?? o.label)
  }
  const k = keyOf(raw)
  if (SUB_ALIAS[k]) return SUB_ALIAS[k]
  const byId = SUBSKILLS.find((s) => keyOf(s.id) === k || keyOf(s.name) === k)
  return byId?.id ?? ''
}

function subsOf(raw: unknown): string[] {
  if (!raw) return boxio_config_ruleCatalogs.subsOfList0.values
  if (Array.isArray(raw)) {
    const mapped = raw.map(subOf).filter(Boolean)
    return [mapped[0] ?? '', mapped[1] ?? '', mapped[2] ?? '', mapped[3] ?? '', mapped[4] ?? '']
  }
  if (typeof raw === 'object') {
    const o = raw as Record<string, unknown>
    const ordered = boxio_config_ruleCatalogs.subsOfList1.values
      .map((k) => o[k]).filter((v) => v != null)
    if (ordered.length) return subsOf(ordered)
    return subsOf(Object.values(o))
  }
  return subsOf(String(raw).split(/[|,，]/))
}

// Resolve only unique aliases. A regional form must never become the base species.
type Identity = { id: number; name: string; formKey?: string }
function identityCatalog(rows: readonly Identity[], aliases: Record<number, string>, nameOf: (row: Identity) => unknown,
  forms: Record<string, number>) {
  const ids = new Set(rows.map(row => row.id))
  const englishIds = new Map<string, number>()
  for (const row of rows) {
    for (const alias of [aliases[row.id], nameOf(row)]) {
      if (typeof alias !== 'string') continue
      const key = keyOf(normalizeEnglishForm(alias))
      if (key) englishIds.set(key, englishIds.has(key) && englishIds.get(key) !== row.id ? 0 : row.id)
    }
  }
  function englishId(raw: unknown) {
    return englishIds.get(keyOf(normalizeEnglishForm(String(raw ?? '')))) ?? 0
  }
  function pokeIdOf(raw: unknown) {
    if (raw == null) return 0
    if (typeof raw === 'number') return raw
    const text = String(raw)
    const n = Number(text.replace(/^[^\d-]+/, ''))
    if (ids.has(n)) return n
    const k = keyOf(text)
    if (!k) return 0
    return rows.find(p => keyOf(p.name) === k || keyOf(p.formKey) === k)?.id ?? englishId(raw)
  }
  return { ids, forms, englishId, pokeIdOf }
}
const localCatalog = identityCatalog(POKEDEX_CATALOG, EN_NAME, row => englishName(row.id), extracted0.modules.iqdoohBox.FORMS)

export function boxIdentityCatalog({ data }: ResourceSnapshot) {
  const maps = (data['compatibility-maps.json'] as typeof extracted0).modules
  const names = data['pokemon-en.json'] as Record<number, string>
  const meta = data['meta.json'] as { i18n?: { locales?: { en?: { messages?: Record<string, unknown> } } } }
  const labels = meta.i18n?.locales?.en?.messages
  return identityCatalog(data['pokedex.json'] as Identity[], maps.boxio.EN_NAME,
    row => names[row.id] || labels?.[row.name], maps.iqdoohBox.FORMS)
}

function ingIdOf(raw: unknown): number | null {
  if (raw == null) return null
  if (typeof raw === 'number') {
    if (INGREDIENTS.some((i) => i.id === raw)) return raw
    return raw
  }
  const k = keyOf(raw)
  if (ING_ALIAS[k]) return ING_ALIAS[k]
  const hit = INGREDIENTS.find((i) => keyOf(i.name) === k)
  return hit?.id ?? null
}

function externalSlots(pokeId: number, raw: unknown, positional: boolean) {
  const lines = pokeById(pokeId)?.ingredients ?? []
  const letters = typeof raw === 'string' && /^[ABC]{1,3}$/i.test(raw) ? raw.toUpperCase() : ''
  const list = Array.isArray(raw) ? raw : Object.values(asRecord(raw) ?? {})
  const unresolvedSlots: Record<string,unknown> = {}
  const selections: NonNullable<SavedPokemon['ingredientSelections']> = []
  const missing: string[] = []
  const ingredientSlots = INGREDIENT_GATES.map((gate,i) => {
    const value = letters ? letters[i] : list[i]
    const index = letters && value ? 'ABC'.indexOf(String(value)) : value
    if ((positional || letters) && typeof index === 'number' && Number.isSafeInteger(index) && index >= 0) {
      if (lines[index]) return index
      if (!lines.length) {
        selections.push({ unlockLevel: gate, ingredientId: null, deferredIndex: index, unresolved: true })
        return index
      }
    }
    if (!positional && !letters && value != null) {
      const id = ingIdOf(value)
      if (!lines.length && id != null && Number.isSafeInteger(id) && id > 0) {
        selections.push({ unlockLevel: gate, ingredientId: id })
        return null
      }
      const candidates = lines.flatMap((line,j) => line.id === id ? [j] : [])
      if (candidates.length === 1) return candidates[0]!
    }
    if (value == null && isAllRounderId(pokeId)) return null
    if (!lines.length) selections.push({ unlockLevel: gate, ingredientId: null, unresolved: true })
    unresolvedSlots[gate] = { previous: value ?? null }
    missing.push('ingredient' + i)
    return null
  }) as BoxPokemon['ingredientSlots']
  return { ingredientSlots, ...(selections.length ? { ingredientSelections: selections } : {}),
    ...(missing.length ? { ocrMissing: normalizeOcrMissing(missing), unresolvedSlots } : {}) }
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : null
}

export function extractList(raw: unknown): { list: unknown[], source: BoxSource } {
  if (Array.isArray(raw)) {
    if (raw.some(item => asRecord(item)?.dex != null)) return { list: raw, source: 'iqdooh' }
    if (raw.length && asRecord(raw[0])?.pokemonId != null) return { list: raw, source: 'sdrice' }
    if (raw.length && asRecord(raw[0])?.pokeId != null && asRecord(raw[0])?.uid) return { list: raw, source: 'native' }
    return { list: raw, source: 'mixed' }
  }
  const o = asRecord(raw)
  if (!o) return { list: [], source: 'mixed' }
  if (o.version === 4 && Array.isArray(o.pokebox)) return { list: o.pokebox, source: 'rae' }
  if (o.version === 1 && Array.isArray(o.entries)) return { list: o.entries, source: 'iqdooh' }
  if (Array.isArray(o.pokemon) && o.schemaVersion) return { list: o.pokemon, source: 'native' }
  if (Array.isArray(o.list) && o.list[0] && asRecord(o.list[0])?.pokemonId != null) return { list: o.list, source: 'sdrice' }
  if (Array.isArray(o.list)) return { list: o.list, source: 'mixed' }
  return { list: [], source: 'mixed' }
}

function nativeSlots(raw: unknown): BoxPokemon['ingredientSlots'] {
  if (!Array.isArray(raw)) return [0, 0, 0]
  const at = (index: number): number | null => {
    if (index >= raw.length) return 0
    if (raw[index] === null) return null
    const value = Number(raw[index])
    return Number.isInteger(value) && value >= 0 ? value : 0
  }
  return [at(0), at(1), at(2)]
}

function importedEvolutions(value: unknown, pokeId: number): number | undefined {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return
  const count = Number(value)
  if (Number.isSafeInteger(count) && count >= 0 && (!pokeById(pokeId) || count <= evolutionDepth(pokeId))) return count
}

function fromAny(item: unknown, source: BoxSource, options: BoxImportOptions, index: number): BoxPokemon | null {
  const o = asRecord(item)
  if (!o) return null
  if (source === 'iqdooh') {
    const row = parseIqdoohEntry(o, options.iqdoohMaxSkillLevel, options.catalog)
    if (row && !String(o.id ?? '')) row.uid = 'iqdooh-' + sha256(utf8(JSON.stringify([index,o]))).slice(0,24)
    return row
  }
  if (typeof o.pokeId === 'number' && o.uid) {
    const tune = asRecord(o.tune)
    const evolutions = importedEvolutions(tune?.evolutions, o.pokeId)
    return {
      ...o,
      uid: String(o.uid),
      pokeId: o.pokeId,
      level: Number(o.level) || 1,
      nature: natureOf(o.nature),
      ...(o.natureMinted === true ? { natureMinted: true } : {}),
      subskills: Array.isArray(o.subskills) ? o.subskills.map(String) : boxio_config_ruleCatalogs.fromAnyList0.values,
      ingredientSlots: nativeSlots(o.ingredientSlots),
      skillLevel: parseImportedSkillLevel(o.skillLevel) ?? defaultSkillLevel(o.pokeId, evolutions),
      ...(o.pokeId === 151 ? { mewSkill: normalizeMewSkill(o.mewSkill) } : {}),
      name: String(o.name ?? o.note ?? ''),
      napping: Boolean(o.napping),
      ...(normalizeOcrMissing(o.ocrMissing).length ? { ocrMissing: normalizeOcrMissing(o.ocrMissing) } : {}),
      ...(o.shiny ? { shiny: true } : {}),
      tune: o.tune && typeof o.tune === 'object' ? o.tune as BoxPokemon['tune'] : undefined,
    }
  }
  // Generic arrays/lists still accept the supported formats, but do not infer
  // a Pokemon from obsolete external-format aliases such as pokemon/pid/id.
  if (source !== 'rae' && o.pokemonId == null) return null
  const catalog = options.catalog ?? localCatalog
  const pokeId = source === 'rae' ? catalog.englishId(o.pokemon) : catalog.pokeIdOf(o.pokemonId)
  if (!pokeId || !catalog.ids.has(pokeId)) return null
  const evolutions = importedEvolutions(o.evotimes ?? o.evolutions, pokeId)
  const uid = String(o.uid ?? o.uuid ?? o.dataId ?? '') || 'imp-' + source + '-' + sha256(utf8(JSON.stringify([index,o]))).slice(0,24)
  return {
    uid,
    pokeId,
    level: Number(o.level ?? o.lv ?? 1) || 1,
    nature: natureOf(o.natureMinted === true ? o.originalNature ?? o.nature ?? o.character ?? o.natureId : o.nature ?? o.character ?? o.natureId),
    ...(o.natureMinted === true ? { natureMinted: true } : {}),
    subskills: subsOf(o.subskills ?? o.subSkill ?? o.subSkills ?? o.skill),
    ...externalSlots(pokeId, o.ingredientSlots ?? o.ingredients ?? o.useFoods ?? o.ingredient,
      o.ingredientSlots != null || (o.ingredients == null && o.useFoods != null)),
    ...(o.shiny === true || o.isShiny === true ? { shiny: true } : {}),
    skillLevel: parseImportedSkillLevel(o.skillLevel ?? o.skilllevel ?? o.mainSkillLevel) ?? defaultSkillLevel(pokeId, evolutions),
    ...(evolutions !== undefined ? { tune: { ...defaultTune(pokeId), evolutions } } : {}),
    name: String(o.nickname ?? o.note ?? o.name ?? ''),
    napping: Boolean(o.napping),
  }
}

export function parseBoxImport(raw: unknown, options: BoxImportOptions = {}) {
  const { list, source } = extractList(raw)
  const version = asRecord(raw)?.schemaVersion
  if (source === 'native' && version != null && version !== 1 && version !== 2) throw new Error('Unsupported box schema')
  const pokemon: BoxPokemon[] = []
  let skipped = 0
  const seen = new Set<string>()
  for (const [index,item] of list.entries()) {
    const row = fromAny(item, source, options, index)
    if (row) {
      if (!row.uid || seen.has(row.uid)) throw new Error('Duplicate box identity')
      seen.add(row.uid)
    }
    if (row && source === 'native' && version != null) {
      const rawRow = item as SavedPokemon
      const saved = { ...row, ingredientSlots: rawRow.ingredientSlots }
      if (version === 2 && typeof rawRow.nature === 'string') saved.nature = rawRow.nature
      pokemon.push(restorePokemon(saved, version === 2 ? 2 : 1))
    } else if (row) pokemon.push(row)
    else skipped += 1
  }
  return { source, pokemon, skipped, migration: {
    sourceVersion: version ?? asRecord(raw)?.version, migrated: pokemon.length, skipped,
    pending: pokemon.filter(row => boxPendingFields(row).length).length,
    conflicts: pokemon.filter(row => 'unresolvedSlots' in row || 'unresolvedNature' in row).length,
  } }
}

export function detectBoxSource(text: string): BoxSource {
  try { return extractList(JSON.parse(text)).source }
  catch { return 'mixed' }
}

export function parseBoxText(text: string, options?: BoxImportOptions) {
  const trimmed = text.trim()
  return parseBoxImport(trimmed ? JSON.parse(trimmed) : null, options)
}

export function exportNative(pokemon: BoxPokemon[]) {
  return saveBox(pokemon)
}

export function exportSdrice(pokemon: BoxPokemon[]) {
  return pokemon.map((p) => ({
    dataId: p.uid,
    pokemonId: p.pokeId,
    isShiny: !!p.shiny,
    evotimes: p.tune?.evolutions ?? evolutionDepth(p.pokeId),
    skilllevel: p.skillLevel,
    level: p.level,
    skill: p.subskills.filter(Boolean),
    character: effectiveNature(p),
    ...(p.natureMinted === true ? { natureMinted: true, originalNature: p.nature } : {}),
    useFoods: p.ingredientSlots.map((slot) => slot ?? 0),
    nickname: p.name,
  }))
}
