<script setup lang="ts">
import { computed } from 'vue'
import { gameText, t } from '../../ui/i18n'
import { formatExpectation } from '../../ui/expectation'
import { speciesName } from '../../calc/boxFilter'
import PokeSprite from '../shared/PokeSprite.vue'

const props = defineProps<{
  powers: readonly string[]
  camp?: boolean
  pokeId: number
  target: string
  probability?: number
  count?: number
  candy?: number
}>()
const percent = computed(() => props.probability == null ? undefined
  : (props.probability * 100).toLocaleString('zh-CN', { maximumFractionDigits: 3 }) + '%')
const primary = computed(() => percent.value ?? (props.count != null
  ? formatExpectation(props.count) + ' ' + t('只')
  : props.candy != null ? formatExpectation(props.candy) + ' ' + t('颗') : ''))
</script>

<template>
  <div class="draw-summary">
    <h3>{{ t('睡意之力') }}</h3>
    <div v-for="(power, i) in powers" :key="i" class="draw-power">
      <span v-if="powers.length > 1" class="muted">{{ t('第 {arg1} 觉', { arg1: String(i + 1) }) }}</span>
      <strong>{{ power }}</strong>
    </div>
    <div class="muted draw-note">{{ t('露营券') }} · {{ t(camp ? '开启' : '关闭') }}</div>
    <div class="draw-caption">{{ target || gameText(speciesName(pokeId)) }} · {{ t(probability != null ? '每天至少遇见一次的概率' : count != null ? '平均每天遇见' : '每日家族糖果') }}</div>
    <div class="draw-focus">
      <PokeSprite :id="pokeId" :name="speciesName(pokeId)" large />
      <strong>{{ primary }}</strong>
    </div>
    <div v-if="probability != null" class="draw-track">
      <div :style="{ width: Math.min(100, Math.max(0, probability * 100)) + '%' }"></div>
    </div>
    <div v-if="count != null && probability != null" class="draw-row">
      <span>{{ t('平均每天遇见') }}</span><strong>{{ formatExpectation(count) }} {{ t('只') }}</strong>
    </div>
    <div v-if="candy != null && (probability != null || count != null)" class="draw-row">
      <span>{{ t('每日家族糖果') }}</span><strong>{{ formatExpectation(candy) }} {{ t('颗') }}</strong>
    </div>
  </div>
</template>

<style scoped>
.draw-summary { width:100%; min-width:0; font-variant-numeric:tabular-nums; overflow-wrap:anywhere; }
.draw-summary h3 { margin:0 0 12px; }
.draw-power { display:flex; align-items:baseline; flex-wrap:wrap; gap:8px; }
.draw-power strong, .draw-focus strong { font-size:var(--font-24,24px); line-height:1.3; }
.draw-power strong { color:var(--sage); }
.draw-note { font-size:var(--font-12); margin:5px 0 14px; }
.draw-caption,.draw-row { padding:13px 0; border-top:1px solid var(--line); }
.draw-caption { color:var(--muted); font-size:var(--font-14); }
.draw-focus { display:flex; flex-direction:column; align-items:center; gap:9px; }
.draw-track { margin:7px 0 12px; height:9px; border-radius:10px; background:var(--line); overflow:hidden; }
.draw-track > div { height:100%; border-radius:inherit; background:var(--sage); }
.draw-row { display:flex; justify-content:space-between; gap:8px; }
</style>
