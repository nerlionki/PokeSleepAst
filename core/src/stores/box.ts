
import { restoreBox, saveBox, type BoxFile } from '../calc/boxSnapshot'
import clientDefaults from '../data/client-defaults.resource'
import { cloneData } from '../calc/dataClone'
import { normalizeMewSkill } from '../calc/mew'
import { newUid } from '../calc/uid'
import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { pokeById } from '../calc/data'
import { loadMigratable, migrateStore, verifiedWrite } from './migration'
import { saveJson } from '../storage'
import type { BoxPokemon } from '../types'
import { normalizeOcrMissing } from '../calc/ocrCompletion'
const stores_box_config_clientDefaults = clientDefaults.modules.stores_box


function adopt(item: BoxPokemon & { note?: string }): BoxPokemon {
  const name = item.name ?? item.note ?? ''
  return {
    ...item,
    uid: item.uid || newUid(),
    pokeId: item.pokeId,
    level: item.level,
    nature: item.nature,
    ...(item.natureMinted === true ? { natureMinted: true } : {}),
    subskills: item.subskills ?? ['', '', '', '', ''],
    ingredientSlots: item.ingredientSlots,
    skillLevel: item.skillLevel,
    ...(item.pokeId === 151 ? { mewSkill: normalizeMewSkill(item.mewSkill) } : {}),
    name,
    napping: Boolean(item.napping),
    ...(item.shiny ? { shiny: true } : {}),
    tune: item.tune,
    ...(normalizeOcrMissing(item.ocrMissing).length ? { ocrMissing: normalizeOcrMissing(item.ocrMissing) } : {}),
  }
}

export type { BoxFile } from '../calc/boxSnapshot'

export const useBoxStore = defineStore('box', () => {
  const pokemon = ref<BoxPokemon[]>((cloneData(stores_box_config_clientDefaults["pokemonInitial"]) as unknown as BoxPokemon[]))
  const ready = ref(stores_box_config_clientDefaults["readyInitial"])
  // Manual calculation pickers need a production row. The Box and backups
  // always use the full collection, including newer or partial species.
  const withSpeciesData = computed(() => pokemon.value.filter(member => pokeById(member.pokeId)))

  async function hydrate() {
    const file = await loadMigratable<BoxFile>('box')
    const candidate = file ? restoreBox(file).map(adopt) : []
    if (file?.schemaVersion === 1) {
      // The source stays untouched until the recovery copy has been written.
      await migrateStore('box', file, saveBox(candidate))
    }
    pokemon.value = candidate
    ready.value = true
  }

  let saving = Promise.resolve()
  watch(pokemon, (list) => {
    if (!ready.value) return
    const snapshot = cloneData(saveBox(list))
    saving = saving.catch(() => {}).then(() => saveJson('box', snapshot))
  }, { deep: true })

  function create(partial: Omit<BoxPokemon, 'uid'> & { uid?: string }) {
    const item: BoxPokemon = {
      uid: partial.uid || newUid(),
      pokeId: partial.pokeId,
      level: partial.level,
      nature: partial.nature,
      ...(partial.natureMinted === true ? { natureMinted: true } : {}),
      subskills: partial.subskills,
      ingredientSlots: partial.ingredientSlots,
      skillLevel: partial.skillLevel,
      ...(partial.pokeId === 151 ? { mewSkill: normalizeMewSkill(partial.mewSkill) } : {}),
      name: partial.name ?? '',
      napping: partial.napping,
      ...(partial.shiny ? { shiny: true } : {}),
      tune: partial.tune,
      ...(normalizeOcrMissing(partial.ocrMissing).length ? { ocrMissing: normalizeOcrMissing(partial.ocrMissing) } : {}),
    }
    pokemon.value = [...pokemon.value, item]
    return item
  }

  function update(uid: string, patch: Partial<BoxPokemon>) {
    const current = pokemon.value.find((p) => p.uid === uid)
    if (!current) return
    const next = { ...current, ...patch, uid }
    if ('ocrMissing' in patch) {
      const missing = normalizeOcrMissing(patch.ocrMissing)
      if (missing.length) next.ocrMissing = missing
      else delete next.ocrMissing
    }
    pokemon.value = [
      ...pokemon.value.filter((p) => p.uid !== uid),
      next,
    ]
  }

  function remove(uid: string) {
    pokemon.value = pokemon.value.filter((p) => p.uid !== uid)
  }

  function replaceAll(list: BoxPokemon[]) {
    pokemon.value = list
  }

  function merge(list: BoxPokemon[]) {
    let merged = [...pokemon.value]
    for (const p of list) merged = [...merged.filter((item) => item.uid !== p.uid), p]
    pokemon.value = merged
  }

  async function importBackup(list: BoxPokemon[], replace: boolean, released?: ReadonlySet<string>) {
    if (!ready.value) throw new Error('Box not ready')
    const current = pokemon.value
    const retained = released?.size ? current.filter(item => !released.has(item.uid)) : current
    const candidate = replace ? list : [...new Map([...retained, ...list].map(item => [item.uid, item])).values()]
    const next = saveBox(candidate)
    restoreBox(next)
    const original = saveBox(current)
    const commit = saving.catch(() => {}).then(async () => {
      await verifiedWrite('box-before-import', original)
      const unchanged = () => pokemon.value === current && JSON.stringify(original) === JSON.stringify(saveBox(pokemon.value))
      if (!unchanged()) throw new Error('Box changed')
      try {
        await verifiedWrite('box', next)
        if (!unchanged()) throw new Error('Box changed')
      } catch (cause) {
        await verifiedWrite('box', original)
        throw cause
      }
      pokemon.value = candidate
    })
    saving = commit
    await commit
  }

  function exportFile(): BoxFile {
    return saveBox(pokemon.value)
  }

  return { pokemon, withSpeciesData, ready, hydrate, create, update, remove, replaceAll, merge, importBackup, exportFile }
})
