<script setup lang="ts">
import { useKeyboardInput } from '../platform/viewport'

const keyboard = useKeyboardInput()
const props = defineProps<{ modelValue?: string; placeholder?: string }>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
function input(event: unknown) { emit('update:modelValue', (event as { detail: { value: string } }).detail.value) }
</script>
<template><textarea @touchstart.stop @touchend.stop @touchcancel.stop class="wx-control wx-textarea" :adjust-position="false" :cursor-spacing="12" :value="props.modelValue ?? ''" :placeholder="placeholder" :maxlength="-1" auto-height @input="input"
  @focus="keyboard.focus" @blur="keyboard.blur" @keyboardheightchange="keyboard.heightChanged" /></template>
