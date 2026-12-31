<script setup lang="ts">
import { computed, ref } from 'vue'
import { sleepStyleImageUrl } from '../../calc/raeImage'
import PokeSprite from '../shared/PokeSprite.vue'

const props = defineProps<{ pokeId: number; raeStyleId: number; stars: number; name: string; shiny: boolean }>()
const src = computed(() => sleepStyleImageUrl(props.pokeId, props.raeStyleId, props.stars, props.shiny))
const failed = ref(false)
</script>

<template>
  <div class="sleep-art">
    <img v-if="src && !failed" class="sleep-art-image" :src="src" :alt="name"
      loading="lazy" decoding="async" @error="failed = true" />
    <PokeSprite v-else :id="pokeId" :name="name" />
  </div>
</template>

<style scoped>
.sleep-art { width:100%; height:96px; display:flex; align-items:center; justify-content:center; }
.sleep-art-image { width:100%; height:100%; object-fit:contain; }
</style>
