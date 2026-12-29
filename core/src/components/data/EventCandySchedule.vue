<script setup lang="ts">
import { inputTarget, type FormInputEvent } from '../../ui/formInput'
import { computed } from 'vue'
import { candyEvents, planEventCandy } from '../../calc/candyPlan'
import { usePlanStore } from '../../stores/plans'
import { t as translateUi } from '../../ui/i18n'

const props = defineProps<{eventId:string}>()
const store = usePlanStore()
const period = computed(() => [...candyEvents('mini'), ...candyEvents('standard')].find(item => item.event.id === props.eventId))
function eventSettings() {
  const events = store.plan.eventCandy ??= {}
  return events[props.eventId] ??= { used: {}, budget: '' }
}
const used = computed(() => store.plan.eventCandy?.[props.eventId]?.used ?? {})
const shardBudget = computed({
  get: () => store.plan.eventCandy?.[props.eventId]?.budget ?? '',
  set: (value: number | string) => { eventSettings().budget = value },
})
const schedule = computed(() => {
  if (!period.value || !store.ready) return
  const budget = shardBudget.value === '' ? undefined : Math.max(0, Math.floor(Number(shardBudget.value) || 0))
  const rows = store.plan.candyRows
  if (rows.some(row => !row.id || !Number.isSafeInteger(row.pokeId))) return
  if (new Set(rows.map(row => row.id)).size !== rows.length) return
  return planEventCandy(period.value, rows, store.plan.candyStocks, used.value, budget)
})
function setUsed(date: string, event: FormInputEvent) {
  eventSettings().used[date] = Math.min(999999, Math.max(0, Math.floor(Number(inputTarget(event).value) || 0)))
}
</script>
<template>
  <section v-if="period" class="card stack">
    <h3>{{ translateUi('活动额度规划') }}</h3>
    <p class="muted">{{ translateUi('仅预览活动额度，不修改糖果增强页的计划。') }}</p>
      <template v-if="schedule">
        <label>{{ translateUi('梦之碎片预算（留空不限）') }}
          <input v-model="shardBudget" type="number" min="0" step="1">
        </label>
        <p>{{ translateUi('按列表顺序分配') }} · {{ schedule.scheduled }} {{ translateUi('颗') }} · {{ translateUi('梦之碎片') }} {{ schedule.spent }}</p>
        <div v-for="day in schedule.byDay" :key="day.date" class="row">
          <span>{{ day.date }}</span>
          <label>{{ translateUi('当日已用') }} <input type="number" min="0" :value="used[day.date] ?? 0" @input="setUsed(day.date, $event)"></label>
          <strong>{{ translateUi('计划使用') }} {{ day.allocated }}</strong>
        </div>
        <p v-for="(entry, index) in schedule.rows" :key="entry.id">
          {{ index + 1 }} · {{ entry.allocated }} {{ translateUi('颗') }}
          <span v-if="entry.missingStock" class="amber">{{ translateUi('缺糖') }} {{ entry.missingStock }}</span>
          <span v-if="entry.overBudget" class="amber">{{ translateUi('预算不足') }} {{ entry.overBudget }} {{ translateUi('颗') }}</span>
          <span v-if="entry.overLimit" class="amber">{{ translateUi('超出') }} {{ entry.overLimit }} {{ translateUi('颗') }}</span>
        </p>
      </template>
  </section>
</template>
<style scoped>
.row {flex-wrap:wrap}
input {max-width:8rem}
</style>
