import { normalizeRecipeLevel } from '../calc/cook'
import { clampAreaBonus } from '../calc/areaBonus'

import clientDefaults from '../data/client-defaults.resource'
import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { canPickBerries, DEFAULT_RECRUITMENT_WISH_LIMIT, defaultSettings, EX_MAIN, helpMaxSettings, idealSettings, isRecruitmentWishLimit, mergeSettings, normalizeEx2Berries, work18Settings } from '../calc/defaults'
import { BERRIES, ISLANDS } from '../calc/data'
import { loadJson, saveJson } from '../storage'
import { gameText, t } from '../ui/i18n'
import type { Settings } from '../types'
const stores_settings_config_clientDefaults = clientDefaults.modules.stores_settings


export const useSettingsStore = defineStore('settings', () => {
  const settings = ref<Settings>(defaultSettings())
  const ready = ref(stores_settings_config_clientDefaults["readyInitial"])
  const recruitmentWishLimit = computed(() => settings.value.recruitmentWishLimit ?? DEFAULT_RECRUITMENT_WISH_LIMIT)

  function setRecruitmentWishLimit(value: number) {
    if (!isRecruitmentWishLimit(value)) return false
    settings.value.recruitmentWishLimit = value
    return true
  }

  async function hydrate() {
    settings.value = mergeSettings(await loadJson('settings', defaultSettings()))
    if (!canPickBerries(settings.value.island)) {
      const island = ISLANDS.find((i) => i.id === settings.value.island)
      if (island?.berries.length) settings.value.berries = [...island.berries]
    }
    ready.value = true
  }

  watch(() => settings.value.areaBonus, value => {
    settings.value.islandBonuses = { ...settings.value.islandBonuses, [settings.value.island]: clampAreaBonus(value) }
  }, { flush: 'sync' })

  function islandBonus(id: Settings['island']) { return clampAreaBonus(settings.value.islandBonuses?.[id] ?? (id === settings.value.island ? settings.value.areaBonus : 0)) }
  function setIslandBonus(id: Settings['island'], value: number) {
    const bonus = clampAreaBonus(value)
    settings.value.islandBonuses = { ...settings.value.islandBonuses, [id]: bonus }
    if (id === settings.value.island) settings.value.areaBonus = bonus
  }

  watch(settings, (v) => {
    if (ready.value) void saveJson('settings', v)
  }, { deep: true })

  function applyIsland(id: Settings['island']) {
    const island = ISLANDS.find((i) => i.id === id)
    const nextBonus = islandBonus(id)
    settings.value.island = id
    settings.value.areaBonus = nextBonus
    if (id === 'cyanex') settings.value.berries = normalizeEx2Berries(settings.value.berries)
    if (!canPickBerries(id) && island?.berries.length) settings.value.berries = [...island.berries]
    if (island?.pot) settings.value.potSize = island.pot
  }

  function setEx2MainBerry(name: string) {
    if (settings.value.island !== 'cyanex' || !EX_MAIN.includes(name)) return
    const current = normalizeEx2Berries(settings.value.berries)
    settings.value.berries = [name, ...current.slice(1).filter(berry => berry !== name)]
  }

  function toggleBerry(name: string) {
    if (!canPickBerries(settings.value.island)) return
    if (settings.value.island === 'cyanex' && !BERRIES.some(berry => berry.name === name)) return
    const current = settings.value.berries
    if (settings.value.island === 'cyanex' && name === current[0]) return
    if (current.includes(name)) settings.value.berries = current.filter(berry => berry !== name)
    else if (current.length < 3) settings.value.berries = [...current, name]
  }

  function setEnvironment(patch: Partial<Pick<Settings, 'island' | 'berries' | 'helpingBonus' | 'exBuff' | 'exDebuff' | 'exWeeklyBonus'>>) {
    if (patch.island) applyIsland(patch.island)
    if (patch.berries) settings.value.berries = settings.value.island === 'cyanex' ? normalizeEx2Berries(patch.berries) : [...new Set(patch.berries)].slice(0, 3)
    if (patch.helpingBonus != null) settings.value.helpingBonus = Math.min(5, Math.max(0, Math.floor(Number(patch.helpingBonus) || 0)))
    if (patch.exBuff != null) settings.value.exBuff = patch.exBuff
    if (patch.exDebuff != null) settings.value.exDebuff = patch.exDebuff
    if (patch.exWeeklyBonus != null) settings.value.exWeeklyBonus = patch.exWeeklyBonus
  }

  function setRecipeLevel(id: number, value: number) {
    settings.value.recipeLevels = { ...settings.value.recipeLevels, [id]: normalizeRecipeLevel(value) }
  }
  function setDefaultRecipeLevel(value: number) {
    settings.value.defaultRecipeLevel = normalizeRecipeLevel(value)
  }
  function clearRecipeLevel(id: number) {
    delete settings.value.recipeLevels[id]
  }
  function removeUnresolvedRecipeLevel(key: string) {
    if (settings.value.unresolvedRecipeLevels) delete settings.value.unresolvedRecipeLevels[key]
  }

  function reset() {
    settings.value = defaultSettings()
  }

  function applyPreset(name: 'default' | 'ideal' | 'work18' | 'helpMax') {
    const next = name === 'ideal'
      ? idealSettings()
      : name === 'work18'
        ? work18Settings()
        : name === 'helpMax'
          ? helpMaxSettings()
          : defaultSettings()
    settings.value = {
      ...next,
      island: settings.value.island,
      berries: settings.value.berries,
      areaBonus: settings.value.areaBonus,
      islandBonuses: { ...settings.value.islandBonuses },
      exBuff: settings.value.exBuff,
      exDebuff: settings.value.exDebuff,
      exWeeklyBonus: settings.value.exWeeklyBonus,
      mealCategory: settings.value.mealCategory,
      potSize: settings.value.potSize,
      defaultRecipeLevel: settings.value.defaultRecipeLevel,
      recruitmentWishLimit: settings.value.recruitmentWishLimit,
      recipeLevels: { ...settings.value.recipeLevels },
      unresolvedRecipeLevels: { ...settings.value.unresolvedRecipeLevels },
    }
  }

  const summary = computed(() => {
    const s = settings.value
    const name = ISLANDS.find((i) => i.id === s.island)?.name ?? s.island
    return t('{island} · 营地 {bonus}% · {start}–{end} / {score}分', {
      island: gameText(name), bonus: Math.round(s.areaBonus * 100),
      start: s.sleepStart, end: s.sleepEnd, score: s.sleepScore,
    })
  })

  return { settings, ready, hydrate, recruitmentWishLimit, setRecruitmentWishLimit, setRecipeLevel, setDefaultRecipeLevel, clearRecipeLevel, removeUnresolvedRecipeLevel, applyIsland, setEx2MainBerry, toggleBerry, reset, applyPreset, summary, islandBonus, setIslandBonus, setEnvironment }
})
