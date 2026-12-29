<script setup lang="ts">
withDefaults(defineProps<{
  modelValue: number
  min?: number
  max?: number
  step?: number
  disabled?: boolean
  ariaLabel?: string
  ariaValueText?: string
}>(), { min: 0, max: 100, step: 1 })
const emit = defineEmits<{
  'update:modelValue': [value: number]
  change: [value: number]
  commit: [value: number]
  cancel: []
}>()

function readValue(event: Event) {
  return (event.currentTarget as HTMLInputElement).valueAsNumber
}

function finish(event: Event) {
  const value = readValue(event)
  emit('change', value)
  emit('commit', value)
}
</script>

<template>
  <input
    class="app-range-slider"
    type="range"
    data-swipe-ignore
    :value="modelValue"
    :min="min"
    :max="max"
    :step="step"
    :disabled="disabled"
    :aria-label="ariaLabel"
    :aria-valuetext="ariaValueText"
    @input="emit('update:modelValue', readValue($event))"
    @change="finish"
    @touchstart.stop
    @touchmove.stop
    @touchend.stop
    @touchcancel.stop="emit('cancel')"
  >
</template>

<style scoped>
.app-range-slider {
  box-sizing: border-box;
  display: block;
  flex: 1 1 auto;
  width: 100%;
  min-width: 0;
  min-height: 44px;
  height: 44px;
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
  accent-color: var(--amber);
  touch-action: pan-y;
}
</style>
