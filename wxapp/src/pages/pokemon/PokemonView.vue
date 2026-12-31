<script setup lang="ts">
import { featureComponent } from '#platform/resourcePage'
import { useFeaturesStore } from '../../../../core/src/stores/features'
import { useTabSwipe } from '#platform/tabSwipe'
import { taskNavigationLocked } from '../../../../core/src/composables/taskNavigationLock'
import { useRoute } from 'vue-router'
import BoxPane from './BoxPane.vue'
import Segmented from '../../generated/components/shared/Segmented.vue'
import { pokemonTabs, usePokemonPage } from '../../../../core/src/composables/usePokemonPage'

const SleepGallery = featureComponent(() => import(/* webpackChunkName: "feature-pokemon/SleepGallery" */ '../../generated/components/plan/SleepGallery.vue'))
const PokedexPane = featureComponent(() => import(/* webpackChunkName: "feature-pokemon/PokedexPane" */ '../../generated/components/pokemon/PokedexPane.vue'))

const route = useRoute()
const tab = usePokemonPage()
const features = useFeaturesStore()
const swipe = useTabSwipe(tab, () => pokemonTabs.filter(option => features.enabled('pokemon', option.id)).map(option => option.id), () => route.query.boxOverview === '1')
</script>

<template>
  <view @touchstart.stop="swipe.touchStart" @touchend.stop="swipe.touchEnd" @touchcancel.stop="swipe.touchCancel" class="stack pokemon-view" :class="{ 'dex-view': tab === 'dex' }">
    <Segmented
      page-tabs
      guide-id="guide-pokemon-tabs"
      class="pokemon-tabs"
      v-if="!(tab === 'box' && route.query.boxOverview === '1')"
      v-model="tab"
      :inert="taskNavigationLocked"
      :options="pokemonTabs"
    />
    <PokedexPane v-if="tab === 'dex'" />
    <BoxPane v-else-if="tab === 'box'" />
    <SleepGallery v-else-if="tab === 'wall'" />
  </view>
</template>

<style>
.pokemon-view.dex-view { flex: 1; min-height: 0; display: flex; flex-direction: column; overflow: hidden; }
.pokemon-view.dex-view > .pokemon-tabs { flex-shrink: 0; }
</style>
