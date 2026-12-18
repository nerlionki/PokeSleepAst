import { normalizeRecipeLevel } from '../calc/cook'
import { clampAreaBonus } from '../calc/areaBonus'

import clientDefaults from '../data/client-defaults.resource'
import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { canPickBerries, DEFAULT_RECRUITMENT_WISH_LIMIT, defaultSettings, EX_MAIN, helpMaxSettings, idealSettings, isRecruitmentWishLimit, mergeSettings, normalizeEx2Berries, work18Settings } from '../calc/defaults'
import { BERRIES, ISLANDS } from '../calc/data'
import { loadMigratable, migrateStore } from './migration'
import { saveJson } from '../storage'
import { gameText, t } from '../ui/i18n'
import type { Settings } from '../types'
const stores_settings_config_clientDefaults = clientDefaults.modules.stores_settings
type ScoreEnvironment = Pick<Settings, 'island' | 'mealCategory' | 'goodCamp'>
type SavedSettings = Settings & { migrationVersion?: number, scoreEnvironment?: Partial<ScoreEnvironment> }


export const useSettingsStore = defineStore('settings', () => {
  const settings = ref<Settings>(defaultSettings())
  const ready = ref(stores_settings_config_clientDefaults["readyInitial"])
  const scoreEnvironment = ref<Partial<ScoreEnvironment>>({})
  // Keep these listeners alive when the user leaves the planning tab to edit global settings.
  for (const key of ['island', 'mealCategory', 'goodCamp'] as const) {
    watch(() => settings.value[key], value => {
      if (ready.value) scoreEnvironment.value = { ...scoreEnvironment.value, [key]: value }
    }, { flush: 'sync' })
  }
  const recruitmentWishLimit = computed(() => settings.value.recruitmentWishLimit ?? DEFAULT_RECRUITMENT_WISH_LIMIT)

  function setRecruitmentWishLimit(value: number) {
    if (!isRecruitmentWishLimit(value)) return false
    settings.value.recruitmentWishLimit = value
    return true
  }

  async function hydrate() {
    const original = await loadMigratable<SavedSettings>('settings')
    if (original && (typeof original !== 'object' || Array.isArray(original) || (original.migrationVersion ?? 1) > 2)) throw new Error('Invalid settings')
    const saved: SavedSettings = original ?? defaultSettings()
    const { scoreEnvironment: savedEnvironment, ...globalSettings } = saved
    settings.value = mergeSettings(JSON.parse(JSON.stringify(globalSettings)))
    scoreEnvironment.value = { ...savedEnvironment }
    if (!canPickBerries(settings.value.island)) {
      const island = ISLANDS.find((i) => i.id === settings.value.island)
      if (island?.berries.length) settings.value.berries = [...island.berries]
    }
    if (original && original.migrationVersion !== 2) {
      await migrateStore('settings', original, { ...settings.value, migrationVersion: 2 })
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

  let saving = Promise.resolve()
  watch([settings, scoreEnvironment], ([v, planning]) => {
    if (!ready.value) return
    const snapshot = JSON.parse(JSON.stringify({ ...v, scoreEnvironment: planning, migrationVersion: 2 }))
    saving = saving.catch(() => {}).then(() => saveJson('settings', snapshot))
  }, { deep: true })

  function islandSettings(id: Settings['island']) {
    const island = ISLANDS.find((i) => i.id === id)
    let berries = settings.value.berries
    if (id === 'cyanex') berries = normalizeEx2Berries(berries)
    if (!canPickBerries(id) && island?.berries.length) berries = [...island.berries]
    return { island: id, areaBonus: islandBonus(id), berries, potSize: island?.pot || settings.value.potSize }
  }
  function applyIsland(id: Settings['island']) {
    Object.assign(settings.value, islandSettings(id))
  }
  const scoreSettings = computed<Settings>(() => {
    const environment = scoreEnvironment.value
    const id = environment.island
    return {
      ...settings.value,
      ...(id && id !== settings.value.island && ISLANDS.some(island => island.id === id) ? islandSettings(id) : {}),
      mealCategory: environment.mealCategory ?? settings.value.mealCategory,
      goodCamp: environment.goodCamp ?? settings.value.goodCamp,
    }
  })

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

  return { settings, scoreEnvironment, scoreSettings, ready, hydrate, recruitmentWishLimit, setRecruitmentWishLimit, setRecipeLevel, setDefaultRecipeLevel, clearRecipeLevel, removeUnresolvedRecipeLevel, applyIsland, setEx2MainBerry, toggleBerry, reset, applyPreset, summary, islandBonus, setIslandBonus, setEnvironment }
})
