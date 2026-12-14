import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { cloneData } from '../calc/dataClone'
import { firstRandomPanelFriendship, type PanelCatchPlan, type PanelConditions } from '../calc/panelProbability'
import { loadJson, saveJson } from '../storage'
import { useSettingsStore } from './settings'

const storageKey = 'panel-probability-plans'

export const usePanelPlans = defineStore('panel-plans', () => {
  const settings = useSettingsStore()
  const selected = ref(0)
  const plans = ref<Record<number, PanelCatchPlan>>({})
  const wishes = ref<Partial<Record<number, PanelConditions>>>({})
  const wishCount = computed(() => Object.keys(wishes.value).length)
  const wishLimit = computed(() => settings.recruitmentWishLimit)
  const ready = ref(false)
  const storageError = ref(false)
  let loading: Promise<void> | undefined
  let saving = Promise.resolve(true)

  function hydrate() {
    return loading ??= loadJson(storageKey, { selected: 0, plans: {}, wishes: {} } as {
      selected: number; plans: Record<number, PanelCatchPlan>; wishes?: Partial<Record<number, PanelConditions>>
    })
      .then(saved => {
        selected.value = saved?.selected ?? 0
        plans.value = saved?.plans ?? {}
        wishes.value = saved?.wishes ?? {}
      })
      .catch(() => { storageError.value = true })
      .finally(() => { ready.value = true })
  }

  function persist(updateWishes?: (current: typeof wishes.value) => typeof wishes.value | undefined) {
    saving = saving.then(async () => {
      const nextWishes = updateWishes ? updateWishes(wishes.value) : wishes.value
      if (!nextWishes) return false
      const snapshot = cloneData({ selected: selected.value, plans: plans.value, wishes: nextWishes })
      await saveJson(storageKey, snapshot)
      if (updateWishes) wishes.value = nextWishes
      storageError.value = false
      return true
    }).catch(() => {
      storageError.value = true
      return false
    })
    return saving
  }

  watch([selected, plans], () => {
    if (ready.value) void persist()
  }, { deep: true })

  function choose(id: number) {
    if (!plans.value[id]) {
      plans.value[id] = { friendship: firstRandomPanelFriendship(id), catches: 10, goldSlots: [true, true, true],
        groups: [], allowUpgrade: false, natures: null, ingredients: [] }
    }
    selected.value = id
  }

  function saveWish(id: number) {
    const plan = plans.value[id]
    if (!ready.value || !plan) return Promise.resolve(false)
    const { natures, ingredients, groups, allowUpgrade } = plan
    const wish = cloneData({ natures, ingredients, groups: groups.filter(group => group.skills.length), allowUpgrade })
    return persist(current => {
      if (!current[id] && Object.keys(current).length >= wishLimit.value) return undefined
      return { ...current, [id]: wish }
    })
  }

  function restoreWish(id: number) {
    const wish = wishes.value[id]
    if (!ready.value || !wish) return
    choose(id)
    Object.assign(plans.value[id]!, cloneData(wish))
  }

  function removeWish(id: number) {
    if (!ready.value) return Promise.resolve(false)
    return persist(current => {
      const next = { ...current }
      delete next[id]
      return next
    })
  }

  return { selected, plans, wishes, wishCount, wishLimit, ready, storageError, hydrate, choose, saveWish, restoreWish, removeWish }
})
