<script setup lang="ts">
import { t } from '../../ui/i18n'

defineProps<{ label: string; description: string; icon: string }>()
const emit = defineEmits<{ select: [] }>()
</script>
<template>
  <button class="card profile-entry" type="button" @click="emit('select')">
    <span class="profile-entry-icon" aria-hidden="true">{{ icon }}</span>
    <div class="profile-entry-text">
      <strong>{{ t(label) }}</strong>
      <span class="muted">{{ t(description) }}</span>
    </div>
    <span class="profile-entry-chevron" aria-hidden="true">›</span>
  </button>
</template>
<style scoped>
.profile-entry { display: flex; align-items: center; gap: 12px; width: 100%; min-width: 0; min-height: 58px; margin: 0; text-align: left; font: inherit; color: var(--text); }
.profile-entry-icon { display: flex; justify-content: center; align-items: center; width: 32px; height: 32px; flex: none; border-radius: 8px; color: var(--sage); background: var(--ink-2); font-size: var(--font-20); font-weight: 600; }
.profile-entry-text { display: flex; flex: 1; min-width: 0; flex-direction: column; gap: 3px; white-space: normal; overflow-wrap: anywhere; }
.profile-entry-text .muted { font-size: var(--font-13); line-height: 1.4; }
.profile-entry-chevron { margin-left: auto; flex: none; color: var(--muted); font-size: var(--font-20); }
</style>