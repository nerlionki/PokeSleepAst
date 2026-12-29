<script setup lang="ts">
import { computed, ref } from 'vue'
import { gameText, t } from '../../ui/i18n'
import { SPECIALTY_IDS, SPECIALTY_LABELS, type PokemonSpecialty } from '../../calc/pokemonCategories'
import { toggleChoice } from '../../calc/multiChoice'
import PokemonSpecialtyMark from '../shared/PokemonSpecialtyMark.vue'

const props = defineProps<{ modelValue: PokemonSpecialty[] }>()
const emit = defineEmits<{ 'update:modelValue': [value: PokemonSpecialty[]] }>()
const open = ref(false)
const label = computed(() => props.modelValue.map(id => gameText(SPECIALTY_LABELS[id])).join('、') || t('全部'))
function toggle(id: PokemonSpecialty) {
  const next = [...props.modelValue]
  toggleChoice(next, id, SPECIALTY_IDS)
  emit('update:modelValue', next)
}
</script>

<template>
  <div class="specialty-filter">
    <button class="btn ghost" type="button" :aria-expanded="open" @click="open = !open">
      <span>{{ t('专长') }}</span>
      <span v-if="open" aria-hidden="true">︿</span>
      <span v-else>{{ label }} ﹀</span>
    </button>
    <div v-if="open" class="picker-opts">
      <button type="button" :class="{ on: !modelValue.length }" @click="emit('update:modelValue', [])">{{ t('全部') }}</button>
      <button v-for="id in SPECIALTY_IDS" :key="id" type="button" :class="{ on: modelValue.includes(id) }" @click="toggle(id)">
        <PokemonSpecialtyMark :specialty="id" />{{ gameText(SPECIALTY_LABELS[id]) }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.specialty-filter .btn { width:100%; display:flex; align-items:center; justify-content:space-between; gap:8px; }
.specialty-filter .picker-opts { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,100px),1fr)); margin-top:6px; }
.specialty-filter .picker-opts button { min-height:40px; justify-content:center; }
</style>
