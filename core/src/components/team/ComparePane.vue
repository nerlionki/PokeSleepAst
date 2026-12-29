<script setup lang="ts">
import Dialog from '#platform/Dialog.vue'
import { formatExpectation } from '../../ui/expectation'
import type { SkillEffect } from '../../calc/skillModelTypes'
import PokemonSpecialtyMark from '../shared/PokemonSpecialtyMark.vue'
import { useDataPaneLayout } from '../../composables/useDataPaneLayout'
import { gameText, t as translateUi } from '../../ui/i18n'
import { editorMemberFields, MEMBER_PRESETS } from '../../calc/memberPresets'


import { defaultSkillLevel } from '../../calc/member'

import { confirmRemoval } from '#platform/confirm'
import { addIngredient, ingredientImageId, ingredientKey, ingredientLabel } from '../../calc/catalogIds'
import { ingredientRecipeCoverage } from '../../calc/recipes'
import { breakdownProduceIngredients, produceEnergy } from '../../calc/produceDisplay'
import { resolveMemberSkill } from '../../calc/mew'
import { skillByPokedexName } from '../../calc/mainSkills'
import clientDefaults from '../../data/client-defaults.resource'
import { cloneData } from '../../calc/dataClone'

import { newUid } from '../../calc/uid'
import { computed, ref, shallowRef, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useRoute } from 'vue-router'
import { boxLabel, speciesName } from '../../calc/boxFilter'
import { NEUTRAL_NATURE, pokeById } from '../../calc/data'
import { compareHelpingBonus, defaultTune, type MemberDraft } from '../../calc/member'
import { cloneMemberDraft, memberDraftFromBox, memberDraftToBox } from '../../calc/memberDraft'
import LevelSelector from '../shared/LevelSelector.vue'
import ToggleField from '../shared/ToggleField.vue'
import { produce } from '../../calc/produce'
import { useBoxStore } from '../../stores/box'
import { useSettingsStore } from '../../stores/settings'
import { useProductionActivity } from '../../composables/useProductionActivity'
import type { ProduceResult } from '../../types'
import MemberCard from './MemberCard.vue'
import MemberEditor from './MemberEditor.vue'
import PokeSprite from '../shared/PokeSprite.vue'
import IngredientIcon from '../shared/IngredientIcon.vue'
import SpeciesSheet from '../shared/SpeciesSheet.vue'
import BoxPickerFilter from '../pokemon/BoxPickerFilter.vue'
const components_team_ComparePane_config_clientDefaults = clientDefaults.modules.components_team_ComparePane


interface CustomPanel extends MemberDraft {
  uid: string
}

interface CompareRow {
  uid: string
  pokeId: number
  custom: boolean
  name: string
  level: number
  nature: string
  natureMinted?: boolean
  subskills: string[]
  ingredientSlots: [number | null, number | null, number | null]
  skillLevel: number
  mewSkill?: number
  carryMode?: MemberDraft['tune']['carryMode']
  ribbonHours?: number
  bonus: number
  r: ProduceResult
  berryBurst: boolean
  showSummaryEnergy: boolean
  shiny?: boolean
  showSummarySkill: boolean
  naturalIngredientCount: number
  coverage: Array<{ key: string; id: number; name: string; percent: number }>
}

const { containerId, wide, layoutStyle } = useDataPaneLayout()
const LEVELS = cloneData(components_team_ComparePane_config_clientDefaults["LEVELS"])

const box = useBoxStore()
const { settings } = storeToRefs(useSettingsStore())
const { enabled: activityEnabled, settings: calculationSettings } = useProductionActivity('compare', settings)
const route = useRoute()
const selected = ref<string[]>((cloneData(components_team_ComparePane_config_clientDefaults["selectedInitial"]) as unknown as string[]))
const customs = ref<CustomPanel[]>((cloneData(components_team_ComparePane_config_clientDefaults["customsInitial"]) as unknown as CustomPanel[]))
const editing = ref<string | null>((components_team_ComparePane_config_clientDefaults["editingInitial"] as unknown as string | null))
const level = shallowRef<number | null>((components_team_ComparePane_config_clientDefaults["levelInitial"] as unknown as number | null))
const picking = shallowRef(components_team_ComparePane_config_clientDefaults["pickingInitial"])
const adding = shallowRef(components_team_ComparePane_config_clientDefaults["addingInitial"])

