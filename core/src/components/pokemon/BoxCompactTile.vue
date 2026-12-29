<script setup lang="ts">
import { computed } from 'vue'
import type { BoxPokemon } from '../../types'
import { gameText, individualName } from '../../ui/i18n'
import { pokeCatalogById } from '../../calc/data'
import PokeSprite from '../shared/PokeSprite.vue'
import ShinyMark from '../shared/ShinyMark.vue'
import PokemonSpecialtyMark from '../shared/PokemonSpecialtyMark.vue'
const props = defineProps<{ pokemon: BoxPokemon; active?: boolean; list?: boolean; multi?: boolean; favorite?: boolean }>()
const emit = defineEmits<{ pick: [] }>()
const species = computed(() => pokeCatalogById(props.pokemon.pokeId))
const label = computed(() => individualName(props.pokemon.name, species.value?.name) || '#' + props.pokemon.pokeId)
</script>
<template>
  <button type="button" class="box-tile" :class="{ on: active, linear: list }" :aria-pressed="active" @click="emit('pick')">
    <div class="box-symbol"><PokemonSpecialtyMark :specialty="species?.specialty" /></div>
    <PokeSprite :id="pokemon.pokeId" :name="label" :large="!list" :shiny="pokemon.shiny" :ribbon-hours="pokemon.tune?.ribbonHours" unknown-placeholder />
    <div class="tile-name">
      <strong>{{ gameText(species?.name) || label }}<ShinyMark v-if="list && pokemon.shiny" /></strong>
      <small v-if="list && label !== gameText(species?.name)" class="muted">{{ label }}</small>
    </div>
    <span class="tile-level">Lv.{{ pokemon.level }}</span>
    <span v-if="multi || favorite" class="tile-badge">{{ multi ? active ? '☑' : '☐' : '♥' }}</span>
  </button>
</template>
<style scoped>
.box-tile { --sprite-ribbon-size: 20px; position:relative; min-width:0; min-height:144px; width:100%; border:1px solid var(--line); border-radius:14px; background:radial-gradient(ellipse at 50% 35%,rgba(123,204,193,.08),transparent 64%),var(--card); color:var(--text); padding:7px 4px 9px; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:3px; text-align:center; box-sizing:border-box; }
.box-tile.on { border-color: var(--sage); box-shadow:inset 0 0 0 1px var(--sage); }
.box-tile .sprite-frame { max-width: 100%; }
.box-symbol,.tile-badge { position:absolute; top:6px; left:6px; z-index:2; }
.tile-badge { left:auto; right:5px; color:var(--sage); background:var(--ink-2); border-radius:6px; padding:1px 3px; }
.tile-name { text-align:left; min-width:0; max-width:100%; font-size:var(--font-13); line-height:1.3; overflow-wrap:anywhere; }
.tile-name small { display:block; }
.tile-level { color:var(--muted); font-size:var(--font-12); }
.box-tile.linear { flex-direction:row; min-height:72px; padding:7px 12px; gap:10px; text-align:left; }
.linear .box-symbol,.linear .tile-badge { position:static; }
.linear .tile-name { flex:1; }
.linear .tile-level { color:var(--sage); }
</style>
