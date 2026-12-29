<script setup lang="ts">
import { computed } from 'vue'
import { gameText } from '../../ui/i18n'
import { PokemonSpecialty, SPECIALTY_LABELS, specialtyId } from '../../calc/pokemonCategories'

const props = defineProps<{ specialty?: string | PokemonSpecialty | null; showLabel?: boolean }>()
const id = computed(() => specialtyId(props.specialty))
const label = computed(() => id.value !== undefined && SPECIALTY_LABELS[id.value] ? gameText(SPECIALTY_LABELS[id.value]) : '？')
const kind = computed(() => ({
  [PokemonSpecialty.Berry]: 'berry',
  [PokemonSpecialty.Ingredient]: 'ingredient',
  [PokemonSpecialty.Skill]: 'skill',
  [PokemonSpecialty.All]: 'all',
} as const)[id.value as PokemonSpecialty] ?? 'unknown')
const symbol = computed(() => ({ berry: '●', ingredient: '▦', skill: '✦', all: '◆', unknown: '？' }[kind.value]))
</script>
<template>
  <span class="pokemon-specialty-mark" :aria-label="label" :title="label">
    <span class="specialty-symbol" :class="kind" aria-hidden="true">{{ symbol }}</span>
    <span v-if="showLabel" class="specialty-text">{{ label }}</span>
  </span>
</template>
<style scoped>
.pokemon-specialty-mark { display: inline-flex; align-items: center; gap: 4px; min-width: 0; color: var(--muted); font-size: var(--font-11); }
.specialty-symbol { display: inline-flex; align-items: center; justify-content: center; width: 18px; height: 18px; flex: none; border-radius: 5px; background: var(--ink); border: 1px solid currentColor; font-size: 13px; line-height: 1; }
.specialty-symbol.berry { color: var(--sage); }
.specialty-symbol.ingredient { color: var(--amber); }
.specialty-symbol.skill { color: var(--rose); }
.specialty-symbol.all { color: var(--text); }
.specialty-symbol.unknown { color: var(--muted); }
.specialty-text { min-width: 0; overflow-wrap: anywhere; }
</style>
