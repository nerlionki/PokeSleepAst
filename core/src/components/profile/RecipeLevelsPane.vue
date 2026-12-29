<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue'
import { recipeLevelOf, RECIPE_LEVEL_MAX } from '../../calc/cook'
import { RECIPE_CATALOG, recipeDisplayLevelKey } from '../../calc/recipeCatalog'
import { compareRecipeEnergyDescending } from '../../calc/recipes'
import { INPUT_RANGES } from '../../calc/inputRanges'
import { useSettingsStore } from '../../stores/settings'
import type { MealCategorySelection } from '../../types'
import { gameText, t } from '../../ui/i18n'
import { v6CardGridVariables } from '../../ui/responsive'
import { useContainerWidth } from '#platform/containerWidth'
import RecipeCategoryTabs from '../data/RecipeCategoryTabs.vue'
import MealIcon from '../shared/MealIcon.vue'
import LevelSelector from '../shared/LevelSelector.vue'

const store = useSettingsStore()
const category = shallowRef<MealCategorySelection>('all')
const levelMin = INPUT_RANGES.SettingsPanel.recipeLevelOf_settings_r_name.min
const recipes = computed(() => RECIPE_CATALOG
  .filter(recipe => !recipe.mix && (category.value === 'all' || recipe.category === category.value))
  .sort(compareRecipeEnergyDescending)
  .map(recipe => ({ ...recipe, levelKey: recipeDisplayLevelKey(recipe) })))

const { containerId, width, refresh } = useContainerWidth()
const cardStyle = computed(() => width.value > 0 ? v6CardGridVariables(width.value, 320) : undefined)
watch(category, () => { void refresh() }, { flush: 'post' })
</script>

<template>
  <section class="v6-section-stack recipe-level-pane">
    <RecipeCategoryTabs v-model="category" />
    <p class="muted">{{ t('未单独设置的食谱跟随全局食谱等级。') }}</p>
    <div v-for="(level, key) in store.settings.unresolvedRecipeLevels" :key="key" class="card row">
      <span class="amber">{{ key }} · Lv.{{ level }} · {{ t('旧食谱等级未匹配或冲突') }}</span>
      <button type="button" class="btn ghost" @click="store.removeUnresolvedRecipeLevel(key)">{{ t('删除') }}</button>
    </div>
    <div :id="containerId" class="v6-card-grid recipe-level-cards" :style="cardStyle">
      <section v-for="recipe in recipes" :key="recipe.id > 0 ? recipe.id : recipe.announcementKey" class="card stack recipe-level-card">
        <div class="recipe-level-title">
          <MealIcon :name="recipe.name" :id="recipe.id" />
          <strong>{{ gameText(recipe.name) }}</strong>
        </div>
        <LevelSelector
          v-if="recipe.levelKey != null"
          :label="t('食谱等级')"
          :model-value="recipeLevelOf(store.settings, recipe.levelKey)"
          :min="levelMin"
          :max="RECIPE_LEVEL_MAX"
          @update:model-value="store.setRecipeLevel(recipe.id, $event)"
        />
        <span v-else class="muted">{{ t('食谱等级') }} —</span>
        <button
          v-if="recipe.levelKey != null && store.settings.recipeLevels[recipe.levelKey] != null"
          type="button"
          class="btn ghost recipe-level-reset"
          @click="store.clearRecipeLevel(recipe.id)"
        >{{ t('跟随全局设置') }}</button>
      </section>
    </div>
  </section>
</template>

<style scoped>
.recipe-level-cards { --v6-card-min-width: 320px; }
.recipe-level-card { min-width: 0; width: 100%; }
.recipe-level-title { display: flex; align-items: center; min-width: 0; gap: 8px; }
.recipe-level-title > strong { min-width: 0; overflow-wrap: anywhere; }
.recipe-level-reset { justify-self: start; font-size: var(--font-12); }
</style>
