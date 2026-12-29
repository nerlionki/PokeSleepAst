<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import { ACTIVITY_FIELDS, activityPhasesAt, activityRuleKey, type Activity, type ActivityRule, type ActivitySelection, type NumericActivityField } from '../../calc/activities'
import { ISLANDS, pokeById } from '../../calc/data'
import { MAIN_SKILLS } from '../../calc/mainSkills'
import { gameText, t } from '../../ui/i18n'

const props = defineProps<{
  event: Activity
  date: string
  edits?: ActivitySelection['presetRuleOverrides']
  global?: ActivitySelection['overrides']
}>()
const emit = defineEmits<{ edit: [rule: string, field: NumericActivityField, value: string, original: number] }>()

const sections: Record<string, readonly NumericActivityField[]> = {
  '能量倍率': ['drowsyPowerMultiplier', 'cookingEnergyMultiplier', 'berryEnergyMultiplier', 'potSizeMultiplier', 'potCapacityBonus', 'cookingCritBonus', 'cookingCritMultiplier'],
  '糖果增强': ['candyExpMultiplier', 'candyShardMultiplier'],
  '睡眠研究奖励': ['researchExpMultiplier', 'dreamShardsMultiplier', 'researchCandyMultiplier', 'sleepExpMultiplier'],
  '食材额外掉落': ['ingredientCountBonus', 'skillIngredientMultiplier'],
  '帮手加成': [],
}
const sectionEntries = Object.entries(sections)
// Presentation-only disclosure state; the stored preset and rule editors remain unchanged.
const expandedSections = shallowRef(new Set<string>())
const sectionKey = (islands: readonly string[], title: string) => islands.join(',') + '|' + title
function sectionOpen(islands: readonly string[], title: string) { return expandedSections.value.has(sectionKey(islands, title)) }
function toggleSection(islands: readonly string[], title: string) {
  const key = sectionKey(islands, title)
  const next = new Set(expandedSections.value)
  if (next.has(key)) next.delete(key)
  else next.add(key)
  expandedSections.value = next
}
const numericFields = Object.keys(ACTIVITY_FIELDS) as NumericActivityField[]
const islandName = (id: string) => ISLANDS.find(island => island.id === id)?.name ?? id
const pokemonName = (id: number) => pokeById(id)?.name ?? String(id)

function scopeLabel(rule: ActivityRule) {
  const target = rule.target
  const targets = [
    ...(target?.types ?? []), ...(target?.specialties ?? []), ...(target?.pokemonNames ?? []),
    ...(target?.pokemonIds ?? []).map(pokemonName), ...(target?.skillFamilies ?? []),
    ...(target?.skillIds ?? []).map(id => MAIN_SKILLS.find(skill => skill.id === id)?.name ?? String(id)),
  ].map(name => gameText(name)).join('、')
  const team = rule.conditions?.teamPokemonIdsAny
  const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
  return [
    targets,
    team?.length ? `${t('队伍包含')} ${team.map(id => gameText(pokemonName(id))).join('、')}` : '',
    rule.conditions?.weekdays?.map(day => t(weekdays[day] ?? '')).filter(Boolean).join('、'),
    rule.firstResearchOnly ? t('仅每日首次睡眠研究') : '',
  ].filter(Boolean).join(' · ')
}

const areas = computed(() => {
  const byArea = new Map<string, { islands: string[]; sections: Map<string, { rule: string; field: NumericActivityField; value: number; scope: string }[]> }>()
  for (const phase of activityPhasesAt(props.event, props.date)) {
    phase.rules.forEach((rule, index) => {
      const key = activityRuleKey(props.event, phase, rule, index)
      const islands = [...(rule.target?.islands ?? [])].sort()
      const areaKey = islands.join(',')
      for (const field of numericFields) {
        const value = rule.effects[field]
        if (field === 'encounterWeightMultiplier' || value == null) continue
        const area = byArea.get(areaKey) ?? { islands, sections: new Map() }
        byArea.set(areaKey, area)
        const title = sectionEntries.find(([, keys]) => keys.includes(field))?.[0] ?? '帮手加成'
        const rows = area.sections.get(title) ?? []
        rows.push({ rule: key, field, value, scope: scopeLabel(rule) })
        area.sections.set(title, rows)
      }
    })
  }
  return [...byArea.values()].sort((a, b) => Number(!a.islands.length) - Number(!b.islands.length)).map(area => ({
    islands: area.islands,
    sections: sectionEntries.flatMap(([title]) => {
      const rows = area.sections.get(title)
      return rows ? [{ title, rows }] : []
    }),
  }))
})
</script>

<template>
  <section v-for="area in areas" :key="area.islands.join(',')" class="card stack">
    <h3>{{ t('活动范围') }}</h3>
    <p class="muted">{{ area.islands.length ? area.islands.map(id => gameText(islandName(id))).join('、') : t('全部营地') }}</p>
    <div v-for="section in area.sections" :key="section.title" class="stack">
      <button type="button" class="btn ghost bonus-section-entry" :aria-expanded="sectionOpen(area.islands, section.title)" @click="toggleSection(area.islands, section.title)">
        <strong>{{ t(section.title) }}</strong>
        <span class="muted">{{ section.rows.some(row => edits?.[row.rule]?.[row.field] != null || global?.[row.field] != null) ? t('（手动）') : t('（自动）') }}</span>
        <span aria-hidden="true">{{ sectionOpen(area.islands, section.title) ? '⌄' : '›' }}</span>
      </button>
      <div v-show="sectionOpen(area.islands, section.title)" class="stack">
      <div v-for="row in section.rows" :key="row.rule + row.field" class="bonus-rule">
        <p v-if="row.scope" class="muted">{{ row.scope }}</p>
        <label>{{ t(ACTIVITY_FIELDS[row.field].label) }}{{ edits?.[row.rule]?.[row.field] != null || global?.[row.field] != null ? t('（手动）') : t('（自动）') }}</label>
        <div class="row bonus-input-row">
          <div class="bonus-input">
            <input
              type="number"
              :aria-label="t(ACTIVITY_FIELDS[row.field].label)"
              :min="ACTIVITY_FIELDS[row.field].min"
              :max="ACTIVITY_FIELDS[row.field].max"
              :step="ACTIVITY_FIELDS[row.field].step"
              :value="global?.[row.field] ?? edits?.[row.rule]?.[row.field] ?? row.value"
              @change="emit('edit', row.rule, row.field, String(($event.target as HTMLInputElement).value), row.value)"
            >
          </div>
          <button class="btn ghost" type="button" @click="emit('edit', row.rule, row.field, '', row.value)">{{ t('自动') }}</button>
        </div>
      </div>
      </div>
    </div>
  </section>
  <p v-if="!areas.length" class="muted">{{ t('该活动暂无已收录的加成。') }}</p>
</template>

<style scoped>
.bonus-section-entry { display: flex; align-items: center; gap: 8px; width: 100%; min-width: 0; min-height: 44px; text-align: left; white-space: normal; }
.bonus-section-entry > strong { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
.bonus-section-entry > span { flex: none; }
.bonus-rule + .bonus-rule { border-top: 1px solid var(--line); padding-top: 8px; }
.bonus-input-row { flex-wrap: nowrap; }
.bonus-input { flex: 1; min-width: 0; }
.bonus-input input { width: 100%; min-width: 0; }
.bonus-input-row button { flex: none; white-space: nowrap; }
</style>
