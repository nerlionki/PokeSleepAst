<script setup lang="ts">
import { formatExpectation } from '../../ui/expectation'
import { t as translateUi } from '../../ui/i18n'

defineProps<{
  chart: {
    background: string
    slices: { label: string, value: number, color: string, percent: string }[]
  }
}>()
</script>

<template>
  <div class="score-chart">
    <div aria-hidden="true" class="score-pie" :style="{ background: chart.background }" />
    <div class="score-legend">
      <div v-for="slice in chart.slices" :key="slice.label" class="score-slice">
        <div class="score-dot" :style="{ backgroundColor: slice.color }" />
        <div>
          <p>{{ translateUi(slice.label) }}</p>
          <strong>{{ formatExpectation(slice.value) }}</strong> · {{ slice.percent }}%
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.score-chart, .score-slice { display: flex; align-items: center; gap: 12px; }
.score-chart { justify-content: space-evenly; flex-wrap: wrap; }
.score-pie { width: 128px; height: 128px; border-radius: 50%; flex: none; }
.score-legend { display: grid; flex: 1 1 150px; min-width: 0; max-width: 100%; gap: 10px; font-size: var(--font-13); overflow-wrap: anywhere; }
.score-dot { width: 10px; height: 10px; border-radius: 50%; flex: none; }
.score-slice > div:last-child { min-width: 0; font-variant-numeric: tabular-nums; }
.score-slice p { margin: 0; }
</style>
