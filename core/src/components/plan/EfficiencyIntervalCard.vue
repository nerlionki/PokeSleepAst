<script setup lang="ts">
import type { EfficiencyOptimum } from '../../calc/babyEfficiency'
import { gameText, t as translateUi } from '../../ui/i18n'
import { gameLabel } from '../../ui/gameLabels'

defineProps<{ interval: EfficiencyOptimum['intervals'][number] }>()
const format = (value: number) => value.toLocaleString('zh-CN', { maximumFractionDigits: 3 })
const range = (min: number, max: number | null) => max === null ? '≥ ' + format(min) : min === max ? format(min) : format(min) + ' – ' + format(max)
</script>

<template>
  <article class="v6-section-stack efficiency-interval">
    <div class="v6-toolbar interval-heading"><strong>{{ gameText(interval.island) }}</strong><span class="chip">{{ interval.sleeps.length === 1 ? translateUi("整觉") : translateUi("拆成两觉") }}</span></div>
    <p class="interval-row"><span class="muted">{{ translateUi("卡比兽能量") }}</span><strong>{{ range(interval.min, interval.max) }}</strong></p>
    <div v-for="(sleep, index) in interval.sleeps" :key="index" class="interval-row sleep-row">
      <span>{{ interval.sleeps.length === 1 ? translateUi("整觉") : translateUi("第 {arg1} 觉", { arg1: String(index + 1) }) }}</span>
      <div class="sleep-inline">
        <strong>{{ sleep.score }} {{ translateUi("分") }}</strong>
        <span>{{ sleep.sleepTypes.map(type => gameText(gameLabel(type))).join(' / ') }}<small v-if="sleep.sleepTypes.length > 1" class="muted">{{ translateUi("（任选）") }}</small></span>
      </div>
    </div>
  </article>
</template>

<style scoped>
.efficiency-interval { min-width: 0; gap: 9px; }
.interval-heading, .interval-row { justify-content: space-between; }
.interval-row { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px 10px; margin: 0; border-top: 1px solid var(--line); padding-top: 8px; min-width: 0; overflow-wrap: anywhere; }
.interval-row strong { color: var(--amber); font-variant-numeric: tabular-nums; }
.sleep-inline { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: flex-end; gap: 6px; min-width: 0; }
.sleep-inline > span { min-width: 0; overflow-wrap: anywhere; text-align: right; }
</style>
