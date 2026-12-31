<script setup lang="ts">
import Dialog from '#platform/Dialog.vue'
import DialogScroll from '#platform/DialogScroll.vue'
import { gameText, t as translateUi } from '../../ui/i18n'


import { INGREDIENT_CATALOG, ingredientBaseEnergy } from '../../calc/ingredientCatalog'
import { RECIPE_CATALOG, recipeDisplayLevelKey, type RecipeDisplayRow } from '../../calc/recipeCatalog'
import { recipeLevelOf } from '../../calc/cook'
import { useSettingsStore } from '../../stores/settings'
import clientDefaults from '../../data/client-defaults.resource'

import { computed, ref, shallowRef, watch } from 'vue'
import type { MealCategorySelection } from '../../types'
import { textHit } from '../../calc/text'
import { toggleChoice } from '../../calc/multiChoice'
import IngredientIcon from '../shared/IngredientIcon.vue'
import RecipeCard from './RecipeCard.vue'
import RecipeCategoryTabs from './RecipeCategoryTabs.vue'
import RecipeSheet from './RecipeSheet.vue'
import RecipeDetails from './RecipeDetails.vue'
import RecipeRow from './RecipeRow.vue'
import { useDataPaneLayout } from '../../composables/useDataPaneLayout'
const { containerId, wide, layoutStyle } = useDataPaneLayout()
const components_data_RecipePane_config_clientDefaults = clientDefaults.modules.components_data_RecipePane


const ingredientOptions = INGREDIENT_CATALOG
const store = useSettingsStore()
const props = defineProps<{ q?: string; selectable?: boolean; selectedId?: number; disabled?: boolean }>()
const emit = defineEmits<{ pick: [id: number] }>()
const query = shallowRef('')
const pageSize = 8
const visibleCount = shallowRef(pageSize)
const ingredients = ref<string[]>([])
const tools = shallowRef<'filter' | 'sort' | null>(null)
const draft = ref<string[]>([])
const category = shallowRef<MealCategorySelection>((components_data_RecipePane_config_clientDefaults.categoryViewInitial ?? 'all') as MealCategorySelection)
const sort = shallowRef<'energy' | 'pot'>('energy')
const ascending = shallowRef(false)
const draftSort = shallowRef(sort.value)
const draftAscending = shallowRef(false)
function editSort() {
  draftSort.value = sort.value
  draftAscending.value = ascending.value
  tools.value = 'sort'
}
function applySort() {
  sort.value = draftSort.value
  ascending.value = draftAscending.value
  tools.value = null
}
const opened = shallowRef<RecipeDisplayRow | null>((components_data_RecipePane_config_clientDefaults["openedInitial"] as unknown as RecipeDisplayRow | null))

const list = computed(() => {
  const rows = RECIPE_CATALOG.filter((r) => {
    if (props.selectable && (r.mix || r.announcementKey || !r.ingredients.length)) return false
    if (category.value !== 'all' && r.category !== category.value) return false
    const search = props.selectable ? query.value : props.q ?? ''
    const matchesQuery = [r.name, ...r.ingredients.map(ingredient => ingredient.name)]
      .some(name => textHit(name, search) || textHit(gameText(name), search))
    return matchesQuery && (!ingredients.value.length || r.ingredients.some(ingredient =>
      ingredients.value.includes(ingredient.filterKey ?? String(ingredient.id))))
  })
  return rows.sort((a, b) => {
    const left = sort.value === 'pot' ? a.pot : a.baseEnergy
    const right = sort.value === 'pot' ? b.pot : b.baseEnergy
    if (left == null || right == null) return left == null ? (right == null ? a.name.localeCompare(b.name, 'zh-CN') : 1) : -1
    const difference = left - right
    return difference * (ascending.value ? 1 : -1)
      || (sort.value === 'pot' ? (b.baseEnergy ?? -1) - (a.baseEnergy ?? -1) : a.pot - b.pot)
      || a.name.localeCompare(b.name, 'zh-CN')
  })
})
watch(list, () => { visibleCount.value = pageSize })
const shown = computed(() => list.value.slice(0, visibleCount.value))
const preview = computed(() => shown.value.find(row => row === opened.value) ?? shown.value[0])
function editIngredients() {
  draft.value = [...ingredients.value]
  tools.value = 'filter'
}
function applyIngredients() {
  ingredients.value = draft.value
  tools.value = null
}
function open(recipe: RecipeDisplayRow) {
  if (props.selectable) {
    if (!props.disabled) emit('pick', recipe.id)
  } else opened.value = recipe
}

