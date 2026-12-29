<script setup lang="ts">
import { computed } from 'vue'
import { t as translateUi, gameText } from '../../ui/i18n'
import { INGREDIENTS, RECIPES } from '../../calc/data'
import { fixedIngredientProducers, productionRibbonHours } from '../../calc/precomputedProduction'
import { compareRecipeEnergyDescending } from '../../calc/recipes'
import DataRow from '../shared/DataRow.vue'
import IngredientIcon from '../shared/IngredientIcon.vue'
import MealIcon from '../shared/MealIcon.vue'
import PokeSprite from '../shared/PokeSprite.vue'
const props = defineProps<{ i: (typeof INGREDIENTS)[number]; showTitle?: boolean }>()
const producers = computed(() => fixedIngredientProducers(props.i.id))
function usesOf(id: number) {
  return RECIPES.filter((r) => !r.mix && r.ingredients.some((ing) => ing.id === id)).sort((a, b) => compareRecipeEnergyDescending(a, b)).map((r) => ({
    name: r.name,
    count: r.ingredients.find((ing) => ing.id === id)?.count ?? 0,
    pot: r.pot,
  }))
}
const uses = computed(() => usesOf(props.i.id))
</script>

<template>
  <div class="stack">
    <div v-if="showTitle" class="row ingredient-detail-title">
      <IngredientIcon :id="i.id" :name="i.name" />
      <div><h3>{{ gameText(i.name) }}</h3><span class="muted">{{ translateUi('能量 {arg1} · 梦碎 {arg2}', { arg1: String(i.energy), arg2: String(i.shards) }) }}</span></div>
    </div>
        <p class="muted">{{ translateUi("日产量 Top3") }}</p>
        <p v-for="(p, index) in producers" :key="p.id" class="ing-top-line">
          <PokeSprite :id="p.id" :name="p.name" :ribbon-hours="productionRibbonHours(p.id)" />
          <span>{{ index + 1 }}. {{ gameText(p.name) }} · {{ p.total.toFixed(2) }} {{ translateUi("个/日") }}</span>
        </p>
        <p v-if="!producers.length" class="muted">{{ translateUi("没有宝可梦能产出这个食材。") }}</p>
        <DataRow
          v-for="r in uses"
          :key="r.name"
          :title="gameText(r.name)"
          :subtitle="translateUi('用量 {arg1} · 锅 {arg2}', { arg1: String(r.count), arg2: String(r.pot) })"
        >
          <template #lead>
            <MealIcon :name="r.name" />
          </template>
          <template #trail><span /></template>
        </DataRow>
        <p v-if="!uses.length" class="muted">{{ translateUi("没有收录使用该食材的食谱。") }}</p>
      </div>
</template>
<style scoped>
.ingredient-detail-title { align-items: center; }
</style>