watch(() => route.query.uid, (uid) => {
  if (typeof uid === 'string' && uid && !selected.value.includes(uid)) selected.value = [...selected.value, uid]
}, { immediate: true })

function blank(pokeId: number, uid = `c-${newUid()}`): CustomPanel {
  return {
    uid,
    pokeId,
    ...editorMemberFields(),
    nature: NEUTRAL_NATURE,
    skillLevel: defaultSkillLevel(pokeId),
    tune: defaultTune(pokeId),
  }
}

function nameOf(id: number) {
  return speciesName(id)
}

function draftOf(uid: string): MemberDraft | null {
  const custom = customs.value.find((item) => item.uid === uid)
  if (custom) return custom
  const owned = box.withSpeciesData.find((item) => item.uid === uid)
  if (!owned) return null
  return memberDraftFromBox(owned)
}

function copyRow(uid: string) {
  const source = draftOf(uid)
  if (!source) return
  const row: CustomPanel = {
    ...cloneMemberDraft(source),
    uid: `c-${newUid()}`,
  }
  customs.value = [...customs.value, row]
  selected.value = [...selected.value, row.uid]
}

function duplicateEditing() {
  if (editing.value) copyRow(editing.value)
}

function addCustom(pokeId: number) {
  const row = blank(pokeId)
  customs.value = [...customs.value, row]
  selected.value = [...selected.value, row.uid]
  adding.value = false
  editing.value = row.uid
}

async function remove(uid: string) {
  if (!await confirmRemoval('确认移除此对比宝可梦？')) return
  customs.value = customs.value.filter((p) => p.uid !== uid)
  selected.value = selected.value.filter((id) => id !== uid)
  if (editing.value === uid) editing.value = null
}

function updateEditing(next: MemberDraft) {
  const uid = editing.value
  if (!uid) return
  if (customs.value.some((item) => item.uid === uid)) {
    customs.value = customs.value.map((item) => (item.uid === uid ? { ...item, ...next, uid, tune: { ...defaultTune(), ...item.tune, ...next.tune } } : item))
    return
  }
  box.update(uid, {
    pokeId: next.pokeId,
    level: next.level,
    nature: next.nature,
    natureMinted: next.natureMinted === true,
    subskills: next.subskills,
    ingredientSlots: next.ingredientSlots,
    skillLevel: next.skillLevel,
    mewSkill: next.mewSkill,
    tune: next.tune,
  })
}

const editingPanel = computed({
  get: () => (editing.value ? draftOf(editing.value) : null),
  set: (value: MemberDraft | null) => { if (value) updateEditing(value) },
})

function directlyCharges(effects: readonly SkillEffect[]): boolean {
  return effects.some(effect => effect.op === 'charge' || directlyCharges(effect.effects ?? []))
}

