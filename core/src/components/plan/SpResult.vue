<script setup lang="ts">
import { computed } from 'vue'
import { t as translateUi } from '../../ui/i18n'
import type { SpResult } from '../../calc/sp'
const props = withDefaults(defineProps<{ result: SpResult; mode?: 'summary' | 'detail' | 'all'; name?: string }>(), { mode: 'all', name: '' })

const components = computed(() => {
  const { berry, ingredient, skill } = props.result
  const sum = berry + ingredient + skill
  return [
    { label: '树果 SP ·', value: berry, color: 'var(--sage)' },
    { label: '食材 SP ·', value: ingredient, color: 'var(--amber)' },
    { label: '技能 SP ·', value: skill, color: 'var(--rose)' },
  ].map(item => ({ ...item, percent: sum > 0 ? item.value / sum * 100 : 0 }))
})
</script>
<template>
  <section v-if="mode !== 'detail'" class="card v6-section-stack" aria-live="polite">
    <span v-if="name" class="muted">{{ name }}</span>
    <h3 class="sp-total">{{ result.total.toLocaleString('zh-CN') }} SP</h3>
    <p v-if="result.estimated" class="amber">{{ translateUi("超过当前游戏等级上限，结果为规划推算。") }}</p>
    <h3>{{ translateUi('SP 构成') }}</h3>
    <div v-for="item in components" :key="item.label" class="stack sp-share-component">
      <p class="sp-share-row">
        <span>{{ translateUi(item.label) }} {{ item.value.toFixed(1) }}</span>
        <strong>{{ item.percent.toFixed(1) }}%</strong>
      </p>
      <div class="sp-share-bar" aria-hidden="true"><div :style="{ width: item.percent + '%', backgroundColor: item.color }" /></div>
    </div>
  </section>
  <section v-if="mode !== 'summary'" class="card stack">
    <h3>{{ translateUi('帮忙明细') }}</h3>
    <p class="sp-share-row"><span>{{ translateUi("帮忙间隔") }}</span><strong>{{ result.frequency.toFixed(2) }} {{ translateUi('秒') }}</strong></p>
    <p class="sp-share-row"><span>{{ translateUi('5 小时帮忙') }}</span><strong>{{ result.helps.toFixed(2) }} {{ translateUi('次') }}</strong></p>
    <p class="sp-share-row"><span>{{ translateUi("食材概率") }}</span><strong>{{ (result.ingredientRate * 100).toFixed(2) }}%</strong></p>
    <p class="sp-share-row"><span>{{ translateUi("技能概率") }}</span><strong>{{ (result.skillRate * 100).toFixed(2) }}%</strong></p>
    <p class="sp-share-row"><span>{{ translateUi('SP 补正') }}</span><strong>×{{ result.bonus.toFixed(2) }}</strong></p>
    <p class="muted">{{ translateUi("SP 为社区模型估算。分项显示经过截断，与整数总分可能有舍入差异。") }}</p>
  </section>
</template>

<style>
.sp-share-bar {
  display: flex;
  height: 8px;
  overflow: hidden;
  border-radius: 4px;
  background: var(--line);
}

.sp-total { font-size:var(--font-26,26px); color:var(--sage); }
.sp-share-component { gap:6px; }
.sp-share-row {
  margin:0; align-items:baseline;
  display: flex;
  justify-content: space-between;
  gap: 8px;
}
</style>
