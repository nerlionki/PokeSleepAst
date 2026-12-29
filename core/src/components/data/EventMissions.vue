<script setup lang="ts">
import { inputTarget, type FormInputEvent } from '../../ui/formInput'
import { computed } from 'vue'
import meta from '../../data/meta.resource'
import type { CatalogV3 } from '../../resources/modelV3'
import { missionGoals, type MissionReward } from '../../resources/missions'
import { missionProgress } from '../../calc/eventMissions'
import { localActivityDate } from '../../calc/activities'
import { itemById } from '../../calc/itemCatalog'
import { pokeById } from '../../calc/data'
import { usePlanStore } from '../../stores/plans'
import { gameText, t } from '../../ui/i18n'

const props = defineProps<{eventId: string}>()
const store = usePlanStore()
const schedules = (meta as {modelV3?:CatalogV3}).modelV3?.missions
const schedule = computed(() => schedules?.find(item => item.eventId === props.eventId))
const rows = computed(() => schedule.value
  ? missionProgress(schedule.value, store.plan.missions?.[props.eventId] ?? {}, localActivityDate()) : [])
function label(reward: MissionReward) {
  if (reward.kind === 'shards') return t('梦之碎片')
  if (reward.kind === 'incense') return t('{name}的薰香', {name: gameText(pokeById(reward.targetId)?.name ?? '？')})
  return gameText(itemById(reward.targetId)?.name ?? '？')
}
function update(id:string, value:number, claimed:boolean) {
  const task = rows.value.find(row => row.id === id)
  if (!task?.unlocked || !store.ready) return
  const count = Math.min(task.count, Math.max(0, Math.floor(value || 0)))
  const events = store.plan.missions ??= {}
  const progress = events[props.eventId] ??= {}
  progress[id] = { count, claimed: claimed && count === task.count }
}
function input(id:string, event: FormInputEvent) {
  update(id, Number(inputTarget(event).value), false)
}
</script>
<template>
  <section v-if="schedule" class="card stack">
    <h3>{{ t('活动任务进度') }}</h3>
    <p v-if="schedule.confirmation === 'reference'" class="muted">{{ t('参考任务仅供记录，不计入确定收入。') }}</p>
    <div v-for="task in rows" :key="task.id" class="stack mission">
      <strong>{{ t(missionGoals[task.goal]) }}</strong>
      <div class="row">
        <input type="number" min="0" :max="task.count" :value="task.countDone" :disabled="!task.unlocked || task.claimed || !store.ready" @input="input(task.id,$event)">
        <span>/ {{ task.count }}</span>
        <span>{{ label(task.reward) }} ×{{ task.reward.quantity }}</span>
        <button type="button" class="btn ghost" :disabled="!task.done || !store.ready" @click="update(task.id,task.countDone,!task.claimed)">
          {{ t(task.claimed ? '撤销领取记录' : '标记已领取') }}
        </button>
      </div>
    </div>
  </section>
</template>
<style scoped>
.mission { padding-top: .7rem; border-top: 1px solid var(--line); gap: .35rem; }
.mission input { width: 5rem; }
.mission .row { flex-wrap: wrap; }
</style>