function levelOf(recipe: RecipeDisplayRow) {
  const key = recipeDisplayLevelKey(recipe)
  return key == null ? undefined : recipeLevelOf(store.settings, key)
}
</script>

<template>
  <div :id="containerId" :style="layoutStyle" :class="selectable ? 'stack' : 'v6-responsive-split'">
    <div class="stack" :class="{ 'v6-pane-main': !selectable }">
    <input v-if="selectable" v-model="query" class="picker-search" :aria-label="translateUi('搜索食谱或食材')" :placeholder="translateUi('搜索食谱或食材')">
    <RecipeCategoryTabs v-model="category" />
    <div class="v6-toolbar">
      <span class="muted recipe-count">{{ list.length }} {{ translateUi("道") }}</span>
      <button type="button" class="btn ghost" @click="editIngredients">{{ translateUi('筛选') }}{{ ingredients.length ? ' · ' + ingredients.length : '' }}</button>
      <button type="button" class="btn ghost" @click="editSort">{{ translateUi('排序') }} · {{ translateUi(sort === 'pot' ? '锅容量' : '基础能量') }} {{ ascending ? '↑' : '↓' }}</button>
    </div>
    <Dialog v-if="tools === 'filter'" :title="translateUi('筛选')" @close="tools = null">
      <p class="muted">{{ translateUi("包含任一所选食材") }} · {{ translateUi('单份基础能量') }}</p>
      <div class="picker-opts recipe-filter-options">
        <button type="button" :class="{ on: !draft.length }" @click="draft = []">{{ translateUi("全部") }}</button>
        <button v-for="ingredient in ingredientOptions" :key="ingredient.key" type="button" :class="{ on: draft.includes(ingredient.key) }" :aria-pressed="draft.includes(ingredient.key)" @click="toggleChoice(draft, ingredient.key, ingredientOptions.map(item => item.key))"><IngredientIcon :id="ingredient.imageId" :name="ingredient.name" small /><span>{{ gameText(ingredient.name) }} · {{ ingredientBaseEnergy(ingredient.key) ?? '？' }}</span></button>
      </div>
      <template #footer>
        <button type="button" class="btn ghost" @click="draft = []">{{ translateUi('重置') }}</button>
        <button type="button" class="btn sage" @click="applyIngredients">{{ translateUi('完成') }}</button>
      </template>
    </Dialog>
    <Dialog v-if="tools === 'sort'" :title="translateUi('排序')" @close="tools = null">
      <div class="seg">
        <button type="button" :class="{ on: draftSort === 'energy' }" @click="draftSort = 'energy'">{{ translateUi('基础能量') }}</button>
        <button type="button" :class="{ on: draftSort === 'pot' }" @click="draftSort = 'pot'">{{ translateUi('锅容量') }}</button>
      </div>
      <h4>{{ translateUi('顺序') }}</h4>
      <div class="seg">
        <button type="button" :class="{ on: !draftAscending }" @click="draftAscending = false">{{ translateUi('从高到低') }}</button>
        <button type="button" :class="{ on: draftAscending }" @click="draftAscending = true">{{ translateUi('从低到高') }}</button>
      </div>
      <template #footer><button class="btn sage" type="button" @click="applySort">{{ translateUi('完成') }}</button></template>
    </Dialog>
    <p v-if="!list.length" class="muted">{{ translateUi("暂无符合条件的食谱，可调整食材筛选。") }}</p>
    <div v-if="selectable" class="meal-grid">
      <RecipeCard
        v-for="r in shown"
        :key="r.id > 0 ? r.id : r.announcementKey"
        :recipe="r"
        :level="levelOf(r)"
        :selected="selectable ? selectedId === r.id : undefined"
        :disabled="selectable && disabled"
        @open="open(r)"
      />
    </div>
    <div v-else>
      <RecipeRow v-for="r in shown" :key="r.id > 0 ? r.id : r.announcementKey" :recipe="r" :level="levelOf(r)" :selected="wide && preview === r" @open="open(r)" />
    </div>
    <button v-if="visibleCount < list.length" type="button" class="btn ghost" @click="visibleCount += pageSize">
      {{ translateUi('加载更多食谱') }}
    </button>
    </div>
    <div v-if="!selectable && wide && preview" class="v6-pane-detail card catalog-preview">
      <DialogScroll :key="preview.announcementKey || preview.id">
        <RecipeDetails :recipe="preview" :level="levelOf(preview)" show-title />
      </DialogScroll>
    </div>
    <RecipeSheet v-if="!selectable && !wide && opened" :recipe="opened" :level="levelOf(opened)" @close="opened = null" />
  </div>
</template>

<style scoped>
.recipe-count { flex: none; align-self: center; }
</style>
