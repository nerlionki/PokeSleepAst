<script setup lang="ts">
import { computed } from 'vue'
import type { BoxPokemon } from '../../types'
import { gameText, individualName } from '../../ui/i18n'
import { pokeCatalogById } from '../../calc/data'
import PokeSprite from '../shared/PokeSprite.vue'
import ShinyMark from '../shared/ShinyMark.vue'
import PokemonSpecialtyMark from '../shared/PokemonSpecialtyMark.vue'
const props = defineProps<{ pokemon: BoxPokemon; active?: boolean }>()
const emit = defineEmits<{ pick: [] }>()
const species = computed(() => pokeCatalogById(props.pokemon.pokeId))
const label = computed(() => individualName(props.pokemon.name, species.value?.name) || '#' + props.pokemon.pokeId)
</script>
<template>
  <button type="button" class="box-tile" :class="{ on: active }" :aria-pressed="active" @click="emit('pick')">
    <span class="box-tile-top"><PokemonSpecialtyMark :specialty="species?.specialty" /><span>Lv.{{ pokemon.level }}</span></span>
    <PokeSprite :id="pokemon.pokeId" :name="label" :shiny="pokemon.shiny" :ribbon-hours="pokemon.tune?.ribbonHours" unknown-placeholder />
    <strong>{{ gameText(species?.name) || label }}<ShinyMark v-if="pokemon.shiny" /></strong>
    <small v-if="label !== gameText(species?.name)" class="muted">{{ label }}</small>
  </button>
</template>
<style scoped>
.box-tile { min-width: 0; min-height: 104px; max-width: 100%; border: 1px solid var(--line); border-radius: 10px; background: var(--card); color: var(--text); padding: 8px; display: flex; flex-direction: column; align-items: center; gap: 4px; overflow: hidden; text-align: center; }
.box-tile.on { border-color: var(--sage); }
.box-tile-top { display: flex; justify-content: space-between; align-items: center; gap: 4px; width: 100%; color: var(--muted); font-size: var(--font-10); flex-wrap: wrap; }
.box-tile strong, .box-tile small { min-width: 0; max-width: 100%; overflow-wrap: anywhere; white-space: normal; line-height: 1.25; font-size: var(--font-12); }
</style>
