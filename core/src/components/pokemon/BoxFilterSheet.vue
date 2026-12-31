<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import Dialog from '#platform/Dialog.vue'
import BoxFilterSummary from './BoxFilterSummary.vue'
import LevelSelector from '../shared/LevelSelector.vue'
import ToggleField from '../shared/ToggleField.vue'
import PokemonSpecialtyMark from '../shared/PokemonSpecialtyMark.vue'
import BerryIcon from '../shared/BerryIcon.vue'
import IngredientIcon from '../shared/IngredientIcon.vue'
import MainSkillIcon from '../shared/MainSkillIcon.vue'
import SubskillIcon from '../shared/SubskillIcon.vue'
import { gameText, t } from '../../ui/i18n'
import { FILTER_CATALOG as catalog } from '../../calc/boxFilter'
import { NATURES } from '../../calc/data'
import { POKEMON_LEVEL_MAX } from '../../calc/xp'
import { SPECIALTY_IDS, SPECIALTY_LABELS, SLEEP_TYPE_IDS, SLEEP_TYPE_LABELS } from '../../calc/pokemonCategories'
import { toggleChoice } from '../../calc/multiChoice'
import { cloneData } from '../../calc/dataClone'
import { freshBoxFilters, matchesFilters, type BoxBrowser, type BoxFilters } from '../../composables/useBoxBrowser'

const props = defineProps<{ browser: BoxBrowser }>()
const emit = defineEmits<{ close: []; apply: [filters: BoxFilters] }>()
const draft = ref(cloneData(props.browser.filters))
const panel = shallowRef<'specialty' | 'berryType' | 'mainSkill' | 'sleepTypes' | 'subskills'>()
const count = computed(() => props.browser.collection.filter(p => matchesFilters(p, draft.value)).length)
const groups = [
  { key: 'berryType', label: '属性', items: catalog.berries.map(b => ({ id: String(b.id), name: b.name, label: b.type })) },
  { key: 'mainSkill', label: '主技能', items: catalog.skills.map(s => ({ id: String(s.id), name: s.name, label: s.name })) }
] as const
const ingredientIds = catalog.ingredients.map(item => String(item.id))
const specialtyLabels = computed(() => draft.value.specialty.map(id => gameText(SPECIALTY_LABELS[id])))
const sleepLabels = computed(() => draft.value.sleepTypes.map(id => gameText(SLEEP_TYPE_LABELS[id])))
function groupLabels({ key, items }: (typeof groups)[number]) {
  return items.filter(item => draft.value[key].includes(item.id)).map(item => gameText(item.label))
}
const subskillIds = catalog.subskills.map(item => item.id)
function reset() {
  draft.value = { ...freshBoxFilters(), text: draft.value.text }
  panel.value = undefined
}
</script>

