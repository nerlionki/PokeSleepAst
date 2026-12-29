<script setup lang="ts">
import { ingredientLabel } from '../../calc/catalogIds'
import { catalogText, gameText, t as translateUi } from '../../ui/i18n'
import { computed, shallowRef, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { ACTIVITY_CATALOG, ACTIVITY_FIELDS, activeActivities, activityFeatureDescription, activityFeatures, activityHasPokemonUp, activityValues, createActivityContext, type Activity, type NumericActivityField, type PokemonUpTier } from '../../calc/activities'
import { ISLANDS, POKEDEX_CATALOG } from '../../calc/data'
import { catalogSkillForPokemon } from '../../calc/mainSkills'
import { hasBaseResearchDpr } from '../../calc/researchAvailability'
import { UP_WEIGHTS } from '../../calc/sleepRules'
import { activityNow } from '../../composables/activityClock'
import { useActivities } from '../../composables/useActivities'
import { useSettingsStore } from '../../stores/settings'
import PokePicker from '#platform/PokePicker.vue'
import ActivityDetailPane from '../data/ActivityDetailPane.vue'
import ActivityPresetBonuses from './ActivityPresetBonuses.vue'
import SegmentedControl from './SegmentedControl.vue'
import PokeSprite from './PokeSprite.vue'
import { v6SplitFits } from '../../ui/responsive'
import { useContainerWidth } from '#platform/containerWidth'
import ToggleField from './ToggleField.vue'

const tabs = [{ id: 'bonuses', label: '活动加成' }, { id: 'up', label: 'UP 设置' }] as const
const activeTab = shallowRef<typeof tabs[number]['id']>('bonuses')
const { containerId, width } = useContainerWidth()
const split = computed(() => v6SplitFits(width.value))
const upOpen = shallowRef(false)
const { settings } = storeToRefs(useSettingsStore())
const activity = useActivities(settings, () => settings.value.island, undefined, () => settings.value.period)
const allRecipesField = activity.field('allRecipeCategories')
const numericFields = Object.keys(ACTIVITY_FIELDS) as NumericActivityField[]
const controls = Object.fromEntries(numericFields.map(key => [key, activity.field(key, key === 'drowsyPowerMultiplier' ? () => settings.value.eventMult : undefined)]))
const features = computed(() => activityFeatures(activity.context.value, undefined, 240, settings.value.island))
const fixedDrops = computed(() => Object.keys(activityValues(activity.context.value, settings.value.island).fixedIngredientDrops).map(ingredientLabel))
const availablePresets = [...ACTIVITY_CATALOG.activities].sort((a, b) => b.startsOn.localeCompare(a.startsOn))
const customPreset = 'custom'
const customizedPreset = 'customized-preset'
const recurringPresets = [
  { id: 'good-sleep-day', label: '好眠日' },
  { id: 'new-moon-day', label: '新月日' },
] as const
function recurringPreset(id: string) {
  return recurringPresets.find(group => id.startsWith(`${group.id}-`))
}
const preset = computed(() => availablePresets.find(event => event.id === settings.value.activity?.presetId))
const basePresetId = computed(() => preset.value ? recurringPreset(preset.value.id)?.id ?? preset.value.id : customPreset)
const hasPresetEdits = computed(() => {
  const selection = settings.value.activity
  return !!preset.value && [
    selection?.overrides, selection?.presetRuleOverrides, selection?.pokemonUpTiers,
  ].some(edits => edits && Object.keys(edits).length > 0)
})
const allRecipes = computed({
  get: () => allRecipesField.value,
  set: (value: boolean) => {
    const baseline = createActivityContext(settings.value.period, {
      ...settings.value.activity, overrides: undefined, presetRuleOverrides: undefined,
    }, new Date(activityNow.value))
    if (value === activityValues(baseline, settings.value.island).allRecipeCategories) {
      activity.reset('allRecipeCategories')
    } else allRecipesField.value = value
  },
})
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
    ...(hasPresetEdits.value ? [{ value: customizedPreset, label: translateUi('自定义') }] : []),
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
  get: () => hasPresetEdits.value ? customizedPreset : basePresetId.value,
  set: (id: string) => {
    if (id === customizedPreset) return
    if (id === customPreset) {
      settings.value.activity = { ...settings.value.activity, presetId: null, presetDate: undefined }
      return
    }
    const group = recurringPresets.find(group => group.id === id)
    const context = currentContext.value
    const previous = settings.value.activity
    const savedPreset = id === basePresetId.value ? preset.value
      : group ? recurringEvent(group) : availablePresets.find(event => event.id === id)
    if (!savedPreset) return
    const current = activeActivities(context).some(event => event.id === savedPreset.id)
    settings.value.activity = {
      ...previous,
      presetId: savedPreset.id,
      presetDate: savedPreset.id === previous?.presetId ? previous.presetDate : current ? context.startDate : undefined,
      overrides: undefined,
      presetRuleOverrides: undefined,
      pokemonUpTiers: undefined,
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
const addingTier = shallowRef<PokemonUpTier | null>(null)
const upCandidates = POKEDEX_CATALOG.map(pokemon => ({
  id: pokemon.id, name: pokemon.name, berryType: pokemon.berryType ?? '', specialty: pokemon.specialty ?? '',
  mainSkill: pokemon.mainSkill ?? catalogSkillForPokemon(pokemon)?.name,
}))
const upCandidateIds = upCandidates.filter(pokemon => hasBaseResearchDpr(pokemon.id)).map(pokemon => pokemon.id)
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
const presetUpRows = computed(() => presetPokemonUps.value
  .filter(pokemon => !settings.value.activity?.pokemonUpTiers?.[pokemon.id])
  .flatMap(pokemon => pokemon.weights.map(([weight, islands]) => ({
    id: pokemon.id,
    name: pokemon.name,
    weight,
    islands: islands.length < ISLANDS.length ? islands : [],
  }))))
const upGroups = computed(() => tiers.map(tier => ({
  ...tier,
  pokemon: [
    ...presetUpRows.value.filter(row => row.weight === UP_WEIGHTS[tier.value]),
    ...upCandidates.filter(row => settings.value.activity?.pokemonUpTiers?.[row.id] === tier.value)
      .map(row => ({ ...row, islands: [] as string[] })),
  ],
})))
const otherPresetUps = computed(() => presetUpRows.value.filter(row => !tiers.some(tier => UP_WEIGHTS[tier.value] === row.weight)))
function removePokemon(id: number) {
  const next = { ...settings.value.activity?.pokemonUpTiers }
  if (presetPokemonUps.value.some(pokemon => pokemon.id === id)) next[id] = 'none'
  else delete next[id]
  settings.value.activity = { ...settings.value.activity, pokemonUpTiers: Object.keys(next).length ? next : undefined }
}
function addPokemon(ids: number[]) {
  const tier = addingTier.value
  if (!tier) return
  const next = { ...settings.value.activity?.pokemonUpTiers }
  for (const id of ids) {
    const weights = presetPokemonUps.value.find(pokemon => pokemon.id === id)?.weights
    if (weights?.length === 1 && weights[0]?.[0] === UP_WEIGHTS[tier]) delete next[id]
    else next[id] = tier
  }
  settings.value.activity = { ...settings.value.activity, pokemonUpTiers: Object.keys(next).length ? next : undefined }
}
function resetAll() {
  activity.reset()
  settings.value.activity = { ...settings.value.activity, presetId: undefined, presetDate: undefined, pokemonUpTiers: undefined, presetRuleOverrides: undefined }
}
function editPresetRule(rule: string, key: NumericActivityField, value: string, original: number) {
  const number = Number(value)
  const config = ACTIVITY_FIELDS[key]
  if (value !== '' && (!Number.isFinite(number) || number < config.min || number > config.max || (key === 'skillLevelBonus' && !Number.isInteger(number)))) return
  const edits = { ...settings.value.activity?.presetRuleOverrides }
  const changed = { ...edits[rule] }
  if (value === '' || number === original) delete changed[key]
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
  <section :id="containerId" class="activity-settings-v6 v6-section-stack">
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
    </section>
    <SegmentedControl v-if="!split" v-model="activeTab" :options="tabs" />
    <div :class="split ? 'v6-responsive-split' : 'v6-section-stack'">
      <section v-if="split || activeTab === 'bonuses'" class="v6-pane-main card stack">
        <h3>{{ translateUi('活动加成') }}</h3>
        <ToggleField v-model="allRecipes" label="全料理类型可制作" />
      <p v-if="fixedDrops.length" class="muted">{{ translateUi("额外食材：") }}{{ fixedDrops.join('、') }}{{ translateUi("。未公布能量的食材只统计数量，相关料理收益提示资料未公布。") }}</p>
      <p v-for="feature in features" :key="feature.id" class="muted">{{ translateUi(feature.name) }}：{{ translateUi(activityFeatureDescription(feature)) }}</p>
      <p v-if="basePresetId === 'good-sleep-day'" class="muted">{{ translateUi('好眠日的睡意之力倍率随阶段变化，可在这里手动调整。') }}</p>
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
      </section>
      <section v-if="split || activeTab === 'up'" class="v6-pane-detail card stack">
        <h3>{{ translateUi('UP 设置') }}</h3>
        <p class="muted"><span class="chip">{{ translateUi(Object.keys(settings.activity?.pokemonUpTiers ?? {}).length ? '自定义' : '活动预设') }}</span></p>
        <button type="button" class="btn ghost activity-settings-entry" :aria-expanded="upOpen" @click="upOpen = !upOpen">
          <span>{{ translateUi('出没提升') }}</span><span aria-hidden="true">{{ upOpen ? '⌄' : '›' }}</span>
        </button>
        <div v-show="upOpen" class="stack">
      <section v-for="group in upGroups" :key="group.value" class="stack">
        <h3>{{ translateUi(group.label) }}</h3>
        <div v-if="group.pokemon.length" class="activity-up-grid">
          <div v-for="pokemon in group.pokemon" :key="pokemon.id" class="activity-up-card">
            <PokeSprite :id="pokemon.id" :name="gameText(pokemon.name)" />
            <span class="activity-up-name">{{ gameText(pokemon.name) }}</span>
            <span v-if="pokemon.islands.length" class="muted activity-up-name">{{ pokemon.islands.map(name => gameText(name)).join('、') }}</span>
            <button class="activity-up-remove" type="button"
              :aria-label="`${translateUi('移除')} ${gameText(pokemon.name)}`" @click="removePokemon(pokemon.id)">×</button>
          </div>
        </div>
        <p v-else class="muted">{{ translateUi('无') }}</p>
        <button class="btn" type="button" @click="addingTier = group.value">{{ translateUi('添加宝可梦') }}</button>
      </section>
      <template v-if="otherPresetUps.length">
        <h3>{{ translateUi('活动预设') }}</h3>
        <div v-for="pokemon in otherPresetUps" :key="`${pokemon.id}-${pokemon.weight}`" class="row">
          <span>{{ gameText(pokemon.name) }}</span>
          <span class="chip">×{{ pokemon.weight }}<template v-if="pokemon.islands.length"> · {{ pokemon.islands.map(name => gameText(name)).join('、') }}</template></span>
        </div>
      </template>
        </div>
        <p class="muted">{{ translateUi('活动日期按当地时间 04:00 切换。') }}</p>
      </section>
    </div>
    <PokePicker v-if="addingTier" :model-value="0" :allowed-ids="upCandidateIds" title="添加宝可梦" dialog-only multiple
      @confirm="addPokemon" @close="addingTier = null" />
    <button class="btn ghost" type="button" @click="resetAll">{{ translateUi("恢复默认") }}</button>
  </section>
</template>

<style scoped>
.activity-value-row { flex-wrap: nowrap; }
.activity-value-input { flex: 1; min-width: 0; }
.activity-value-input input { width: 100%; min-width: 0; }
.activity-value-row button { flex: none; white-space: nowrap; }
.activity-settings-entry { display: flex; align-items: center; justify-content: space-between; width: 100%; gap: 8px; text-align: left; white-space: normal; }
.activity-settings-entry > span:first-child { min-width: 0; overflow-wrap: anywhere; }
.activity-settings-entry > span:last-child { flex: none; color: var(--muted); }
.activity-up-grid { display: flex; flex-wrap: wrap; gap: 8px; min-width: 0; }
.activity-up-card { flex: 1 1 76px; max-width: 100%; min-width: 0; display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 8px 4px; border: 1px solid var(--line); border-radius: 10px; }
.activity-up-name { font-size: var(--font-12); text-align: center; overflow-wrap: anywhere; }
.activity-up-remove { padding: 0; min-width: 44px; min-height: 44px; line-height: 1; border: 0; background: transparent; color: inherit; font-size: 20px; }
</style>
