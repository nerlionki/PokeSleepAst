<script setup lang="ts">
import { t } from '../../ui/i18n'

defineProps<{ expanded: boolean; labels: string[] }>()
</script>

<template>
  <span v-if="expanded" class="summary-open" aria-hidden="true">︿</span>
  <span v-else class="summary-closed">
    <span class="summary-label">{{ labels.join('、') || t('全部') }}</span>
    <span v-if="labels.length > 1" class="summary-count">{{ labels.length }}</span>
    <span aria-hidden="true">﹀</span>
  </span>
</template>

<style scoped>
.summary-open { text-align:right; padding-right:10px; color:var(--muted); }
.summary-closed { display:flex; align-items:center; gap:6px; min-width:0; padding:9px; border:1px solid var(--line); border-radius:10px; background:var(--card); }
.summary-label { flex:1; min-width:0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.summary-count { flex:none; min-width:18px; padding:0 4px; box-sizing:border-box; text-align:center; line-height:18px; border-radius:999px; background:var(--amber); color:var(--on-accent); font-size:var(--font-11); font-weight:700; }
</style>
