<script setup lang="ts">
import Dialog from '#platform/Dialog.vue'
import { t } from '../../ui/i18n'

defineProps<{ title: string; ready: boolean; inline?: boolean }>()
const emit = defineEmits<{ close: []; save: [] }>()
</script>

<template>
  <section v-if="inline" class="card v6-section-stack">
    <div class="v6-toolbar target-dialog-heading"><h3>{{ title }}</h3><button class="btn ghost" type="button" @click="emit('close')">{{ t('取消') }}</button></div>
    <slot />
    <button type="button" class="btn sage" :disabled="!ready" @click="emit('save')">{{ t('完成') }}</button>
  </section>
  <Dialog v-else :title="title" @close="emit('close')">
    <slot />
    <template #footer>
      <button type="button" class="btn sage" :disabled="!ready" @click="emit('save')">{{ t('完成') }}</button>
    </template>
  </Dialog>
</template>

<style scoped>
.target-dialog-heading { justify-content: space-between; }
.target-dialog-heading h3 { flex: 1 1 160px; overflow-wrap: anywhere; }
</style>
