<script setup lang="ts">
import { ingredientBaseEnergy } from '../../calc/ingredientCatalog'
import { t as translateUi, gameText } from '../../ui/i18n'

  import { bonusLabel, dishEnergy } from '../../calc/recipes';
  import type { RecipeDisplayRow } from '../../calc/recipeCatalog';
  import { RECIPE_LEVEL_MAX } from '../../calc/cook';
  import IngredientIcon from '../shared/IngredientIcon.vue';
  import MealIcon from '../shared/MealIcon.vue';

  withDefaults(defineProps<{
    recipe: RecipeDisplayRow;
    level?: number;
    selected?: boolean;
    disabled?: boolean;
  }>(), { selected: undefined });

  defineEmits<{ open: [] }>();
</script>

<template>
  <button type="button" class="meal-card" :class="{ 'recipe-selected': selected }" :aria-pressed="selected" :disabled="disabled" @click="$emit('open')">
    <span class="meal-card-head">
      <strong>{{ gameText(recipe.name) }}</strong>
      <MealIcon :name="recipe.name" :id="recipe.id" />
    </span>
    <span class="meal-card-meta">{{
      recipe.bonus == null ? translateUi("还未公布") : bonusLabel(recipe.bonus)
    }}</span>
    <span class="meal-card-energy">
      <template v-if="recipe.baseEnergy == null">{{ translateUi("还未公布") }}</template>
      <template v-else-if="level == null">
        {{ translateUi("满级（Lv.") }}{{ RECIPE_LEVEL_MAX }}）{{
          dishEnergy(recipe.baseEnergy, RECIPE_LEVEL_MAX).toLocaleString(
            'zh-CN'
          )
        }}
      </template>
      <template v-else>
        {{ recipe.baseEnergy.toLocaleString('zh-CN') }}
        <template v-if="level > 1">
          →
          {{
            dishEnergy(recipe.baseEnergy, level).toLocaleString('zh-CN')
          }}</template
        >
        @ Lv.{{ level }}
      </template>
    </span>
    <span class="meal-card-ings">
      <em class="pot-badge">{{ recipe.pot }}</em>
      <span v-for="ing in recipe.ingredients" :key="ing.name" class="meal-ing">
        <IngredientIcon :id="ing.id" :name="ing.name" small />
        <i>×{{ ing.count ?? translateUi("还未公布") }}</i>
        <small class="muted" :aria-label="translateUi('单份基础能量')">({{ ingredientBaseEnergy(ing.filterKey ?? String(ing.id)) ?? '？' }})</small>
      </span>
      <span v-if="!recipe.ingredients.length" class="muted">{{ translateUi("剩余食材") }}</span>
    </span>
  </button>
</template>

<style scoped>
.recipe-selected { border-color: var(--sage); }
</style>
