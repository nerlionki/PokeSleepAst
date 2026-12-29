<script setup lang="ts">
import { t as translateUi } from '../../ui/i18n'

withDefaults(defineProps<{ label: string, disabled?: boolean }>(), { disabled: false })
const model = defineModel<boolean>({ required: true })
</script>

<template>
  <label class="row ui-toggle-field" :class="{ 'is-disabled': disabled }">
    <span class="ui-toggle-label">{{ translateUi(label) }}</span>
    <input v-model="model" type="checkbox" :disabled="disabled">
  </label>
</template>

<style scoped>
.ui-toggle-field { display: flex; flex-wrap: nowrap; align-items: center; justify-content: space-between; min-width: 0; max-width: 100%; min-height: 44px; gap: 10px; cursor: pointer; }
.ui-toggle-label { flex: 1 1 auto; min-width: 0; line-height: 1.4; white-space: normal; overflow-wrap: anywhere; }
.ui-toggle-field.is-disabled { cursor: default; }
</style>
