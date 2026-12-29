<script setup lang="ts">
import PokemonSpecialtyMark from '../shared/PokemonSpecialtyMark.vue'
import BerryIcon from '../shared/BerryIcon.vue'
import FilterOptionsScroll from '#platform/FilterOptionsScroll.vue'
import { computed, shallowRef, ref, watch } from 'vue'
import { boxLabel, boxMatches, EMPTY_BOX_QUERY, FILTER_CATALOG, filterCount } from '../../calc/boxFilter'
import { selectionList, toggleChoice } from '../../calc/multiChoice'
import { SLEEP_TYPE_IDS, SLEEP_TYPE_LABELS, SPECIALTY_IDS, SPECIALTY_LABELS } from '../../calc/pokemonCategories'
import { textHit } from '../../calc/text'
import type { BoxPokemon } from '../../types'
import { gameText, t } from '../../ui/i18n'

const props = defineProps<{ pokemon: readonly BoxPokemon[] }>()
const emit = defineEmits<{ change: [] }>()

function defaultQuery() {
  return {
    ...EMPTY_BOX_QUERY,
    specialty: [] as string[],
    sleepTypes: [] as string[],
    berryType: selectionList(EMPTY_BOX_QUERY.berryType),
    mainSkill: selectionList(EMPTY_BOX_QUERY.mainSkill),
    ingredients: [] as string[],
    subskills: [] as string[],
  }
}

const query = ref(defaultQuery())
const groups = [
  { key: 'specialty', label: '专长', choices: SPECIALTY_IDS.map(id => ({ id: SPECIALTY_LABELS[id], name: SPECIALTY_LABELS[id] })) },
  { key: 'sleepTypes', label: '睡眠', choices: SLEEP_TYPE_IDS.map(id => ({ id: SLEEP_TYPE_LABELS[id], name: SLEEP_TYPE_LABELS[id] })) },
  { key: 'berryType', label: '树果', choices: FILTER_CATALOG.berries },
  { key: 'mainSkill', label: '主技能', choices: FILTER_CATALOG.skills },
  { key: 'ingredients', label: '食材', choices: FILTER_CATALOG.ingredients },
  { key: 'subskills', label: '副技能', choices: FILTER_CATALOG.subskills },
] as const
const open = shallowRef<(typeof groups)[number]['key']>()
const active = computed(() => groups.find(group => group.key === open.value))
const filtered = computed(() => {
  const current = query.value
  if (!filterCount(current)) return props.pokemon
  return props.pokemon.filter(pokemon => {
    const labelMatches = current.text.trim() && textHit(gameText(boxLabel(pokemon)), current.text)
    return boxMatches(pokemon, labelMatches ? { ...current, text: '' } : current)
  })
})
watch(query, () => emit('change'), { deep: true })

function reset() {
  query.value = defaultQuery()
  open.value = undefined
}
</script>

<template>
  <div v-if="pokemon.length" class="stack box-picker-filter">
    <div class="row box-picker-search">
      <input v-model="query.text" class="picker-search"
        :placeholder="t('搜索昵称、中文、英文或图鉴编号')" :aria-label="t('搜索昵称、中文、英文或图鉴编号')" />
      <button type="button" class="btn ghost" @click="reset">{{ t('重置') }}</button>
    </div>
    <div class="picker-filters">
      <button v-for="group in groups" :key="group.key" type="button" class="filter-tab"
        :aria-label="query[group.key].length ? t(group.label) + ' · ' + t('已选中') + ' ' + query[group.key].length : t(group.label)"
        :class="{ on: open === group.key || query[group.key].length }" :aria-expanded="open === group.key"
        @click="open = open === group.key ? undefined : group.key">
        <span>{{ t(group.label) }}</span>
        <span v-if="query[group.key].length" class="filter-count">{{ query[group.key].length }}</span>
      </button>
    </div>
    <template v-if="active">
      <div v-if="active.key === 'ingredients' || active.key === 'subskills'" class="picker-filters">
        <template v-if="active.key === 'ingredients'">
          <button type="button" :class="{ on: query.ingredientLock === 'unlocked' }" @click="query.ingredientLock = 'unlocked'">{{ t('已解锁') }}</button>
          <button type="button" :class="{ on: query.ingredientLock === 'locked' }" @click="query.ingredientLock = 'locked'">{{ t('未解锁') }}</button>
        </template>
        <template v-else>
          <button type="button" :class="{ on: query.subskillLock === 'unlocked' }" @click="query.subskillLock = 'unlocked'">{{ t('已解锁') }}</button>
          <button type="button" :class="{ on: query.subskillLock === 'locked' }" @click="query.subskillLock = 'locked'">{{ t('未解锁') }}</button>
          <button type="button" :class="{ on: query.subskillCombine === 'and' }" @click="query.subskillCombine = 'and'">{{ t('并且') }}</button>
          <button type="button" :class="{ on: query.subskillCombine === 'or' }" @click="query.subskillCombine = 'or'">{{ t('或者') }}</button>
        </template>
      </div>
      <FilterOptionsScroll :bounded="active.key === 'mainSkill'">
        <div class="picker-opts">
          <button type="button" :class="{ on: !query[active.key].length }" @click="query[active.key] = []">{{ t('全部') }}</button>
          <button v-for="choice in active.choices" :key="choice.id" type="button"
            :class="{ on: query[active.key].includes(String(choice.id)) }"
            @click="toggleChoice(query[active.key], String(choice.id), active.choices.map(item => String(item.id)))">
            <PokemonSpecialtyMark v-if="active.key === 'specialty'" :specialty="choice.name" />
            <BerryIcon v-else-if="active.key === 'berryType'" :name="choice.name" small />
            <span class="option-label">{{ gameText(choice.name) }}</span>
          </button>
        </div>
      </FilterOptionsScroll>
    </template>
    <p v-if="!filtered.length" class="muted" role="status">{{ t('暂无满足条件的宝可梦') }}</p>
  </div>
  <slot :rows="filtered" />
</template>

<style scoped>
.box-picker-search > .picker-search { flex: 1; min-width: 0; margin: 0; }
.box-picker-search > button { flex: none; }
.box-picker-filter .filter-tab { padding-inline:4px; gap:5px; }
.filter-count { display:inline-flex; flex:none; align-items:center; justify-content:center; min-width:18px; height:18px; padding:0 4px; box-sizing:border-box; border-radius:999px; background:var(--on-accent); color:var(--amber); font-size:var(--font-11); font-weight:700; line-height:1; }
</style>