const rows = computed<CompareRow[]>(() => selected.value.map((uid): CompareRow | null => {
  const custom = customs.value.find((p) => p.uid === uid)
  const boxP = box.withSpeciesData.find((p) => p.uid === uid)
  const source = custom ?? boxP
  if (!source) return null
  const tune = custom?.tune ?? boxP?.tune
  const input = {
    ...(level.value == null ? source : { ...source, level: level.value }),
    carryMode: tune?.carryMode,
    ribbonHours: tune?.ribbonHours,
    wakeEnergy: MEMBER_PRESETS.comparisonWakeEnergy,
  }
  const bonus = compareHelpingBonus(input.level, source.subskills, settings.value.helpingBonus)
  const r = produce(calculationSettings.value, input, bonus)
  const species = pokeById(source.pokeId)
  const skill = species && skillByPokedexName(resolveMemberSkill(species, input).name)
  const berryBurst = skill?.model.berryRanking === 'unlimited'
  const amounts: Record<string, number> = {}
  for (const [name, count] of Object.entries(breakdownProduceIngredients(r)?.natural ?? {})) {
    const key = ingredientKey(name)
    if (key && count > 0) addIngredient(amounts, key, count)
  }
  const coverage = Object.entries(amounts).flatMap(([key, amount]) => {
    const result = ingredientRecipeCoverage(key, amount, calculationSettings.value.period)
    return result
      ? [{ key, id: ingredientImageId(key), name: ingredientLabel(key), percent: result.percent }]
      : []
  })
  return {
    uid,
    pokeId: source.pokeId,
    custom: !!custom,
    name: custom ? nameOf(source.pokeId) : boxLabel(boxP!),
    level: input.level,
    nature: source.nature,
    natureMinted: source.natureMinted,
    subskills: source.subskills,
    ingredientSlots: source.ingredientSlots,
    skillLevel: source.skillLevel,
    mewSkill: source.mewSkill,
    carryMode: tune?.carryMode,
    ribbonHours: tune?.ribbonHours,
    bonus,
    r,
    berryBurst,
    showSummaryEnergy: berryBurst || species?.specialty === '树果型' || skill?.model.classification === 'charge' || directlyCharges(skill?.model.effects ?? []),
    shiny: boxP?.shiny,
    showSummarySkill: berryBurst || skill?.model.berryRanking === 'support' || skill?.name === '料理成功S',
    naturalIngredientCount: Object.values(amounts).reduce((sum, count) => sum + count, 0),
    coverage,
  }
}).filter((row): row is CompareRow => row !== null))

const comparisonGroups = computed(() => {
  const groups = new Map<string, Array<{ uid: string; value: number }>>()
  for (const row of rows.value) {
    const specialty = pokeById(row.pokeId)?.specialty
    if (!specialty) continue
    const groupKey = row.berryBurst ? '树果骤增' : specialty
    let value: number
    if (row.berryBurst || !['树果型', '食材型', '技能型'].includes(specialty)) {
      const energy = produceEnergy(row.r)
      if (energy.unknownFoodEnergy) continue
      value = energy.totalEnergy
    } else {
      value = specialty === '树果型' ? row.r.berryEnergy
        : specialty === '食材型' ? row.naturalIngredientCount
        : row.r.skillProcs
    }
    if (!Number.isFinite(value)) continue
    const group = groups.get(groupKey) ?? []
    group.push({ uid: row.uid, value })
    groups.set(groupKey, group)
  }
  return groups
})

const bestRows = computed(() => {
  const best = new Set<string>()
  for (const group of comparisonGroups.value.values()) {
    if (group.length < 2) continue
    const peak = Math.max(...group.map(row => row.value))
    if (peak <= 0) continue
    for (const row of group) if (row.value === peak) best.add(row.uid)
  }
  return best
})


const byUid = computed(() => new Map(rows.value.map(row => [row.uid, row])))
const groupedRows = computed(() => [...comparisonGroups.value].map(([key, group]) => ({
  key,
  label: key === '全部' ? '全能型' : key,
  valueLabel: key === '树果型' ? '树果能量' : key === '食材型' ? '帮忙食材' : key === '技能型' ? '技能触发' : '总能量',
  rows: group.map(item => ({ ...item, row: byUid.value.get(item.uid)! }))
})))
const energyRows = computed(() => rows.value.filter(row => row.showSummaryEnergy).map(row => ({
  row, energy: produceEnergy(row.r)
})))

function take(uid: string) {
  if (!selected.value.includes(uid)) selected.value = [...selected.value, uid]
  picking.value = false
}

function saveCustomToBox() {
  const uid = editing.value
  const draft = editingPanel.value
  if (!uid || !draft || !customs.value.some((item) => item.uid === uid)) return
  const created = box.create(memberDraftToBox(draft))
  selected.value = selected.value.map((id) => (id === uid ? created.uid : id))
  customs.value = customs.value.filter((item) => item.uid !== uid)
  editing.value = null
}
</script>

