<script setup lang="ts">
import { computed } from 'vue'
import type { SplitResult } from '../../calc/splitSleep'
import { sleepMinutes } from '../../calc/sleep'
import { formatExpectation } from '../../ui/expectation'
import { formatSleepLength, gameText, t } from '../../ui/i18n'

const props = defineProps<{ result: SplitResult, metricIndex: number }>()
// Show the best alternative even when an unsplit night wins outright.
const comparison = computed(() => {
  const { result, metricIndex } = props
  const best = result.candidates[result.individual[metricIndex]!.indices[0]!]
  if (!best) return
  const sessions = best.sleeps.length === 1 ? 2 : 1
  let alternative: SplitResult['candidates'][number] | undefined
  for (const row of result.candidates) {
    if (row.sleeps.length !== sessions) continue
    if (!alternative || row.values[metricIndex]! > alternative.values[metricIndex]!) alternative = row
  }
  if (!alternative) return
  return {
    label: t(sessions === 1 ? '整觉对照' : '两觉对照'),
    value: formatExpectation(alternative.values[metricIndex]!),
    sleeps: alternative.sleeps.map(s => `${s.score} ${t('分')} · ${formatSleepLength(sleepMinutes(s.score))} · ${gameText(s.sleepType)}`).join(' → '),
  }
})
</script>

<template>
  <p v-if="comparison" class="muted">
    {{ comparison.label }} · {{ comparison.sleeps }} · {{ t('期望 {value} / 天', { value: comparison.value }) }}
  </p>
</template>
