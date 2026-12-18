<script setup lang="ts">
import { computed } from 'vue'
import { boxLabel } from '../../calc/boxFilter'
import { useBoxStore } from '../../stores/box'
import PokeSprite from '../shared/PokeSprite.vue'

const props = defineProps<{ members: readonly string[] }>()
const box = useBoxStore()
const rows = computed(() => props.members.map(uid => {
  const member = box.pokemon.find(p => p.uid === uid)
  return { uid, member, label: member ? boxLabel(member) : uid }
}))
</script>

<template>
  <div class="score-roster">
    <div v-for="row in rows" :key="row.uid" class="score-member">
      <PokeSprite v-if="row.member" class="score-avatar" :id="row.member.pokeId" :name="row.label"
        :shiny="row.member.shiny" :ribbon-hours="row.member.tune?.ribbonHours" />
      <span>{{ row.label }}</span>
    </div>
  </div>
</template>

<style scoped>
.score-roster { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 4px; }
.score-member { display: flex; flex-direction: column; align-items: center; gap: 4px; text-align: center; font-size: var(--font-13); overflow-wrap: anywhere; }
.score-avatar { width: 100%; max-width: 52px; height: 48px; }
</style>
