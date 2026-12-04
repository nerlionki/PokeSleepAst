<script setup lang="ts">
import { ingredientLabel } from '../../calc/catalogIds'
import { catalogText, gameText, t as translateUi } from '../../ui/i18n'
import { computed, reactive, shallowRef, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { ACTIVITY_CATALOG, ACTIVITY_FIELDS, activeActivities, activityFeatureDescription, activityFeatures, activityHasPokemonUp, activityValues, createActivityContext, type Activity, type NumericActivityField, type PokemonUpTier } from '../../calc/activities'
import { ISLANDS, POKEDEX, POKEDEX_CATALOG } from '../../calc/data'
import { catalogSkillForPokemon } from '../../calc/mainSkills'
import { UP_WEIGHTS } from '../../calc/sleepRules'
import { activityNow } from '../../composables/activityClock'
import { useActivities } from '../../composables/useActivities'
import { useSettingsStore } from '../../stores/settings'
import PokePicker from '#platform/PokePicker.vue'
import ActivityDetailPane from '../data/ActivityDetailPane.vue'
import ActivityPresetBonuses from './ActivityPresetBonuses.vue'
import SegmentedControl from './SegmentedControl.vue'

const tabs = [{ id: 'bonuses', label: '活动加成' }, { id: 'up', label: 'UP 设置' }] as const
const activeTab = shallowRef<typeof tabs[number]['id']>('bonuses')
const { settings } = storeToRefs(useSettingsStore())
const activity = useActivities(settings, () => settings.value.island, undefined, () => settings.value.period)
const allRecipes = activity.field('allRecipeCategories')
const numericFields = Object.keys(ACTIVITY_FIELDS) as NumericActivityField[]
const controls = Object.fromEntries(numericFields.map(key => [key, activity.field(key, key === 'drowsyPowerMultiplier' ? () => settings.value.eventMult : undefined)]))
const features = computed(() => activityFeatures(activity.context.value, undefined, 240, settings.value.island))
const fixedDrops = computed(() => Object.keys(activityValues(activity.context.value, settings.value.island).fixedIngredientDrops).map(ingredientLabel))
const availablePresets = [...ACTIVITY_CATALOG.activities].sort((a, b) => b.startsOn.localeCompare(a.startsOn))
const customPreset = 'custom'
const recurringPresets = [
  { id: 'good-sleep-day', label: '好眠日' },
  { id: 'new-moon-day', label: '新月日' },
] as const
function recurringPreset(id: string) {
  return recurringPresets.find(group => id.startsWith(`${group.id}-`))
}
const preset = computed(() => availablePresets.find(event => event.id === settings.value.activity?.presetId))
const currentContext = computed(() => createActivityContext('research', undefined, new Date(activityNow.value)))
function recurringEvent(group: typeof recurringPresets[number]) {
  const current = activeActivities(currentContext.value).filter(event => recurringPreset(event.id) === group).at(-1)
  if (current) return current
  const events = availablePresets.filter(event => recurringPreset(event.id) === group)
  return events.filter(event => event.startsOn > currentContext.value.startDate).at(-1) ?? events[0]
}
function presetLabel(label: string, event: Activity) {
  return event.startsOn > currentContext.value.startDate
    ? `${label} · ${translateUi('即将开始')} · ${event.startsOn}`
    : `${label} · ${event.startsOn}`
}
const presetOptions = computed(() => {
  const recurring = recurringPresets.flatMap(group => {
    const event = preset.value && recurringPreset(preset.value.id) === group ? preset.value : recurringEvent(group)
    return event ? [{ value: group.id, label: presetLabel(translateUi(group.label), event), startsOn: event.startsOn }] : []
  })
  const other = availablePresets.filter(event => !recurringPreset(event.id)).map(event => ({
    value: event.id,
    label: presetLabel(catalogText('活动标题', event.id, event.name), event),
    startsOn: event.startsOn,
  }))
  const today = currentContext.value.startDate
  const options = [...recurring, ...other]
  return [
    { value: customPreset, label: translateUi('仅使用自定义加成') },
    ...options.filter(option => option.startsOn > today).sort((a, b) => a.startsOn.localeCompare(b.startsOn)),
    ...options.filter(option => option.startsOn <= today),
  ]
})
watch(() => [settings.value.activity?.presetId, currentContext.value] as const, ([id, context]) => {
  if (id !== undefined) return
  const current = activeActivities(context).at(-1)
  if (current) settings.value.activity = { ...settings.value.activity, presetId: current.id, presetDate: context.startDate }
}, { immediate: true })
const presetId = computed({
  get: () => preset.value ? recurringPreset(preset.value.id)?.id ?? preset.value.id : customPreset,
  set: (id: string) => {
    const group = recurringPresets.find(group => group.id === id)
    const context = currentContext.value
    const savedPreset = group ? recurringEvent(group) : availablePresets.find(event => event.id === id)
    const current = savedPreset && activeActivities(context).some(event => event.id === savedPreset.id)
    settings.value.activity = {
      ...settings.value.activity,
      presetId: id === customPreset ? null : savedPreset?.id ?? id,
      presetDate: current ? context.startDate : undefined,
    }
  },
})
const fields = computed(() => settings.value.activity?.presetId === undefined
  ? numericFields : numericFields.filter(key => key !== 'encounterWeightMultiplier'))
const phaseDates = computed(() => {
  if (!preset.value?.phases?.length) return []
  const dates = new Set([preset.value.startsOn, ...preset.value.phases.map(phase => phase.startsOn)])
  const selectedDate = settings.value.activity?.presetDate
  if (selectedDate) dates.add(selectedDate)
  return [...dates].sort()
})
const presetDate = computed({
  get: () => settings.value.activity?.presetDate ?? phaseDates.value[0] ?? '',
  set: (date: string) => { settings.value.activity = { ...settings.value.activity, presetDate: date } },
})
const tiers = [
  { value: 'large', label: '大 UP' }, { value: 'mid', label: '中 UP' }, { value: 'small', label: '小 UP' },
] as const
const selectedPokemon = reactive<Record<PokemonUpTier, number>>({ large: 0, mid: 0, small: 0 })
const upCandidates = POKEDEX_CATALOG.map(pokemon => ({
  id: pokemon.id, name: pokemon.name, berryType: pokemon.berryType ?? '', specialty: pokemon.specialty ?? '',
  mainSkill: pokemon.mainSkill ?? catalogSkillForPokemon(pokemon)?.name,
}))
const presetPokemonUps = computed(() => {
  const context = createActivityContext('research', {
    ...settings.value.activity, overrides: undefined, pokemonUpTiers: undefined,
  }, new Date(activityNow.value))
  const islands = ISLANDS.filter(island => activityHasPokemonUp(context, island.id))
  if (!islands.length) return []
  return upCandidates.flatMap(pokemon => {
    const byWeight = new Map<number, string[]>()
    for (const island of islands) {
      const { encounterModifier } = activityValues(context, island.id, pokemon)
      if (encounterModifier <= (UP_WEIGHTS.normal ?? 1)) continue
      const names = byWeight.get(encounterModifier) ?? []
      names.push(island.name)
      byWeight.set(encounterModifier, names)
    }
    return byWeight.size ? [{ id: pokemon.id, name: pokemon.name, weights: [...byWeight] }] : []
  })
})
const pokemonUps = computed(() => POKEDEX.filter(pokemon => settings.value.activity?.pokemonUpTiers?.[pokemon.id]))
const presetUpRows = computed(() => presetPokemonUps.value
  .filter(pokemon => !settings.value.activity?.pokemonUpTiers?.[pokemon.id])
  .flatMap(pokemon => pokemon.weights.map(([weight, islands]) => ({
    id: pokemon.id,
    name: pokemon.name,
    weight,
    islands: pokemon.weights.length > 1 ? islands : [],
  }))))
const upGroups = computed(() => tiers.map(tier => ({
  ...tier,
  preset: presetUpRows.value.filter(row => row.weight === UP_WEIGHTS[tier.value]),
  manual: pokemonUps.value.filter(row => settings.value.activity?.pokemonUpTiers?.[row.id] === tier.value),
})))
const otherPresetUps = computed(() => presetUpRows.value.filter(row => !tiers.some(tier => UP_WEIGHTS[tier.value] === row.weight)))
function changeTier(id: number, tier?: PokemonUpTier) {
  const next = { ...settings.value.activity?.pokemonUpTiers }
  if (tier) next[id] = tier
  else delete next[id]
  settings.value.activity = { ...settings.value.activity, pokemonUpTiers: Object.keys(next).length ? next : undefined }
}
function addPokemon(tier: PokemonUpTier) {
  const id = selectedPokemon[tier]
  if (!id) return
  changeTier(id, tier)
  selectedPokemon[tier] = 0
}
function resetAll() {
  activity.reset()
  settings.value.activity = { ...settings.value.activity, presetId: undefined, presetDate: undefined, pokemonUpTiers: undefined, presetRuleOverrides: undefined }
}
function editPresetRule(rule: string, key: NumericActivityField, value: string) {
  const number = Number(value)
  const config = ACTIVITY_FIELDS[key]
  if (value !== '' && (!Number.isFinite(number) || number < config.min || number > config.max || (key === 'skillLevelBonus' && !Number.isInteger(number)))) return
  const edits = { ...settings.value.activity?.presetRuleOverrides }
  const changed = { ...edits[rule] }
  if (value === '') delete changed[key]
  else changed[key] = number
  if (Object.keys(changed).length) edits[rule] = changed
  else delete edits[rule]
  const global = { ...settings.value.activity?.overrides }
  delete global[key]
  settings.value.activity = { ...settings.value.activity, overrides: global, presetRuleOverrides: Object.keys(edits).length ? edits : undefined }
}
function edit(key: NumericActivityField, value: string) {
  if (value === '') { activity.reset(key); return }
  const n = Number(value)
  if (Number.isFinite(n) && n >= ACTIVITY_FIELDS[key].min && n <= ACTIVITY_FIELDS[key].max && (key !== 'skillLevelBonus' || Number.isInteger(n))) controls[key]!.value = n
}
</script>

<template>
  <section class="card stack">
    <div class="field">
      <label for="activity-preset">{{ translateUi('活动预设') }}</label>
      <select id="activity-preset" v-model="presetId">
        <option v-for="option in presetOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
      </select>
    </div>
    <div v-if="phaseDates.length > 1" class="field">
      <label for="activity-phase">{{ translateUi('活动阶段') }}</label>
      <select id="activity-phase" v-model="presetDate">
        <option v-for="date in phaseDates" :key="date" :value="date">{{ date }}</option>
      </select>
    </div>
    <SegmentedControl v-model="activeTab" :options="tabs" />
    <template v-if="activeTab === 'bonuses'">
      <label class="row"><input v-model="allRecipes" type="checkbox">{{ translateUi("全料理类型可制作") }}</label>
      <p v-if="fixedDrops.length" class="muted">{{ translateUi("额外食材：") }}{{ fixedDrops.join('、') }}{{ translateUi("。未公布能量的食材只统计数量，相关料理收益提示资料未公布。") }}</p>
      <p v-for="feature in features" :key="feature.id" class="muted">{{ translateUi(feature.name) }}：{{ translateUi(activityFeatureDescription(feature)) }}</p>
      <p v-if="presetId === 'good-sleep-day'" class="muted">{{ translateUi('好眠日的睡意之力倍率随阶段变化，可在这里手动调整。') }}</p>
      <ActivityDetailPane v-if="preset" :event="preset" bonuses-only>
        <template #bonus-rules>
          <ActivityPresetBonuses
            :event="preset"
            :date="presetDate || preset.startsOn"
            :edits="settings.activity?.presetRuleOverrides"
            :global="settings.activity?.overrides"
            @edit="editPresetRule"
          />
        </template>
      </ActivityDetailPane>
      <template v-else>
        <div v-for="key in fields" :key="key" class="field">
          <label :for="`activity-${key}`">{{ translateUi(ACTIVITY_FIELDS[key].label) }}{{ settings.activity?.overrides?.[key] != null ? translateUi("（手动）") : translateUi("（自动）") }}</label>
          <div class="row activity-value-row">
            <div class="activity-value-input">
              <input :id="`activity-${key}`" type="number" :min="ACTIVITY_FIELDS[key].min" :max="ACTIVITY_FIELDS[key].max" :step="ACTIVITY_FIELDS[key].step" :value="controls[key]?.value" @change="edit(key, ($event.target as HTMLInputElement).value)">
            </div>
            <button class="btn ghost" type="button" @click="activity.reset(key)">{{ translateUi("自动") }}</button>
          </div>
        </div>
      </template>
    </template>
    <div v-else class="stack">
      <section v-for="group in upGroups" :key="group.value" class="stack">
        <h3>{{ translateUi(group.label) }}</h3>
        <div v-for="pokemon in group.preset" :key="pokemon.id" class="row">
          <span>{{ gameText(pokemon.name) }}</span>
          <span class="muted">{{ translateUi('（自动）') }}<template v-if="pokemon.islands.length"> · {{ pokemon.islands.map(name => gameText(name)).join('、') }}</template></span>
        </div>
        <div v-for="pokemon in group.manual" :key="pokemon.id" class="row">
          <span>{{ gameText(pokemon.name) }}{{ translateUi('（手动）') }}</span>
          <button class="btn ghost" type="button" @click="changeTier(pokemon.id)">{{ translateUi('移除') }}</button>
        </div>
        <PokePicker v-model="selectedPokemon[group.value]" />
        <button class="btn" type="button" :disabled="!selectedPokemon[group.value]" @click="addPokemon(group.value)">{{ translateUi('添加宝可梦') }}</button>
      </section>
      <template v-if="otherPresetUps.length">
        <h3>{{ translateUi('活动预设') }}</h3>
        <div v-for="pokemon in otherPresetUps" :key="`${pokemon.id}-${pokemon.weight}`" class="row">
          <span>{{ gameText(pokemon.name) }}</span>
          <span class="chip">×{{ pokemon.weight }}<template v-if="pokemon.islands.length"> · {{ pokemon.islands.map(name => gameText(name)).join('、') }}</template></span>
        </div>
      </template>
    </div>
    <button class="btn ghost" type="button" @click="resetAll">{{ translateUi("恢复默认") }}</button>
  </section>
</template>

<style scoped>
.activity-value-row { flex-wrap: nowrap; }
.activity-value-input { flex: 1; min-width: 0; }
.activity-value-input input { width: 100%; min-width: 0; }
.activity-value-row button { flex: none; white-space: nowrap; }
</style>
