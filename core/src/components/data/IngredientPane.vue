<script setup lang="ts">
import DialogScroll from '#platform/DialogScroll.vue'
import { t as translateUi, gameText } from '../../ui/i18n'
import { ANNOUNCED } from '../../calc/announcedContent'
import clientDefaults from '../../data/client-defaults.resource'

import { computed, shallowRef } from 'vue'
import { INGREDIENTS } from '../../calc/data'
import { fixedIngredientProducers, productionRibbonHours } from '../../calc/precomputedProduction'
import { textHit } from '../../calc/text'
import DataRow from '../shared/DataRow.vue'
import IngredientIcon from '../shared/IngredientIcon.vue'
import PokeSprite from '../shared/PokeSprite.vue'
import IngredientDetails from './IngredientDetails.vue'
import { useDataPaneLayout } from '../../composables/useDataPaneLayout'
const { containerId, wide, layoutStyle } = useDataPaneLayout()
const components_data_IngredientPane_config_clientDefaults = clientDefaults.modules.components_data_IngredientPane


const props = defineProps<{ q: string }>()
const openId = shallowRef(components_data_IngredientPane_config_clientDefaults["openIdInitial"])

const list = computed(() => INGREDIENTS.filter((i) => textHit(i.name, props.q) || textHit(gameText(i.name), props.q)))

const announced = computed(() => ANNOUNCED.ingredients.filter(i => !INGREDIENTS.some(known => known.name === i.name) && (textHit(i.name, props.q) || textHit(gameText(i.name), props.q))))
const top = fixedIngredientProducers

const preview = computed(() => list.value.find(item => item.id === openId.value) ?? list.value[0])

function toggle(id: number) {
  openId.value = !wide.value && openId.value === id ? 0 : id
}
</script>

<template>
  <div :id="containerId" :style="layoutStyle" class="v6-responsive-split">
    <div class="v6-pane-main">
    <article v-for="i in announced" :key="i.key" class="acc">
      <DataRow :title="gameText(i.name)" :subtitle="i.baseEnergy == null && i.shards == null ? translateUi('能量与详情还未公布') : translateUi('能量 {arg1} · 梦碎 {arg2}', { arg1: String(i.baseEnergy ?? '？'), arg2: String(i.shards ?? '？') })">
        <template #lead><IngredientIcon v-if="i.imageId != null" :id="i.imageId" :name="i.name" /></template>
        <template #trail><span /></template>
      </DataRow>
    </article>
    <article v-for="i in list" :key="i.id" class="acc">
      <DataRow
        :title="gameText(i.name)"
        :subtitle="translateUi('能量 {arg1} · 梦碎 {arg2}', { arg1: String(i.energy), arg2: String(i.shards) })"
        :aria-pressed="wide ? preview?.id === i.id : openId === i.id"
        :class="{ 'data-pane-selected': wide && preview?.id === i.id }"
        @click="toggle(i.id)"
      >
        <template #lead>
          <IngredientIcon :id="i.id" :name="i.name" />
        </template>
        <template #trail>
          <span class="ing-tops" :title="top(i.id).map((p) => p.name).join('、')">
            <PokeSprite v-for="p in top(i.id)" :key="p.id" :id="p.id" :name="p.name" :ribbon-hours="productionRibbonHours(p.id)" />
          </span>
        </template>
      </DataRow>
      <IngredientDetails v-if="!wide && openId === i.id" class="acc-body plain" :i="i" />
    </article>
    </div>
    <div v-if="wide && preview" class="v6-pane-detail card catalog-preview">
      <DialogScroll :key="preview.id">
        <IngredientDetails :i="preview" show-title />
      </DialogScroll>
    </div>
  </div>
</template>
<style scoped>
.data-pane-selected { color: var(--amber); background: rgba(var(--amber-rgb), .08); }
.ing-tops { flex-wrap: wrap; justify-content: flex-end; max-width: 100px; }
</style>