<template>
  <div :id="containerId" class="v6-section-stack">
    <section class="card v6-section-stack">
    <ToggleField v-model="activityEnabled" :label="translateUi('计入活动加成')" />
    <LevelSelector v-model="level" :levels="LEVELS" allow-original :label="translateUi('统一等级')" />
    <div class="seg">
      <button type="button" :class="{ on: settings.period === 'day' }" @click="settings.period = 'day'">{{ translateUi("每日") }}</button>
      <button type="button" :class="{ on: settings.period === 'week' }" @click="settings.period = 'week'">{{ translateUi("每周") }}</button>
    </div>
    <p class="muted">{{ translateUi("并排比较个体产量，同一行里最高的数字会高亮。按全天满活力计算；自身有帮手奖励时按 5 层。") }}</p>
    </section>
    <div class="cmp-board v6-card-grid compare-cards">
      <article v-for="row in rows" :key="row.uid" class="card cmp-col">
        <MemberCard
          :environment="calculationSettings"
          :poke-id="row.pokeId"
          :level="row.level"
          :nature="row.nature"
          :nature-minted="row.natureMinted"
          :subskills="row.subskills"
          :ingredient-slots="row.ingredientSlots"
          :skill-level="row.skillLevel"
          :mew-skill="row.mewSkill"
          :result="row.r"
          :show-summary-skill="row.showSummarySkill"
          :show-summary-energy="row.showSummaryEnergy"
          :shiny="row.shiny"
          :carry-mode="row.carryMode"
          :ribbon-hours="row.ribbonHours"
          :wake-energy="100"
          :helping-bonus="row.bonus"
          :label="row.name"
        />
        <section v-if="row.coverage.length" class="compare-coverage">
          <h4>{{ translateUi('食谱覆盖率') }}</h4>
          <p v-for="food in row.coverage" :key="food.key" class="member-line">
            <span><IngredientIcon :id="food.id" :name="food.name" small /> {{ gameText(food.name) }}</span>
            <b>{{ food.percent.toFixed(1) }}%</b>
          </p>
        </section>
        <span v-if="bestRows.has(row.uid)" class="chip">{{ translateUi("最高") }}</span>
        <div class="row">
          <button class="btn ghost" type="button" @click="editing = row.uid">{{ translateUi("编辑") }}</button>
          <button class="btn ghost" type="button" @click="copyRow(row.uid)">{{ translateUi("复制") }}</button>
          <button class="btn ghost" type="button" @click="remove(row.uid)">{{ translateUi("移除") }}</button>
        </div>
      </article>
      <article class="card cmp-col slot-card">
        <span class="slot-empty">＋</span>
        <button class="btn" type="button" @click="picking = true">{{ translateUi("从盒子") }}</button>
        <button class="btn ghost" type="button" @click="adding = true">{{ translateUi("自定义") }}</button>
      </article>
    </div>


    <div v-if="groupedRows.length" :class="{ 'v6-responsive-split': wide && energyRows.length }" :style="layoutStyle">
      <section class="v6-pane-main v6-section-stack">
        <article v-for="group in groupedRows" :key="group.key" class="card v6-section-stack">
          <h3>{{ gameText(group.label) }} · {{ translateUi(group.valueLabel) }}</h3>
          <div v-for="item in group.rows" :key="item.uid" class="compare-group-member">
            <PokeSprite :id="item.row.pokeId" :name="item.row.name" :shiny="item.row.shiny" />
            <div class="compare-group-text">
              <strong>{{ gameText(item.row.name) }}</strong>
              <PokemonSpecialtyMark :specialty="pokeById(item.row.pokeId)?.specialty" show-label />
              <span>{{ translateUi(group.valueLabel) }} {{ formatExpectation(item.value) }}<template v-if="group.key === '食材型'"> {{ translateUi('个') }}</template><template v-if="group.key === '技能型'"> {{ translateUi('次') }}</template></span>
            </div>
            <span v-if="bestRows.has(item.uid)" class="chip">{{ translateUi('最高') }}</span>
          </div>
        </article>
      </section>
      <section v-if="energyRows.length" class="v6-pane-detail v6-section-stack">
        <article v-for="entry in energyRows" :key="entry.row.uid" class="card v6-section-stack">
          <h3>{{ gameText(entry.row.name) }} · {{ translateUi(settings.period === 'week' ? '每周' : '每日') }}{{ translateUi('能量') }}</h3>
          <div class="member-line"><span>{{ translateUi('树果能量') }}</span><b>{{ formatExpectation(entry.row.r.berryEnergy) }}</b></div>
          <div class="member-line"><span>{{ translateUi('食材能量') }}</span><b>{{ entry.energy.unknownFoodEnergy ? translateUi('还未公布') : formatExpectation(entry.energy.ingredientEnergy) }}</b></div>
          <div v-if="entry.row.r.cooking" class="member-line"><span>{{ translateUi('实际料理期望') }}</span><b>{{ formatExpectation(entry.energy.foodEnergy) }}</b></div>
          <div class="member-line"><span>{{ translateUi('技能能量') }}</span><b>{{ formatExpectation(entry.row.r.skillEnergy) }}</b></div>
          <div class="member-line"><strong>{{ translateUi('总能量') }}</strong><b>{{ entry.energy.unknownFoodEnergy ? translateUi('还未公布') : formatExpectation(entry.energy.totalEnergy) }}</b></div>
        </article>
      </section>
    </div>

    <Dialog v-if="picking" :title="translateUi('加入比较')" @close="picking = false">
      <BoxPickerFilter :pokemon="box.withSpeciesData" v-slot="{ rows }">
        <button v-for="p in rows" :key="p.uid" class="data-row" type="button" @click="take(p.uid)">
          <PokeSprite :id="p.pokeId" :name="boxLabel(p)" :shiny="p.shiny" :ribbon-hours="p.tune?.ribbonHours" />
          <span>{{ boxLabel(p) }} Lv.{{ p.level }} · {{ p.nature }}</span>
        </button>
      </BoxPickerFilter>
        <p v-if="!box.pokemon.length" class="muted">{{ translateUi("盒子是空的，可以用自定义面板。") }}</p>
        <p v-else-if="!box.withSpeciesData.length" class="muted">{{ translateUi("暂无满足条件的宝可梦") }}</p>
    </Dialog>

    <SpeciesSheet v-if="adding" @close="adding = false" @pick="addCustom" />

    <Dialog v-if="editingPanel" variant="drawer"
      :title="translateUi(customs.some(item => item.uid === editing) ? '自定义面板' : '编辑个体')" @close="editing = null">
      <MemberEditor v-model="editingPanel" @copy="duplicateEditing" @remove="remove(editing ?? '')" />
      <template #footer>
        <button v-if="customs.some((item) => item.uid === editing)" class="btn" type="button" :disabled="[151, 491].includes(editingPanel.pokeId) && editingPanel.ingredientSlots[0] == null" @click="saveCustomToBox">{{ translateUi("保存到盒子") }}</button>
        <button class="btn" type="button" :disabled="[151, 491].includes(editingPanel.pokeId) && editingPanel.ingredientSlots[0] == null" @click="editing = null">{{ translateUi("完成") }}</button>
      </template>
    </Dialog>
  </div>
</template>

<style scoped>

.compare-cards { --v6-card-min-width: 340px; align-items: stretch; }
.compare-cards > .cmp-col { min-width: 0; text-align: left; }
.compare-group-member { display: flex; align-items: flex-start; gap: 8px; min-width: 0; }
.compare-group-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; overflow-wrap: anywhere; }
.compare-group-member .chip { flex: 0 0 auto; }

.compare-coverage {
  border-top: 1px solid var(--line);
  padding-top: 8px;
  font-variant-numeric: tabular-nums;
}
.compare-coverage h4 {
  margin: 0 0 4px;
  font-size: var(--font-12);
}
</style>
