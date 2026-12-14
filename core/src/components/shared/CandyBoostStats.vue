<script setup lang="ts">
import type { CandyBoostId } from '../../calc/candyPlan'
import { t } from '../../ui/i18n'

defineProps<{
  costs: readonly { mode: CandyBoostId; candies: number; shards: number }[]
  quota: number
  highlightOver?: boolean
}>()

const labels = { normal: '普通培养', christmas: '大型增强', mini: '迷你增强' }
</script>

<template>
  <div class="candy-boost-stats">
    <article v-for="row in costs" :key="row.mode" class="card candy-boost-stat">
      <p class="muted">{{ t(labels[row.mode]) }}</p>
      <p :class="{ amber: highlightOver && row.mode === 'christmas' && row.candies > quota }">
        {{ row.candies.toLocaleString('zh-CN') }}<template v-if="row.mode === 'christmas' && Number.isFinite(quota)"> / {{ quota.toLocaleString('zh-CN') }}</template> {{ t('颗') }}
      </p>
      <p>{{ t('梦碎') }} {{ row.shards.toLocaleString('zh-CN') }}</p>
    </article>
  </div>
</template>

<style scoped>
.candy-boost-stats { display: flex; flex-wrap: nowrap; align-items: stretch; gap: 10px; min-width: 0; }
.candy-boost-stat { display: flex; flex-direction: column; flex: 1 1 0; min-width: 0; gap: 4px; padding: 10px; font-size: var(--font-12); overflow-wrap: anywhere; }
.candy-boost-stat p { margin: 0; }
</style>
