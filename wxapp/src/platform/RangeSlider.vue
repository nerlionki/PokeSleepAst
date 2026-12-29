<script setup lang="ts">
import { computed } from 'vue'
import { useAppearanceStore } from '../../../core/src/stores/appearance'

const props = withDefaults(defineProps<{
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
const appearance = useAppearanceStore()
const accessibilityLabel = computed(() => [props.ariaLabel, props.ariaValueText].filter(Boolean).join(' ') || undefined)
const scale = computed(() => 10 ** Math.min(6, (String(props.step).split('.')[1] ?? '').length))
const minimum = computed(() => Math.round(props.min * scale.value))
const maximum = computed(() => Math.round(props.max * scale.value))

function clamp(position: number) {
  return Math.min(maximum.value, Math.max(minimum.value, position))
}

function change(event: { detail: { value: number } }, committed = false) {
  const position = Number(event.detail.value)
  if (props.disabled || !Number.isFinite(position)) return
  const value = clamp(position) / scale.value
  // Preserve the existing live change event for consumers; commit is new and
  // only fires when the native slider reports the final value.
  emit('update:modelValue', value)
  emit('change', value)
  if (committed) emit('commit', value)
}
</script>

<template>
  <view class="wx-range-control wx-range-touch" data-swipe-ignore @touchstart.stop @touchmove.stop @touchend.stop @touchcancel.stop="emit('cancel')">
    <slider
      class="wx-range wx-range-touch-input"
      :disabled="disabled"
      :value="clamp(Math.round(modelValue * scale))"
      :min="minimum"
      :max="maximum"
      :step="Math.max(1, Math.round(step * scale))"
      :block-size="24"
      :background-color="appearance.palette.line"
      :active-color="appearance.palette.amber"
      :aria-label="accessibilityLabel"
      @changing="change($event)"
      @change="change($event, true)"
    />
  </view>
</template>

<style>
.wx-range-control.wx-range-touch { display: flex; align-items: center; min-height: 44px; padding: 0 10px; box-sizing: border-box; }
.wx-range.wx-range-touch-input { flex: 1 1 auto; height: 44px; min-height: 44px; margin: 0; }
</style>
