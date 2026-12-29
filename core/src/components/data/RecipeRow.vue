<script setup lang="ts">
import { t as translateUi, gameText } from '../../ui/i18n'
import { bonusLabel, dishEnergy } from '../../calc/recipes'
import type { RecipeDisplayRow } from '../../calc/recipeCatalog'
import { RECIPE_LEVEL_MAX } from '../../calc/cook'
import MealIcon from '../shared/MealIcon.vue'
defineProps<{ recipe: RecipeDisplayRow; level?: number; selected?: boolean }>()
defineEmits<{ open: [] }>()
</script>

<template>
  <button type="button" class="recipe-list-row" :class="{ 'recipe-list-selected': selected }" :aria-pressed="selected" @click="$emit('open')">
    <MealIcon :name="recipe.name" :id="recipe.id" />
    <span class="recipe-list-copy">
      <strong>{{ gameText(recipe.name) }}</strong>
      <small class="muted">{{ translateUi('锅') }} {{ recipe.pot > 0 ? recipe.pot : recipe.mix ? translateUi('不限') : translateUi('还未公布') }} · {{ recipe.bonus == null ? translateUi('还未公布') : bonusLabel(recipe.bonus) }}<template v-if="level != null"> · Lv.{{ level }}</template></small>
    </span>
    <span class="recipe-list-energy">
      <strong>{{ recipe.baseEnergy == null ? translateUi('还未公布') : recipe.baseEnergy.toLocaleString('zh-CN') }}</strong>
      <small v-if="recipe.baseEnergy != null && level !== 1" class="muted">
        <template v-if="level == null">{{ translateUi('满级（Lv.') }}{{ RECIPE_LEVEL_MAX }}）</template>
        <template v-else>Lv.{{ level }}</template> {{ dishEnergy(recipe.baseEnergy, level ?? RECIPE_LEVEL_MAX).toLocaleString('zh-CN') }}
      </small>
    </span>
  </button>
</template>

<style scoped>
.recipe-list-row { display: flex; align-items: center; gap: 8px; width: 100%; min-width: 0; min-height: 56px; padding: 10px 2px; text-align: left; background: transparent; color: var(--text); border: 0; border-bottom: 1px solid var(--line); border-radius: 0; }
.recipe-list-selected { color: var(--amber); }
.recipe-list-copy { flex: 1 1 120px; min-width: 0; display: grid; gap: 4px; overflow-wrap: anywhere; }
.recipe-list-energy { flex: 0 1 124px; min-width: 0; display: grid; gap: 4px; overflow-wrap: anywhere; text-align: right; font-variant-numeric: tabular-nums; }
.recipe-list-copy small, .recipe-list-energy small { font-size: var(--font-12); }
</style>
