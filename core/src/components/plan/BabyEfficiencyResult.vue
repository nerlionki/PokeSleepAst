<script setup lang="ts">
import { formatExpectation } from '../../ui/expectation'
import { gameText, t as translateUi } from '../../ui/i18n'
import clientDefaults from '../../data/client-defaults.resource'

import { computed, shallowRef } from 'vue'
import { ISLANDS } from '../../calc/data'
import type { BabyEfficiencyResult, EfficiencyOptimum, EfficiencyPrecision } from '../../calc/babyEfficiency'
import PlanningResultCurve from './PlanningResultCurve.vue'
import EfficiencyIntervalCard from './EfficiencyIntervalCard.vue'
const components_plan_BabyEfficiencyResult_config_clientDefaults = clientDefaults.modules.components_plan_BabyEfficiencyResult


const props = defineProps<{
  title: string, unit: string, optimum: EfficiencyOptimum, precision: EfficiencyPrecision, probability?: boolean
  curves?: BabyEfficiencyResult['curves'], curveGoal?: 'catch' | 'candy', sideBySide?: boolean
}>()
const visibleCount = shallowRef(components_plan_BabyEfficiencyResult_config_clientDefaults["visibleCountInitial"])
const visible = computed(() => props.optimum.intervals.slice(0, visibleCount.value))
const format = (value: number) => value.toLocaleString('zh-CN', { maximumFractionDigits: 3 })
const curveSeries = computed(() => {
  const goal = props.curveGoal ?? 'catch'
  const bestIsland = props.optimum.intervals[0]?.islandId
  const unit: '%' | '只' | '颗' = props.probability ? '%' : goal === 'candy' ? '颗' : '只'
  return [...(props.curves ?? [])].sort((a, b) => Number(b.islandId === bestIsland) - Number(a.islandId === bestIsland))
    .map(curve => ({
      label: gameText(ISLANDS.find(island => island.id === curve.islandId)?.name),
      points: curve[goal].filter(point => point != null),
      unit,
    }))
    .filter(curve => curve.points.length > 0)
})
</script>

<template>
  <section class="v6-layout-wide" :class="sideBySide === false ? 'v6-section-stack' : 'v6-responsive-split'">
    <div :class="sideBySide === false ? 'v6-section-stack' : 'v6-pane-main v6-section-stack'">
      <section class="card v6-section-stack efficiency-result">
        <header class="v6-section-stack result-header">
          <h3>{{ translateUi(title) }}</h3>
          <slot name="summary" />
          <strong v-if="!$slots.summary && optimum.intervals.length" class="result-value">{{ probability ? format(optimum.value * 100) : formatExpectation(optimum.value) }} {{ probability ? translateUi("% / 天") : translateUi("{arg1}/天", { arg1: String(unit) }) }}</strong>
        </header>
        <p v-if="!optimum.intervals.length" class="muted">{{ translateUi("本次搜索没有遇到目标的方案。") }}</p>
        <p v-else class="muted">{{ probability ? translateUi("本次模拟搜索结果") : precision === 'high' ? translateUi("已比较全部拆分比例与能量候选点") : translateUi("近似搜索结果，可用高精度核对") }} · {{ optimum.intervals.length }} {{ translateUi("个推荐方案") }}</p>
      </section>
      <section v-if="visible.length" class="card v6-section-stack">
        <h3>{{ translateUi("推荐方案") }}</h3>
        <EfficiencyIntervalCard :interval="visible[0]!" />
      </section>
      <PlanningResultCurve v-if="curveSeries.length" axis="energy" :series="curveSeries" />
    </div>
    <div v-if="optimum.intervals.length > 1 || $slots.aside" :class="sideBySide === false ? 'v6-section-stack' : 'v6-pane-detail v6-section-stack'">
      <slot name="aside" />
      <section v-if="optimum.intervals.length > 1" class="card v6-section-stack">
        <h3>{{ translateUi("其他并列方案") }}</h3>
        <EfficiencyIntervalCard v-for="(interval, index) in visible.slice(1)" :key="index" :interval="interval" />
        <button v-if="visibleCount < optimum.intervals.length" class="btn ghost" type="button" @click="visibleCount += 20">{{ translateUi("显示更多方案（剩余") }} {{ optimum.intervals.length - visibleCount }}）</button>
      </section>
    </div>
  </section>
</template>

<style scoped>
.result-header { gap: 8px; }
.result-value { color: var(--sage); font-size: var(--font-24, 24px); line-height: 1.25; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
</style>
