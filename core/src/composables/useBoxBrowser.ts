import { computed, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import { useRouter } from 'vue-router'
import { loadJson, saveJson } from '../storage'
import { useBoxStore } from '../stores/box'
import { boxMatches, EMPTY_BOX_QUERY, filterCount, speciesName } from '../calc/boxFilter'
import { pokeById } from '../calc/data'
import type { PokemonSpecialty, PokemonSleepType } from '../calc/pokemonCategories'
import type { BoxPokemon } from '../types'

export function freshBoxFilters() {
  return {
    ...EMPTY_BOX_QUERY, text: '', specialty: [] as PokemonSpecialty[],
    sleepTypes: [] as PokemonSleepType[], berryType: [] as string[], mainSkill: [] as string[],
    ingredients: [] as string[], subskills: [] as string[], minLevel: 1, nature: '', shiny: false,
  }
}
export type BoxFilters = ReturnType<typeof freshBoxFilters>
export function matchesFilters(row: BoxPokemon, filters: BoxFilters) {
  return (!filters.shiny || row.shiny) && (filters.minLevel <= 1 || row.level >= filters.minLevel)
    && (!filters.nature || row.nature === filters.nature) && boxMatches(row, filters)
}

const favoriteKey = 'box-local-favorites'
export const boxSorts = ['level-desc', 'level-asc', 'recent', 'id', 'name'] as const
export const boxViews = ['grid', 'list', 'detail'] as const

export function useBoxBrowser() {
  const box = useBoxStore()
  const router = useRouter()
  const filters = ref(freshBoxFilters())
  const view = shallowRef<typeof boxViews[number]>('grid')
  const sort = shallowRef<typeof boxSorts[number]>('level-desc')
  const favorites = shallowRef(new Set<string>())
  const favoritesOnly = shallowRef(false)
  const ready = shallowRef(false)
  const failed = shallowRef(false)
  const saving = shallowRef(false)
  const multi = shallowRef(false)
  const checked = shallowRef(new Set<string>())
  onMounted(async () => {
    try {
      const saved = await loadJson<string[]>(favoriteKey, [], true)
      if (!Array.isArray(saved)) throw new Error('Invalid favorites')
      favorites.value = new Set(saved)
      ready.value = true
    } catch { failed.value = true }
  })
  const collection = computed(() => favoritesOnly.value
    ? box.pokemon.filter(p => favorites.value.has(p.uid)) : box.pokemon)
  const filtered = computed(() => {
    const list = [...collection.value].reverse().filter(p => matchesFilters(p, filters.value))
    const order = sort.value
    if (order !== 'recent') list.sort((a, b) => {
      if (order === 'id') return a.pokeId - b.pokeId
      if (order === 'name') return speciesName(a.pokeId).localeCompare(speciesName(b.pokeId), 'zh-CN')
      return order === 'level-desc' ? b.level - a.level : a.level - b.level
    })
    return list
  })
  const active = computed(() => filterCount(filters.value) + Number(filters.value.shiny)
    + Number(filters.value.minLevel > 1) + Number(!!filters.value.nature))
  const selected = computed(() => box.pokemon.filter(p => checked.value.has(p.uid)))
  const hidden = computed(() => {
    const visible = new Set(filtered.value.map(p => p.uid))
    return selected.value.filter(p => !visible.has(p.uid))
  })
  const canCompare = computed(() => selected.value.length > 0 && selected.value.every(p => !!pokeById(p.pokeId)))
  watch(selected, () => {
    if (selected.value.length !== checked.value.size) checked.value = new Set(selected.value.map(p => p.uid))
  })
  function toggle(uid: string) {
    const ids = new Set(checked.value)
    if (ids.has(uid)) ids.delete(uid)
    else ids.add(uid)
    checked.value = ids
  }
  function toggleMulti() {
    checked.value = new Set()
    multi.value = !multi.value
  }
  function compare() {
    if (!canCompare.value) return
    const uids = JSON.stringify(selected.value.map(p => p.uid))
    toggleMulti()
    void router.push({ path: '/team', query: { tab: 'cmp', uids } })
  }
  async function saveFavorites(add: boolean) {
    if (!ready.value || saving.value || !selected.value.length) return
    saving.value = true
    failed.value = false
    const next = new Set(favorites.value)
    for (const row of selected.value) {
      if (add) next.add(row.uid)
      else next.delete(row.uid)
    }
    try {
      await saveJson(favoriteKey, [...next])
      favorites.value = next
      if (multi.value) toggleMulti()
    } catch { failed.value = true }
    finally { saving.value = false }
  }
  return reactive({
    filters, view, sort, favorites, favoritesOnly, ready, failed, saving, multi, checked,
    collection, filtered, selected, hidden, active, canCompare, toggle, toggleMulti, saveFavorites, compare,
    speciesCount: computed(() => new Set(collection.value.map(row => row.pokeId)).size),
    shinyCount: computed(() => collection.value.filter(row => row.shiny).length),
    clear: () => { filters.value = freshBoxFilters() },
  })
}
export type BoxBrowser = ReturnType<typeof useBoxBrowser>
