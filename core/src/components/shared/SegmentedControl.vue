<script setup lang="ts" generic="T extends string">
import { t as translateUi } from '../../ui/i18n'

withDefaults(defineProps<{
  options: readonly { id: T, label: string, disabled?: boolean }[]
  disabled?: boolean
  guideId?: string
}>(), { disabled: false })
const model = defineModel<T>({ required: true })
</script>

<template>
  <div :id="guideId" class="seg ui-segmented" role="group" :style="{ gridTemplateColumns: `repeat(${Math.max(1, Math.min(options.length, 4))}, minmax(0, 1fr))` }">
    <button v-for="opt in options" :key="opt.id" :id="guideId ? `${guideId}-${opt.id}` : undefined" type="button" class="ui-segmented-option" :disabled="disabled || opt.disabled" :aria-pressed="model === opt.id" :class="{ on: model === opt.id }" @click="model = opt.id">
      <span class="ui-segmented-label">{{ translateUi(opt.label) }}</span>
    </button>
  </div>
</template>

<style scoped>
.ui-segmented { min-width: 0; max-width: 100%; }
.ui-segmented-option { display: flex; align-items: center; justify-content: center; min-width: 0; min-height: 44px; padding: 6px 4px; border: 1px solid transparent; white-space: normal; text-align: center; line-height: 1.3; }
.ui-segmented-label { min-width: 0; max-width: 100%; white-space: normal; overflow-wrap: anywhere; }
.ui-segmented-option.on { background: var(--card); border-color: var(--amber); color: var(--amber); font-weight: 700; }
.ui-segmented-option:disabled { opacity: 0.5; cursor: not-allowed; }
.ui-segmented-option:focus-visible { outline: 2px solid var(--sage); outline-offset: -2px; }
</style>
