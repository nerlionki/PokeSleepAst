<script setup lang="ts">
import { computed, ref } from 'vue'
import Dialog from '#platform/Dialog.vue'
import { boxLabel } from '../../calc/boxFilter'
import type { BoxPokemon } from '../../types'
import BoxPickerFilter from './BoxPickerFilter.vue'
import PokeSprite from '../shared/PokeSprite.vue'

const props = defineProps<{ pokemon: readonly BoxPokemon[], title: string, manual: string, modelValue: string }>()
const emit = defineEmits<{ 'update:modelValue': [uid: string], change: [] }>()
const open = ref(false)
const current = computed(() => props.pokemon.find(p => p.uid === props.modelValue))
function choose(uid: string) {
  emit('update:modelValue', uid)
  emit('change')
  open.value = false
}
</script>

<template>
  <button type="button" class="btn ghost member-choice" aria-haspopup="dialog" @click="open = true">
    <span>{{ title }}</span><span>{{ current ? boxLabel(current) + ' · Lv.' + current.level : manual }} ›</span>
  </button>
  <Dialog v-if="open" :title="title" @close="open = false">
    <button class="btn ghost" type="button" @click="choose('')">{{ manual }}</button>
    <BoxPickerFilter :pokemon="pokemon" v-slot="{ rows }">
      <button v-for="p in rows" :key="p.uid" class="btn ghost member-choice" type="button"
        :aria-pressed="modelValue === p.uid" @click="choose(p.uid)">
        <PokeSprite :id="p.pokeId" :shiny="p.shiny" :name="boxLabel(p)" />
        <span>{{ boxLabel(p) }}</span><span>Lv.{{ p.level }}</span>
      </button>
    </BoxPickerFilter>
  </Dialog>
</template>

<style scoped>
.member-choice { width:100%; display:flex; align-items:center; justify-content:space-between; gap:8px; text-align:left; overflow-wrap:anywhere; }
.member-choice[aria-pressed="true"] { border-color:var(--sage); }
</style>
