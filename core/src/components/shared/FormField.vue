<script setup lang="ts">
import { t as translateUi } from '../../ui/i18n'
import { useId } from 'vue'
const props = defineProps<{ label?: string, id?: string }>()
const generatedId = useId()
</script>

<template>
  <div class="field ui-form-field">
    <label v-if="label || $slots.label" class="ui-form-label" :for="props.id ?? generatedId"><slot name="label">{{ translateUi(label) }}</slot></label>
    <slot :id="props.id ?? generatedId" />
  </div>
</template>

<style scoped>
.ui-form-field { width: auto; min-width: 0; max-width: 100%; grid-template-columns: minmax(0, 1fr); }
.ui-form-label { min-width: 0; max-width: 100%; line-height: 1.5; white-space: normal; overflow-wrap: anywhere; }
</style>