<template>
  <Dialog :title="t('筛选')" @close="emit('close')">
    <div class="box-filters">
      <LevelSelector v-model="draft.minLevel" :label="t('等级下限')" :max="POKEMON_LEVEL_MAX" />
      <ToggleField class="filter-row" v-model="draft.shiny" label="只看异色" />
      <button class="filter-row" type="button" :aria-expanded="panel === 'specialty'" @click="panel = panel === 'specialty' ? undefined : 'specialty'">
        <span>{{ t('专长') }}</span>
        <BoxFilterSummary :expanded="panel === 'specialty'" :labels="specialtyLabels" />
      </button>
      <div v-if="panel === 'specialty'" class="picker-opts">
        <button type="button" :class="{ on: !draft.specialty.length }" @click="draft.specialty = []">{{ t('全部') }}</button>
        <button v-for="id in SPECIALTY_IDS" :key="id" type="button" :class="{ on: draft.specialty.includes(id) }"
          @click="toggleChoice(draft.specialty, id, SPECIALTY_IDS)">
          <PokemonSpecialtyMark :specialty="id" /><span class="option-label">{{ gameText(SPECIALTY_LABELS[id]) }}</span>
        </button>
      </div>
      <div v-for="group in groups" :key="group.key">
        <label v-if="group.key === 'mainSkill'" class="filter-row field">
          <select v-model="draft.nature" :aria-label="t('性格')">
            <option value="">{{ t('性格') }} · {{ t('全部') }}</option>
            <option v-for="nature in NATURES" :key="nature.name" :value="nature.name">{{ gameText(nature.name) }}</option>
          </select>
        </label>
        <button class="filter-row" type="button" :aria-expanded="panel === group.key" @click="panel = panel === group.key ? undefined : group.key">
          <span>{{ t(group.label) }}</span>
          <BoxFilterSummary :expanded="panel === group.key" :labels="groupLabels(group)" />
        </button>
        <div v-if="panel === group.key" class="picker-opts" :class="{ 'skill-choices': group.key === 'mainSkill' }">
          <button type="button" :class="{ on: !draft[group.key].length }" @click="draft[group.key] = []">{{ t('全部') }}</button>
          <button v-for="item in group.items" :key="item.id" type="button" :class="{ on: draft[group.key].includes(item.id) }"
            @click="toggleChoice(draft[group.key], item.id, group.items.map(option => option.id))">
            <BerryIcon v-if="group.key === 'berryType'" :name="item.name" small />
            <MainSkillIcon v-else :id="Number(item.id)" decorative />
            <span class="option-label">{{ gameText(item.label) }}</span>
          </button>
        </div>
      </div>
      <div class="filter-row">
        <strong>{{ t('食材') }}</strong>
        <div class="picker-filters">
          <button type="button" :class="{ on: draft.ingredientLock === 'unlocked' }" @click="draft.ingredientLock = 'unlocked'">{{ t('已解锁') }}</button>
          <button type="button" :class="{ on: draft.ingredientLock === 'locked' }" @click="draft.ingredientLock = 'locked'">{{ t('未解锁') }}</button>
        </div>
      </div>
      <div v-if="draft.ingredients.length" class="muted">
        {{ catalog.ingredients.filter(item => draft.ingredients.includes(String(item.id))).map(item => gameText(item.name)).join('、') }}
        <button class="btn ghost" type="button" @click="draft.ingredients = []">{{ t('全部') }}</button>
      </div>
      <div class="picker-opts food-choices">
        <button v-for="item in catalog.ingredients" :key="item.id" type="button" :aria-label="gameText(item.name)"
          :class="{ on: draft.ingredients.includes(String(item.id)) }" @click="toggleChoice(draft.ingredients, String(item.id), ingredientIds)">
          <IngredientIcon :id="item.id" :name="item.name" />
        </button>
      </div>
      <button class="filter-row" type="button" :aria-expanded="panel === 'sleepTypes'" @click="panel = panel === 'sleepTypes' ? undefined : 'sleepTypes'">
        <span>{{ t('睡眠') }}</span>
        <BoxFilterSummary :expanded="panel === 'sleepTypes'" :labels="sleepLabels" />
      </button>
      <div v-if="panel === 'sleepTypes'" class="picker-opts">
        <button type="button" :class="{ on: !draft.sleepTypes.length }" @click="draft.sleepTypes = []">{{ t('全部') }}</button>
        <button v-for="id in SLEEP_TYPE_IDS" :key="id" type="button" :class="{ on: draft.sleepTypes.includes(id) }" @click="toggleChoice(draft.sleepTypes, id, SLEEP_TYPE_IDS)">{{ gameText(SLEEP_TYPE_LABELS[id]) }}</button>
      </div>
      <button class="filter-row" type="button" :aria-expanded="panel === 'subskills'" @click="panel = panel === 'subskills' ? undefined : 'subskills'">
        <span>{{ t('副技能') }}</span>
        <span v-if="panel === 'subskills'" class="filter-collapse" aria-hidden="true">︿</span>
        <span v-else class="filter-choice">{{ draft.subskills.length || t('全部') }} ﹀</span>
      </button>
      <div v-if="panel === 'subskills'" class="stack">
        <div class="picker-filters">
          <button type="button" :class="{ on: draft.subskillCombine === 'and' }" @click="draft.subskillCombine = 'and'">{{ t('并且') }}</button>
          <button type="button" :class="{ on: draft.subskillCombine === 'or' }" @click="draft.subskillCombine = 'or'">{{ t('或者') }}</button>
          <button type="button" :class="{ on: draft.subskillLock === 'unlocked' }" @click="draft.subskillLock = 'unlocked'">{{ t('已解锁') }}</button>
          <button type="button" :class="{ on: draft.subskillLock === 'locked' }" @click="draft.subskillLock = 'locked'">{{ t('未解锁') }}</button>
        </div>
        <div class="picker-opts">
          <button type="button" :class="{ on: !draft.subskills.length }" @click="draft.subskills = []">{{ t('全部') }}</button>
          <button v-for="item in catalog.subskills" :key="item.id" type="button" :class="{ on: draft.subskills.includes(item.id) }" @click="toggleChoice(draft.subskills, item.id, subskillIds)">
            <SubskillIcon :id="item.id" decorative /><span class="option-label">{{ gameText(item.name) }}</span>
          </button>
        </div>
      </div>
    </div>
    <template #footer>
      <div class="filter-actions">
      <button class="btn ghost" type="button" @click="reset">{{ t('重置') }}</button>
      <button class="btn sage" type="button" style="flex:1" @click="emit('apply', draft)">{{ t('查看 {count} 只', { count: String(count) }) }}</button>
      </div>
    </template>
  </Dialog>
</template>

<style scoped>
.filter-actions { display:flex; width:100%; gap:10px; }
.filter-actions .btn { width:auto; }
.box-filters { --filter-columns: minmax(0, 1fr) minmax(0, 2fr); }
.box-filters .filter-row { display:grid; grid-template-columns:var(--filter-columns); width:100%; min-width:0; align-items:center; gap:12px; overflow-wrap:anywhere; padding:6px 0; min-height:48px; border:0; border-top:1px solid var(--line); border-radius:0; background:none; color:var(--text); text-align:left; }
.box-filters .filter-row > * { min-width:0; }
.filter-choice { padding:9px; border:1px solid var(--line); border-radius:10px; background:var(--card); }
.filter-collapse { text-align:right; padding-right:10px; color:var(--muted); }
.box-filters .picker-opts { padding:6px 0 12px; }
.box-filters .skill-choices { grid-template-columns:repeat(auto-fit, minmax(min(100%, 140px), 1fr)); }
.box-filters .food-choices { grid-template-columns:repeat(auto-fit, minmax(42px, 1fr)); }
.box-filters .food-choices button { min-height:42px; justify-content:center; padding:4px; border-radius:10px; }
</style>
