<script setup lang="ts">
import { t as translateUi, gameText } from '../../ui/i18n'
import { INPUT_RANGES } from '../../calc/inputRanges'
import { computed } from 'vue'
import { POKEDEX } from '../../calc/data'
import { isFinalEvolution } from '../../calc/evolution'
import { ingredientColumns } from '../../calc/ingredients'
const INPUT_LIMITS = INPUT_RANGES.RecipeSheet

  import type { RecipeDisplayRow } from '../../calc/recipeCatalog';
  import { RECIPE_LEVEL_MAX } from '../../calc/cook';
  import {
    MEAL_CATEGORIES,
    RECIPE_LEVELS,
    bonusLabel,
    dishEnergy
  } from '../../calc/recipes';
  import LevelSelector from '../shared/LevelSelector.vue';
  import IngredientIcon from '../shared/IngredientIcon.vue';
  import MealIcon from '../shared/MealIcon.vue';
  import PokeSprite from '../shared/PokeSprite.vue';

  const props = defineProps<{
    recipe: RecipeDisplayRow;
    level?: number;
    editableLevel?: boolean;
    showTitle?: boolean;
  }>();

  const suppliers = computed(() => {
    const ingredients = new Set(props.recipe.ingredients.map(ingredient => ingredient.id))
    const byIngredient = new Map<number, typeof POKEDEX>()
    for (const pokemon of POKEDEX) {
      if (pokemon.specialty !== '食材型' || !isFinalEvolution(pokemon.id)) continue
      const drops = ingredientColumns(pokemon.ingredients).slice(0, 2).flat()
      for (const id of new Set(drops.filter(drop => drop.amount > 0 && ingredients.has(drop.id)).map(drop => drop.id))) {
        if (!byIngredient.has(id)) byIngredient.set(id, [])
        byIngredient.get(id)!.push(pokemon)
      }
    }
    return byIngredient
  });

  const emit = defineEmits<{ 'update:level': [level: number] }>();

  function categoryLabel(id: string) {
    return MEAL_CATEGORIES.find(c => c.id === id)?.label ?? id;
  }
</script>

<template>
  <div class="stack">
    <h3 v-if="showTitle">{{ gameText(recipe.name) }}</h3>
    <div class="row">
      <MealIcon :name="recipe.name" :id="recipe.id" />
      <div>
        <p>
          {{ translateUi(categoryLabel(recipe.category)) }} {{ translateUi("· 锅") }} {{ recipe.pot > 0 ? recipe.pot : recipe.mix ? translateUi('不限') : translateUi('还未公布') }}
        </p>
        <p class="muted">
          {{ recipe.bonus == null ? translateUi("还未公布") : bonusLabel(recipe.bonus) }}
        </p>
      </div>
    </div>
    <div class="recipe-detail-metrics">
      <div><span>{{ translateUi('基础能量') }}</span><strong>{{ recipe.baseEnergy == null ? translateUi('还未公布') : recipe.baseEnergy.toLocaleString('zh-CN') }}</strong></div>
      <div><span>{{ translateUi('锅容量') }}</span><strong>{{ recipe.pot > 0 ? recipe.pot : recipe.mix ? translateUi('不限') : translateUi('还未公布') }}</strong></div>
      <div><span>{{ translateUi('能量倍率') }}</span><strong>{{ recipe.bonus == null ? translateUi('还未公布') : bonusLabel(recipe.bonus) }}</strong></div>
    </div>
    <p v-if="recipe.nameUnannounced" class="muted">{{ translateUi("食谱名称还未公布") }}</p>
    <div v-if="recipe.ingredients.length" class="stack">
      <div v-for="ing in recipe.ingredients" :key="ing.name" class="stack">
        <div class="row recipe-ingredient">
          <IngredientIcon :id="ing.id" :name="ing.name" />
          <span>{{ gameText(ing.name) }} × {{ ing.count ?? translateUi("还未公布") }}</span>
        </div>
        <div v-if="suppliers.get(ing.id)?.length" class="recipe-suppliers">
          <PokeSprite v-for="pokemon in suppliers.get(ing.id)" :key="pokemon.id" class="recipe-supplier"
            :id="pokemon.id" :name="gameText(pokemon.name)" />
        </div>
      </div>
    </div>
    <p v-else class="muted">{{ translateUi("拌拌食谱，用当餐剩下的食材。") }}</p>
    <LevelSelector
      v-if="editableLevel && !recipe.mix"
      :label="translateUi('食谱等级（同步全局设置）')"
      :model-value="level ?? INPUT_LIMITS.level.min"
      :min="INPUT_LIMITS.level.min"
      :max="RECIPE_LEVEL_MAX"
      :step="INPUT_LIMITS.level.step"
      @update:model-value="emit('update:level', $event)"
    />
    <div class="energy-table">
      <div
        v-for="lv in RECIPE_LEVELS"
        :key="lv"
        class="energy-row"
        :class="{ on: lv === level }"
      >
        <span>Lv.{{ lv }}</span>
        <strong>{{
          recipe.baseEnergy == null
            ? translateUi("还未公布")
            : dishEnergy(recipe.baseEnergy, lv).toLocaleString('zh-CN')
        }}</strong>
      </div>
    </div>
  </div>
</template>

<style scoped>
.recipe-ingredient { align-items: center; }
.recipe-suppliers { display: flex; flex-wrap: wrap; gap: 4px 6px; }
.recipe-supplier.sprite { width: 38px; height: 38px; }
.recipe-detail-metrics { display: flex; flex-wrap: wrap; gap: 8px; }
.recipe-detail-metrics > div { flex: 1 1 76px; min-width: 0; max-width: 100%; display: grid; gap: 4px; padding: 8px; background: var(--ink-2); border-radius: 10px; text-align: center; overflow-wrap: anywhere; }
.recipe-detail-metrics span { color: var(--muted); font-size: var(--font-12); }
.recipe-detail-metrics strong { font-variant-numeric: tabular-nums; }
</style>
