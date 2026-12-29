<script setup lang="ts" generic="T extends number | null">
import { computed, shallowRef, watch } from 'vue'
import RangeSlider from '#platform/RangeSlider.vue'
import { t as translateUi } from '../../ui/i18n'
import { discreteLevelPosition, discreteLevelValue, extendedLevelCeiling } from '../../ui/levelSlider'

const props = withDefaults(defineProps<{
  /** Discrete choices, in their original display order. */
  levels?: readonly number[]
  /** Continuous mode (without levels): preserve caller's original range and step. */
  min?: number
  max?: number
  step?: number
  /** Without max, extend the visible range by this amount after committing at its right edge. */
  extendBy?: number
  /** Pass an existing translated label. */
  label?: string
  valuePrefix?: string
  allowOriginal?: boolean
  disabled?: boolean
}>(), { min: 1, step: 1, extendBy: 0, valuePrefix: 'Lv.', allowOriginal: false, disabled: false })
const model = defineModel<T>({ required: true })
// Show the dragged value immediately, but commit only on release. A temporary
// lower skill level must not consume the user's saved gold-seed allocation.
const preview = shallowRef<number | null | undefined>(undefined)
const dynamicMax = shallowRef<number>()
const discrete = computed(() => props.levels !== undefined)
const unbounded = computed(() => !discrete.value && props.max === undefined && props.extendBy > 0)
const step = computed(() => Number.isFinite(props.step) && props.step > 0 ? props.step : 1)
const stops = computed<readonly (number | null)[]>(() => props.allowOriginal
  ? [null, ...(props.levels ?? [])]
  : props.levels ?? [])

watch([model, () => props.min, step, () => props.extendBy, unbounded], () => {
  preview.value = undefined
  if (!unbounded.value) {
    dynamicMax.value = undefined
    return
  }
  dynamicMax.value = extendedLevelCeiling(props.min, step.value, props.extendBy, model.value, dynamicMax.value)
}, { immediate: true })

const minimum = computed(() => discrete.value ? 0 : props.allowOriginal ? props.min - step.value : props.min)
const maximum = computed(() => discrete.value
  ? Math.max(0, stops.value.length - 1)
  : Math.max(props.min, unbounded.value ? dynamicMax.value ?? props.min : props.max ?? props.min))
const disabled = computed(() => props.disabled || maximum.value <= minimum.value)
const display = computed(() => preview.value === undefined ? model.value : preview.value)
const position = computed(() => {
  if (discrete.value) return discreteLevelPosition(stops.value, display.value)
  if (display.value === null) return minimum.value
  return Math.min(maximum.value, Math.max(minimum.value, display.value))
})
const label = computed(() => props.label ?? translateUi('等级选择'))
const original = computed(() => translateUi('原级'))
const displayText = computed(() => display.value === null
  ? props.allowOriginal ? original.value : '—'
  : props.valuePrefix + display.value)
const ticks = computed(() => discrete.value
  ? stops.value.map(value => value === null ? original.value : String(value))
  : [props.allowOriginal ? original.value : String(props.min), `${maximum.value}${unbounded.value ? '+' : ''}`])

function valueOf(position: number): number | null | undefined {
  if (!Number.isFinite(position)) return undefined
  if (discrete.value) return discreteLevelValue(stops.value, position)
  if (props.allowOriginal && position < props.min) return null
  return Math.min(maximum.value, Math.max(props.min, props.min + Math.round((position - props.min) / step.value) * step.value))
}

function showPreview(position: number) {
  if (!disabled.value) preview.value = valueOf(position)
}

function commit(position: number) {
  if (disabled.value) return
  const value = valueOf(position)
  preview.value = undefined
  if (value === undefined || (value === null && !props.allowOriginal)) return
  if (unbounded.value && value !== null) {
    dynamicMax.value = extendedLevelCeiling(props.min, step.value, props.extendBy, value, dynamicMax.value)
  }
  model.value = value as T
}

function cancelPreview() { preview.value = undefined }
</script>

<template>
  <div class="level-selector" role="group" :aria-label="label" data-swipe-ignore>
    <div class="level-selector-heading">
      <span>{{ label }}</span>
      <b class="level-selector-value">{{ displayText }}</b>
    </div>
    <RangeSlider
      :model-value="position"
      :min="minimum"
      :max="maximum > minimum ? maximum : minimum + 1"
      :step="discrete ? 1 : step"
      :disabled="disabled"
      :aria-label="label"
      :aria-value-text="displayText"
      @update:model-value="showPreview"
      @commit="commit"
      @cancel="cancelPreview"
    />
    <div v-if="ticks.length" class="level-selector-ticks" :class="{ 'level-selector-discrete': discrete }" aria-hidden="true">
      <span v-for="(tick, index) in ticks" :key="index">{{ tick }}</span>
    </div>
  </div>
</template>

<style scoped>
.level-selector { display: grid; width: 100%; min-width: 0; gap: 0; }
.level-selector-heading { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; min-width: 0; }
.level-selector-heading > span { min-width: 0; overflow-wrap: anywhere; }
.level-selector-value { flex: none; color: var(--amber); font-variant-numeric: tabular-nums; }
.level-selector-ticks { display: flex; align-items: flex-start; justify-content: space-between; gap: 2px; padding: 0 8px; color: var(--muted); font-size: var(--font-12); }
.level-selector-discrete { padding: 0; }
.level-selector-discrete > span { flex: 1 1 0; min-width: 0; text-align: center; overflow-wrap: anywhere; }
</style>
