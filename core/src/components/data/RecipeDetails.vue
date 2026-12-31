<script setup lang="ts">
import { ingredientBaseEnergy } from '../../calc/ingredientCatalog'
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

  const ingredientEnergy = computed(() => {
    const { ingredients, mix, pot } = props.recipe
    if (mix || !ingredients.length || pot <= 0) return null
    const colors = ['#49b991', '#efa654', '#8985e6', '#e47592', '#53b7df', '#b3bb63']
    const parts: { id: number; name: string; value: number; color: string }[] = []
    let count = 0
    for (const [index, ingredient] of ingredients.entries()) {
      const energy = ingredientBaseEnergy(ingredient.filterKey ?? String(ingredient.id))
      if (ingredient.count == null || ingredient.count <= 0 || !Number.isFinite(ingredient.count)
        || energy == null || energy <= 0 || !Number.isFinite(energy)) return null
      count += ingredient.count
      parts.push({ id: ingredient.id, name: ingredient.name, value: ingredient.count * energy, color: colors[index % colors.length]! })
    }
    // Don't display a misleading distribution for partially announced recipes.
    if (count !== pot) return null
    const total = parts.reduce((sum, part) => sum + part.value, 0)
    if (!Number.isFinite(total) || total <= 0) return null
    let edge = 0
    const stops: string[] = []
    const slices = parts.map((part, index) => {
      const percent = part.value / total * 100
      const start = edge
      edge = index === parts.length - 1 ? 100 : edge + percent
      stops.push(part.color + ' ' + start + '%', part.color + ' ' + edge + '%')
      return { ...part, percent: percent.toFixed(1) }
    })
    return { slices, background: 'conic-gradient(' + stops.join(', ') + ')' }
  })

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
    <div v-if="ingredientEnergy" class="stack">
      <h4>{{ translateUi('食材能量') }}</h4>
      <div class="recipe-energy-chart">
        <div class="recipe-energy-pie" :style="{ background: ingredientEnergy.background }" aria-hidden="true" />
        <div class="recipe-energy-legend">
          <div v-for="slice in ingredientEnergy.slices" :key="slice.id" class="recipe-energy-slice">
            <div class="recipe-energy-dot" :style="{ backgroundColor: slice.color }" />
            <IngredientIcon :id="slice.id" :name="slice.name" small />
            <div class="recipe-energy-label">
              <div>{{ gameText(slice.name) }}</div>
              <strong>{{ slice.value.toLocaleString('zh-CN') }}</strong> · {{ slice.percent }}%
            </div>
          </div>
        </div>
      </div>
    </div>
    <p v-if="recipe.nameUnannounced" class="muted">{{ translateUi("食谱名称还未公布") }}</p>
    <div v-if="recipe.ingredients.length" class="stack">
      <div v-for="ing in recipe.ingredients" :key="ing.name" class="stack">
        <div class="row recipe-ingredient">
          <IngredientIcon :id="ing.id" :name="ing.name" />
          <span>{{ gameText(ing.name) }} × {{ ing.count ?? translateUi("还未公布") }}</span>
          <span class="recipe-unit-energy">{{ translateUi('单份基础能量') }} <b>{{ ingredientBaseEnergy(ing.filterKey ?? String(ing.id)) ?? '？' }}</b></span>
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
.recipe-energy-chart { display: flex; align-items: center; justify-content: space-evenly; flex-wrap: wrap; gap: 12px; }
.recipe-energy-pie { width: 128px; height: 128px; max-width: 100%; border-radius: 50%; flex: none; }
.recipe-energy-legend { display: grid; flex: 1 1 150px; min-width: 0; max-width: 100%; gap: 8px; font-size: var(--font-13); }
.recipe-energy-slice { display: flex; align-items: center; gap: 6px; }
.recipe-energy-dot { width: 10px; height: 10px; border-radius: 50%; flex: none; }
.recipe-energy-label { min-width: 0; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.recipe-ingredient { align-items:center; flex-wrap:wrap; gap:6px; }
.recipe-unit-energy { margin-left:auto; font-size:var(--font-12); color:var(--muted); }
.recipe-unit-energy b { font-size:var(--font-14); color:var(--sage); font-variant-numeric:tabular-nums; }
.recipe-suppliers { display: flex; flex-wrap: wrap; gap: 4px 6px; }
.recipe-supplier.sprite { width: 38px; height: 38px; }
.recipe-detail-metrics { display: flex; flex-wrap: wrap; gap: 8px; }
.recipe-detail-metrics > div { flex: 1 1 76px; min-width: 0; max-width: 100%; display: grid; justify-items: center; gap: 4px; padding: 8px; background: var(--ink-2); border-radius: 10px; text-align: left; overflow-wrap: anywhere; }
.recipe-detail-metrics span { color: var(--muted); font-size: var(--font-12); }
.recipe-detail-metrics strong { font-variant-numeric: tabular-nums; }
</style>
