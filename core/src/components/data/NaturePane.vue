<script setup lang="ts">
import { t as translateUi, gameText } from '../../ui/i18n'
import { computed } from 'vue'
import { NATURES } from '../../calc/data'
import { STAT_DOWN, STAT_LABEL, STAT_UP } from '../../calc/natureLabels'
import { textHit } from '../../calc/text'
import type { NatureStat } from '../../types'
import { useDataPaneLayout } from '../../composables/useDataPaneLayout'
import { orderedPaneColumns } from '../../ui/dataPaneLayout'
const { containerId, wide } = useDataPaneLayout()

const props = defineProps<{ q: string }>()
const list = computed(() => NATURES.map((n, index) => ({ ...n, index: index + 1 })).filter(n =>
  [n.name, gameText(n.name), upText(n.up), downText(n.down), n.up ? STAT_LABEL[n.up as NatureStat] : translateUi('无性格修正'), n.down ? STAT_LABEL[n.down as NatureStat] : '']
    .some(label => textHit(label, props.q))
))
const columns = computed(() => orderedPaneColumns(list.value, wide.value))

function upText(stat: string | null) {
  if (!stat) return '无性格修正'
  const key = stat as NatureStat
  return `↑ ${gameText(STAT_LABEL[key])} ${STAT_UP[key]}`
}

function downText(stat: string | null) {
  if (!stat) return ''
  const key = stat as NatureStat
  return `↓ ${gameText(STAT_LABEL[key])} ${STAT_DOWN[key]}`
}
</script>

<template>
  <div :id="containerId" class="nature-columns">
    <div v-for="(column, index) in columns" :key="index" class="nature-column">
      <div v-for="n in column" :key="n.name" class="nature-row">
        <span class="nature-name"><strong>{{ gameText(n.name) }}</strong><small class="muted">#{{ n.index }}</small></span>
        <span class="nature-effects">
        <span v-if="!n.up" class="muted">{{ translateUi("无性格修正") }}</span>
        <template v-else>
          <span class="sage">{{ upText(n.up) }}</span>
          <span v-if="n.down" class="rose">{{ downText(n.down) }}</span>
        </template>
        </span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.nature-columns { display: flex; flex-wrap: wrap; gap: 14px; align-items: flex-start; }
.nature-column { flex: 1 1 260px; min-width: 0; max-width: 100%; }
.nature-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-width: 0; padding: 12px 2px; border-bottom: 1px solid var(--line); }
.nature-name { flex: 0 1 100px; min-width: 0; display: grid; gap: 3px; overflow-wrap: anywhere; }
.nature-effects { flex: 1 1 160px; min-width: 0; display: grid; gap: 3px; text-align: right; overflow-wrap: anywhere; }
.nature-effects span { font-variant-numeric: tabular-nums; }
</style>
