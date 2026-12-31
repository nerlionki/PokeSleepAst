<script setup lang="ts">
import { formatExpectation } from '../../ui/expectation'
import TimeField from '../shared/TimeField.vue'
import Dialog from '#platform/Dialog.vue'
import { gameText, t as translateUi } from '../../ui/i18n'


import { INPUT_RANGES } from '../../calc/inputRanges'
const INPUT_LIMITS = INPUT_RANGES.ScorePlanPane

import clientDefaults from '../../data/client-defaults.resource'

import ProgressDialog from '../shared/ProgressDialog.vue'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { rosterError } from '../../calc/scoreOptimizer'
import { scoreSearchLimit, rankedSolutions } from '../../calc/scoreSearch'
import { useScorePlan } from '#platform/scorePlan'
import { showValidationError } from '#platform/confirm'
import { loadJson, saveJson } from '../../storage'
import { useBoxStore } from '../../stores/box'
import { useRosterStore } from '../../stores/roster'
import { useSettingsStore } from '../../stores/settings'
import type { BoxPokemon } from '../../types'
import { teamRestrictionError } from '../../calc/teamRestrictions'
import { itemById, ITEM_ROLES } from '../../calc/itemCatalog'
import { ISLANDS, islandById } from '../../calc/data'
import { ingredientLabel, recipeById } from '../../calc/catalogIds'
import { boxLabel, boxMatches, EMPTY_BOX_QUERY } from '../../calc/boxFilter'
import type { PokemonSpecialty } from '../../calc/pokemonCategories'
import SpecialtyFilter from '../pokemon/SpecialtyFilter.vue'
import { defaultScoreOptions, normalizeScoreOptions, scoreBounds, scoreCandidates, scoreTime, validateScoreOptions, type ScoreGoal, type ScoreOptions } from '../../calc/scorePlan'
import PokeSprite from '../shared/PokeSprite.vue'
import ScoreEnergyChart from './ScoreEnergyChart.vue'
import ScoreRoster from './ScoreRoster.vue'
import PlanningInventory from './PlanningInventory.vue'
import ToggleField from '../shared/ToggleField.vue'
import { useDataPaneLayout } from '../../composables/useDataPaneLayout'
const { containerId, layoutStyle } = useDataPaneLayout()
const components_team_ScorePlanPane_config_clientDefaults = clientDefaults.modules.components_team_ScorePlanPane


const box = useBoxStore(), settings = useSettingsStore()
const roster = useRosterStore()
const pillowId = ITEM_ROLES.energyPillow
const pillowAvailable = pillowId != null && Boolean(itemById(pillowId)?.useEffect)
const options = ref(defaultScoreOptions(settings.scoreSettings))
const ready = ref(components_team_ScorePlanPane_config_clientDefaults["readyInitial"]), advanced = ref(components_team_ScorePlanPane_config_clientDefaults["advancedInitial"]), selected = ref(components_team_ScorePlanPane_config_clientDefaults["selectedInitial"]), actionDay = ref(components_team_ScorePlanPane_config_clientDefaults["actionDayInitial"])
const loadError = ref('')
const optionsStorageKey = 'score-options-v2'
const island = computed({
  get: () => settings.scoreSettings.island,
  set: value => { settings.scoreEnvironment.island = value },
})
const goodCamp = computed({
  get: () => settings.scoreSettings.goodCamp,
  set: value => { settings.scoreEnvironment.goodCamp = value },
})
const category = computed({
  get: () => settings.scoreSettings.mealCategory,
  set: value => { settings.scoreEnvironment.mealCategory = value },
})
watch(category, value => { options.value.category = value }, { flush: 'sync' })
const baselineStorageKey = 'score-baseline-team'
const baselineId = ref('')
const baselines = computed(() => roster.teamList().flatMap(team => {
  const members: BoxPokemon[] = []
  for (const uid of team.slots) {
    if (!uid) continue
    const boxed = box.pokemon.find(member => member.uid === uid)
    const custom = team.customs.find(member => member.uid === uid)
    const member = boxed ?? (custom && { ...custom, name: '', napping: false })
    if (!member) return []
    members.push({ ...member, tune: team.tunes[uid] ?? member.tune })
  }
  if (!members.length || teamRestrictionError(members) || scoreCandidates(members).excluded.length) return []
  return [{ id: team.id, name: team.name, members }]
}))
const baseline = computed(() => baselines.value.find(team => team.id === baselineId.value))
const request = () => ({ allGoals: true, timezoneOffsetMinutes: options.value.carryMeals ? new Date().getTimezoneOffset() : undefined, settings: settings.scoreSettings, box: box.pokemon, options: options.value, baseline: baseline.value })
const { busy, error, notice, result: rawResult, progress, dirty, calculate, restore, pause, resume, canResume } = useScorePlan(request)
const inputError = computed(() => loadError.value || validateScoreOptions(options.value, settings.scoreSettings) ||
  (options.value.fixed?.length || options.value.excluded?.length ? rosterError(request()) : ''))
const goalOptions = [
  { id: 'maximum', label: '极限冲分' },
  { id: 'stable', label: '稳定冲分' },
  { id: 'easy', label: '轻松冲分' },
] as const
const goal = computed({
  get: () => options.value.goal ?? 'maximum',
  set: (value: ScoreGoal) => { options.value.goal = value },
})
const recommendations = computed(() => {
  const solutions = rawResult.value?.solutions
  if (!solutions?.length) return []
  return goalOptions.map(({ id, label }) => {
    const best = rankedSolutions(solutions, id)[0]!
    return { id, label, mean: best.mean, variance: best.variance, p10: best.p10 ?? best.min,
      swaps: formatExpectation(best.averageSwaps ?? 0) }
  })
})
function showRecommendation(id: ScoreGoal) {
  goal.value = id
  selected.value = 0
}
const result = computed(() => {
  const raw = rawResult.value
  if (!raw) return null
  return { ...raw, options: { ...raw.options, goal: goal.value }, solutions: rankedSolutions(raw.solutions,goal.value) }
})
const swapLimit = computed({
  get: () => options.value.maxSwaps ?? '',
  set: (value: string | number) => { options.value.maxSwaps = value === '' ? null : Number(value) },
})
const selecting = ref<'fixed' | 'excluded' | null>(null)
const query = ref('')
const specialties = ref<PokemonSpecialty[]>([])
const page = ref(0)
const pageSize = 12
const allowed = computed(() => new Set(scoreCandidates(box.pokemon).candidates.map(p => p.uid)))
const choices = computed(() => {
  const needle = query.value.trim().toLowerCase()
  return box.pokemon.map((p, i) => ({ p, label: memberLabel(p, i) })).filter(({p,label}) =>
    (!specialties.value.length || boxMatches(p, { ...EMPTY_BOX_QUERY, specialty: specialties.value })) &&
    allowed.value.has(p.uid) && !options.value.fixed?.includes(p.uid) && !options.value.excluded?.includes(p.uid) &&
    (!needle || label.toLowerCase().includes(needle) || boxLabel({pokeId:p.pokeId}).toLowerCase().includes(needle)))
})
const visibleChoices = computed(() => choices.value.slice(page.value * pageSize, (page.value + 1) * pageSize))
function memberLabel(p: BoxPokemon, index: number) {
  return '#' + (index + 1) + ' ' + boxLabel(p) + ' · Lv.' + p.level + ' · ' + gameText(p.nature)
}
function chosenName(uid: string) {
  const index = box.pokemon.findIndex(p => p.uid === uid)
  return index < 0 ? translateUi('已移出 Box') : memberLabel(box.pokemon[index]!, index)
}
function openPicker(kind: 'fixed' | 'excluded') {
  specialties.value = []
  query.value = ''
  page.value = 0
  selecting.value = kind
}
function choose(uid: string) {
  const key = selecting.value
  if (!key || (key === 'fixed' && (options.value.fixed?.length ?? 0) >= 4)) return
  options.value[key] = [...(options.value[key] ?? []), uid]
  selecting.value = null
}
function removeChoice(key: 'fixed' | 'excluded', uid: string) {
  options.value[key] = options.value[key]?.filter(id => id !== uid)
}
const memberKinds = ['fixed', 'excluded'] as const
const detailsOpen = ref(false)
const goalHints = {
  maximum: '优先选择平均新增能量最高的方案。',
  stable: '从平均总能量严格高于轻松冲分的方案中，选择新增能量方差最小的方案。轻松冲分均分最高时（含并列），直接沿用该方案。',
  easy: '在平均新增能量达到最佳方案95%的入围方案中，优先选择平均换队最少的方案。',
}
watch([query, specialties], () => { page.value = 0 })
const foodCount = computed(() => Object.values(options.value.bag).reduce((sum, n) => sum + (Number(n) || 0), 0))
const environment = computed(() => [
  translateUi('{island} · 岛屿加成 {bonus}%', {
    island: gameText(islandById(settings.scoreSettings.island)?.name ?? ''),
    bonus: Math.round(settings.scoreSettings.areaBonus * 100),
  }),
  translateUi(settings.scoreSettings.goodCamp ? '已开露营券' : '未开露营券'),
].join(' · '))
const solution = computed(() => result.value?.solutions[selected.value])
const recommendedRosters = computed(() => {
  const selectedPlan = solution.value
  const config = result.value?.options
  if (!selectedPlan || !config) return []
  const { policy, trace } = selectedPlan
  const count = config.splitSleep ? 2 : 1
  const rows: { label: string, members: string[] }[] = []
  if (policy.rotation) {
    // Only show rosters that actually made it onto the schedule. A switch
    // cap may have removed some of the proposed day or night assignments.
    const seen = new Set<string>()
    for (const segment of trace.segments) {
      const key = JSON.stringify([segment.purpose,...[...segment.members].sort()])
      if (seen.has(key)) continue
      seen.add(key)
      rows.push({ label: translateUi(segment.purpose), members: segment.members })
    }
  } else {
    policy.day.forEach((members,i) => rows.push({ members,
      label: i === 0 ? translateUi("白天树果／技能阶段") : translateUi("白天食材阶段") }))
    policy.sleep.slice(0,count).forEach((members,i) => rows.push({ members,
      label: translateUi("睡眠生产队 {arg1}", { arg1: String(i + 1) }) }))
  }
  if (config.device && config.maxSwaps == null && policy.switchCap == null && !config.minStay) {
    policy.settle.slice(0,count).forEach((members,i) => rows.push({ members,
      label: translateUi("外设结算队 {arg1}", { arg1: String(i + 1) }) }))
  }
  return rows
})
const priorityRecipes = computed(() => {
  const policy = solution.value?.policy
  if (!policy) return []
  const planned = policy.weeklyRecipes ? [...new Set(Object.values(policy.weeklyRecipes))] : policy.mealRecipeIds
  return planned?.length ? planned : [policy.weeklyRecipes ? null : policy.recipeId]
})
const baselineDelta = computed(() => {
  const comparison = result.value?.baseline?.solution
  const current = solution.value
  if (!comparison || !current) return []
  return (['mean', 'berry', 'zone', 'skill', 'cooking'] as const).map((key, index) => ({
    label: ['· 平均新增', '树果', '· 领域加成', '· 直接技能', '· 料理'][index]!,
    value: current[key] - comparison[key],
  }))
})
const mealDistribution = computed(() => Object.entries(solution.value?.mealDistribution ?? {}).map(([id, counts]) => {
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0)
  return { id, name: gameText(recipeById(Number(id))?.name ?? id),
    entries: Object.entries(counts).map(([count, samples]) => ({
      count, percent: total ? (100 * samples / total).toFixed(1) : '0',
    })) }
}))
// Baseline evaluation can still be running after the last scheduled control.
const percent = computed(() => Math.min(busy.value ? 99 : 100, Math.floor(progress.value.completed / Math.max(1, progress.value.total) * 100)))
const displayTime = (minute: number) => scoreTime(minute, translateUi)
const boundLabel = computed(() => { const b = scoreBounds(options.value); return `${displayTime(b.start)} — ${b.end === 10320 ? translateUi('下周一 03:59') : displayTime(b.end)}` })
const name = (uid: string) => { const p = box.pokemon.find(p => p.uid === uid); return p ? boxLabel(p) : uid }
const number = (value: number) => Math.round(value).toLocaleString('zh-CN')
function varianceText(value: number) {
  if (!Number.isFinite(value)) return '—'
  if (value > 0 && value < 1) return String(Number(value.toPrecision(3)))
  return value.toLocaleString('zh-CN', { maximumFractionDigits: 2 })
}
const varianceLabel = (value: number) => translateUi('方差 {value}', { value: varianceText(value) })
const foods = (bag: Record<string, number>) => Object.entries(bag).filter(([, count]) => count > 0).map(([key, count]) => `${gameText(ingredientLabel(key))} ×${count}`).join('、') || translateUi('无')
const actions = computed(() => solution.value?.trace.actions.filter(a => Math.floor((a.minute - 240) / 1440) === actionDay.value) ?? [])
const daySegments = computed(() => solution.value?.trace.segments.filter(s => s.start < (actionDay.value + 1) * 1440 + 240 && s.end > actionDay.value * 1440 + 240) ?? [])
const scoreLabel = computed(() => {
  const config = result.value?.options
  if (!config) return ''
  const { start, end } = scoreBounds(config)
  return translateUi(start === 240 && end === 10320 ? '预计周分' : '预计期末能量')
})
const energyChart = computed(() => {
  const plan = solution.value
  if (!plan) return null
  // The zone bonus is earned on psychic-type berries. Include it once in their slice.
  const parts = [
    { label: '树果能量', value: plan.berry + plan.zone, color: '#49b991' },
    { label: '技能能量', value: plan.skill, color: '#8985e6' },
    { label: '料理能量', value: plan.cooking, color: '#efa654' },
  ]
  const total = parts.reduce((sum, part) => sum + part.value, 0)
  let edge = 0
  const stops: string[] = []
  const slices = parts.map(part => {
    const percent = total > 0 ? part.value / total * 100 : 0
    const start = edge
    edge += percent
    if (percent > 0) stops.push(part.color + ' ' + start + '%', part.color + ' ' + edge + '%')
    return { ...part, percent: percent.toFixed(1) }
  })
  return { slices, background: stops.length ? 'conic-gradient(' + stops.join(', ') + ')' : 'var(--line)' }
})
const advancedChanged = computed(() => {
  const defaults = defaultScoreOptions(settings.scoreSettings)
  return ['maxSwaps', 'minStay', 'startDay', 'startTime', 'days', 'collectMinutes', 'precision', 'splitSleep', 'device', 'initialPot', 'initialCrit', 'initialZone', 'initialJuice', 'useJuice', 'initialPillows', 'usePillows', 'sleeps', 'meals', 'carryMeals', 'dayStart', 'dayEnd', 'initialDisguise']
    .some(key => JSON.stringify(options.value[key as keyof ScoreOptions]) !== JSON.stringify(defaults[key as keyof ScoreOptions]))
})
onMounted(async () => {
  try {
    const current = await loadJson<Partial<ScoreOptions> | null>(optionsStorageKey, null)
    const legacy = current ? null : await loadJson<Partial<ScoreOptions> | null>('score-options-v1', null)
    baselineId.value = await loadJson(baselineStorageKey, '')
    const saved = current ?? legacy
    if (settings.scoreEnvironment.mealCategory == null && saved?.category) category.value = saved.category
    options.value = normalizeScoreOptions({ ...saved, category: category.value }, settings.scoreSettings)
    if (legacy || current && JSON.stringify([current.bag, current.unresolvedBag]) !== JSON.stringify([options.value.bag, options.value.unresolvedBag])) {
      await saveJson(optionsStorageKey, options.value)
    }
    // 先完成配置恢复引起的 watcher，避免它误取消刚恢复的微信任务。
    await nextTick()
    await restore()
  } catch (cause) {
    loadError.value = cause instanceof Error ? cause.message : '无法读取冲分规划设置'
  } finally {
    ready.value = true
  }
})
watch(options, value => { if (ready.value && !loadError.value) void saveJson(optionsStorageKey, value) }, { deep: true })
watch(baselineId, value => { if (ready.value && !loadError.value) void saveJson(baselineStorageKey, value) })
watch([rawResult, goal], ([value, target], [previous, previousTarget]) => {
  // Finishing the paired controls updates the same ranked plans in place.
  if (value && previous && target === previousTarget) return
  selected.value = 0
  actionDay.value = value?.options.startDay ?? options.value.startDay
  if (!value) detailsOpen.value = false
})
function reset() {
  settings.scoreEnvironment = { mealCategory: settings.settings.mealCategory }
  loadError.value = ''
  options.value = { ...defaultScoreOptions(settings.scoreSettings), bag: { ...options.value.bag }, unresolvedBag: { ...options.value.unresolvedBag }, initialStrength: options.value.initialStrength }
}
function start() {
  if (busy.value || !ready.value) return
  const reason = inputError.value || (!box.pokemon.length ? '请先在 Box 添加宝可梦，再开始规划。' : '')
  if (reason) { showValidationError(translateUi(reason)); return }
  const { candidates, excluded } = scoreCandidates(box.pokemon)
  if (!candidates.length) {
    const reasons = [...new Set(excluded.map(item => translateUi(item.reason)))]
    showValidationError([translateUi('Box 中没有可参与规划的个体，请先添加并确认生产资料'), ...reasons].join('\n'))
    return
  }
  void calculate()
}
const mealSlots = [0, 1, 2] as const
const mealLabels = ['早餐', '午餐', '晚餐'] as const
function carriedLabel(slot: number) {
  return translateUi('补吃昨天的{meal}', { meal: translateUi(mealLabels[slot]!) })
}
</script>

<template>
  <div class="v6-layout-wide v6-section-stack score-plan">
    <div :id="containerId" :style="layoutStyle" class="v6-responsive-split score-input-layout">
      <div class="v6-pane-main v6-section-stack">
    <article class="card stack score-inputs">
      <h3>{{ translateUi("本周环境") }}</h3>
      <p>{{ translateUi("安排本周的队伍轮换、睡眠和料理，比较平均总能量。") }}</p>
      <div class="row score-basics">
        <div class="field">
          <label for="score-island">{{ translateUi("计算营地") }}</label>
          <select id="score-island" v-model="island">
            <option v-for="area in ISLANDS" :key="area.id" :value="area.id">{{ gameText(area.name) }}</option>
          </select>
        </div>
        <div class="field">
          <label for="score-category">{{ translateUi("本周料理类型") }}</label>
          <select id="score-category" v-model="category">
            <option value="all">{{ translateUi("全部料理") }}</option>
            <option value="curry">{{ translateUi("咖喱、浓汤") }}</option>
            <option value="salad">{{ translateUi("沙拉") }}</option>
            <option value="dessert">{{ translateUi("点心、饮料") }}</option>
          </select>
        </div>
      </div>
      <ToggleField v-model="goodCamp" label="优质露营券" />
      <p class="muted">{{ environment }} · Box {{ box.pokemon.length }} {{ translateUi("只") }}</p>
    </article>
    <article class="card stack score-inputs">
      <h3>{{ translateUi('冲分目标') }}</h3>
      <div class="field">
        <label for="score-goal">{{ translateUi('目标') }}</label>
        <select id="score-goal" v-model="goal">
          <option v-for="item in goalOptions" :key="item.id" :value="item.id">{{ translateUi(item.label) }}</option>
        </select>
        <p class="muted">{{ translateUi(goalHints[goal]) }}</p>
      </div>
      <div v-for="kind in memberKinds" :key="kind" class="stack">
        <button class="btn ghost score-selection-summary" type="button" :disabled="!ready || (kind === 'fixed' && (options.fixed?.length ?? 0) >= 4)" @click="openPicker(kind)">
          <span>{{ translateUi(kind === 'fixed' ? '固定成员' : '排除成员') }}</span>
          <span class="muted">＋ {{ options[kind]?.length ?? 0 }}{{ kind === 'fixed' ? ' / 4' : '' }}</span>
        </button>
        <button v-for="uid in options[kind]" :key="uid" type="button" class="btn ghost score-choice" @click="removeChoice(kind, uid)">
          {{ chosenName(uid) }} ×
        </button>
      </div>
      <p class="muted">{{ translateUi('固定成员全程在队，含睡眠。点选已选成员可移除。') }}</p>
      <p v-if="options.maxSwaps != null || options.minStay" class="muted">
        {{ translateUi('每日换队上限 {limit} · 最短间隔 {minutes} 分钟', { limit: options.maxSwaps ?? '∞', minutes: options.minStay ?? 0 }) }}
      </p>
      <Dialog v-if="selecting" :title="translateUi(selecting === 'fixed' ? '固定成员' : '排除成员')" @close="selecting = null">
        <div class="stack">
          <input v-model="query" class="picker-search" type="text" :aria-label="translateUi('搜索名称或 Box 序号')" :placeholder="translateUi('搜索名称或 Box 序号')" />
          <SpecialtyFilter v-model="specialties" />
          <button v-for="row in visibleChoices" :key="row.p.uid" class="btn ghost score-choice" type="button" @click="choose(row.p.uid)">
            <PokeSprite :id="row.p.pokeId" :name="boxLabel(row.p)" :shiny="row.p.shiny" />
            <span>{{ row.label }}</span>
          </button>
          <p v-if="!visibleChoices.length" class="muted">{{ translateUi('没有可选成员') }}</p>
          <div v-if="choices.length > pageSize" class="row">
            <button class="btn ghost" type="button" :disabled="page === 0" @click="page--">‹</button>
            <span>{{ page+1 }} / {{ Math.ceil(choices.length/pageSize) }}</span>
            <button class="btn ghost" type="button" :disabled="(page+1)*pageSize >= choices.length" @click="page++">›</button>
          </div>
        </div>
      </Dialog>
    </article>
      </div>
      <div class="v6-pane-detail v6-section-stack">
    <article class="card stack score-inputs">
      <h3 class="score-bound">{{ boundLabel }}</h3>
      <div class="row score-basics">
        <div class="field"><label for="score-initial">{{ translateUi("卡比兽初始能量") }}</label><input id="score-initial" v-model.number="options.initialStrength" type="number" :min="INPUT_LIMITS.score_initial.min" :step="INPUT_LIMITS.score_initial.step" inputmode="numeric"></div>
      </div>
      <PlanningInventory v-model:bag="options.bag" v-model:unresolved="options.unresolvedBag" :disabled="!ready" :initially-open="components_team_ScorePlanPane_config_clientDefaults.inventoryInitial" />
      <p v-if="!foodCount" class="muted">{{ translateUi("尚无初始食材，早餐只能使用开始后实际收取的产物。") }}</p>
      <button class="btn ghost score-selection-summary" type="button" aria-haspopup="dialog" @click="advanced = true"><span>{{ translateUi("详细设置") }}{{ advancedChanged ? " " + translateUi("· 已调整") : '' }}</span><span aria-hidden="true">›</span></button>
      <Dialog v-if="advanced" :title="translateUi('详细设置')" @close="advanced = false">
        <div class="stack score-details">
        <h4>{{ translateUi("规划周期与操作") }}</h4>
        <div class="row">
          <div class="field"><label for="score-day">{{ translateUi("开始星期") }}</label><select id="score-day" v-model.number="options.startDay" @change="options.days = Math.min(options.days, INPUT_LIMITS.score_days.max - options.startDay)"><option v-for="(day, i) in ['周一','周二','周三','周四','周五','周六','周日']" :key="day" :value="i">{{ translateUi(day) }}</option></select></div>
          <div class="field"><label for="score-time">{{ translateUi("开始时刻") }}</label><TimeField id="score-time" v-model="options.startTime" /></div>
          <div class="field"><label for="score-days">{{ translateUi("覆盖天数") }}</label><input id="score-days" v-model.number="options.days" type="number" :min="INPUT_LIMITS.score_days.min" :max="7 - options.startDay"></div>
        </div>
        <div class="row">
          <div class="field"><label for="score-interval">{{ translateUi("白天收菜间隔（分钟）") }}</label><input id="score-interval" v-model.number="options.collectMinutes" type="number" :min="INPUT_LIMITS.score_interval.min" :max="INPUT_LIMITS.score_interval.max"></div>
          <div class="field"><label for="score-precision">{{ translateUi("搜索精度") }}</label><select id="score-precision" v-model="options.precision"><option value="medium">{{ translateUi("中 · 最多 {count} 个方案", { count: scoreSearchLimit('medium', options, true) }) }}</option><option value="high">{{ translateUi("高 · 最多 {count} 个方案", { count: scoreSearchLimit('high', options, true) }) }}</option></select></div>
        </div>
        <div class="row">
          <div class="field"><label for="score-max-swaps">{{ translateUi('每日最多换队次数（留空不限）') }}</label>
            <input id="score-max-swaps" v-model="swapLimit" type="number" min="0" max="1440" /></div>
          <div class="field"><label for="score-min-stay">{{ translateUi('最短轮换间隔（分钟）') }}</label>
            <input id="score-min-stay" v-model.number="options.minStay" type="number" min="0" max="1440" /></div>
        </div>
        <p class="muted">{{ translateUi('04:00 重置次数，睡前、夜间和醒来换人均计入。上限为0时不换队。') }}</p>
        <div class="row"><div v-for="i in mealSlots" :key="i" class="field"><label :for="`score-meal-${i}`">{{ translateUi(mealLabels[i]) }}</label><TimeField :id="`score-meal-${i}`" v-model="options.meals[i]" /></div></div>
        <label class="score-check"><input v-model="options.carryMeals" type="checkbox"><span class="score-check-label">{{ translateUi("允许补吃昨天的餐次") }}</span></label>
        <p v-if="options.carryMeals" class="muted">{{ translateUi("按 UTC−11 的各餐结束时间截止。今天正餐优先，收菜时食材足够再补，每餐限补一次。") }}</p>
        <h4>{{ translateUi("睡眠与外设") }}</h4>
        <div class="row"><label class="score-check"><input v-model="options.splitSleep" type="checkbox"><span class="score-check-label">{{ translateUi("拆成两段睡眠") }}</span></label><label class="score-check"><input v-model="options.device" type="checkbox"><span class="score-check-label">{{ translateUi("使用外设") }}</span></label></div>
        <div v-if="options.device" class="row"><div class="field"><label for="score-day-start">{{ translateUi("白天分类开始") }}</label><TimeField id="score-day-start" v-model="options.dayStart" /></div><div class="field"><label for="score-day-end">{{ translateUi("白天分类结束") }}</label><TimeField id="score-day-end" v-model="options.dayEnd" /></div></div>
        <div v-for="(sleep, i) in options.sleeps.slice(0, options.splitSleep ? 2 : 1)" :key="i" class="stack score-sleep">
          <p><strong>{{ options.splitSleep ? translateUi("第 {arg1} 段睡眠", { arg1: String(i + 1) }) : translateUi("整觉") }}</strong></p>
          <div class="row"><div class="field"><label :for="`score-sleep-start-${i}`">{{ translateUi("入睡") }}</label><TimeField :id="`score-sleep-start-${i}`" v-model="sleep.start" /></div><div class="field"><label :for="`score-sleep-end-${i}`">{{ translateUi("醒来") }}</label><TimeField :id="`score-sleep-end-${i}`" v-model="sleep.end" /></div></div>
          <template v-if="options.device">
            <div class="row">
              <div class="field"><label :for="`score-class-${i}`">{{ translateUi("睡眠分类") }}</label><select :id="`score-class-${i}`" v-model="sleep.classification"><option value="auto">{{ translateUi("按入睡时间自动判断") }}</option><option value="day">{{ translateUi("白天") }}</option><option value="night">{{ translateUi("夜间") }}</option></select></div>
              <div class="field"><label :for="`score-extreme-${i}`">{{ translateUi("睡眠期间操作") }}</label><select :id="`score-extreme-${i}`" v-model="sleep.extreme"><option value="auto">{{ translateUi("默认：白天允许，夜间关闭") }}</option><option value="on">{{ translateUi("开启极限模式") }}</option><option value="off">{{ translateUi("不收菜") }}</option></select></div>
            </div>
            <div class="row"><div class="field"><label :for="`score-sleep-collect-${i}`">{{ translateUi("睡眠收菜间隔（0 为不收菜）") }}</label><input :id="`score-sleep-collect-${i}`" v-model.number="sleep.collectMinutes" type="number" :min="INPUT_LIMITS.sleep_collectMinutes.min" :max="INPUT_LIMITS.sleep_collectMinutes.max"></div><div class="field"><label :for="`score-settle-${i}`">{{ translateUi("醒来后多久结算（分钟）") }}</label><input :id="`score-settle-${i}`" v-model.number="sleep.settleDelay" type="number" :min="INPUT_LIMITS.sleep_settleDelay.min" :max="INPUT_LIMITS.sleep_settleDelay.max"></div></div>
          </template>
        </div>
        <h4>{{ translateUi("已有技能加成与道具") }}</h4>
        <div class="row">
          <div class="field"><label for="score-crit">{{ translateUi("技能暴击加成（%）") }}</label><input id="score-crit" v-model.number="options.initialCrit" type="number" :min="INPUT_LIMITS.score_crit.min" :max="INPUT_LIMITS.score_crit.max"></div>
          <div class="field"><label for="score-pot">{{ translateUi("技能额外锅容量") }}</label><input id="score-pot" v-model.number="options.initialPot" type="number" :min="INPUT_LIMITS.score_pot.min" :max="INPUT_LIMITS.score_pot.max"></div>
          <div class="field"><label for="score-zone">{{ translateUi("已有树果领域（%）") }}</label><input id="score-zone" v-model.number="options.initialZone" type="number" :min="INPUT_LIMITS.score_zone.min" :max="INPUT_LIMITS.score_zone.max" :step="INPUT_LIMITS.score_zone.step"></div>
        </div>
        <div class="row"><div class="field"><label for="score-juice">{{ translateUi("已有树果汁（个）") }}</label><input id="score-juice" v-model.number="options.initialJuice" type="number" :min="INPUT_LIMITS.score_juice.min" :max="INPUT_LIMITS.score_juice.max"></div><label class="score-check"><input v-model="options.useJuice" type="checkbox"><span class="score-check-label">{{ translateUi("允许规划使用树果汁") }}</span></label></div>
        <div v-if="pillowAvailable" class="row">
          <div class="field"><label for="score-pillow">{{ translateUi("已有活力枕头（个）") }}</label><input id="score-pillow" v-model.number="options.initialPillows" type="number" min="0" step="1"></div>
          <label class="score-check"><input v-model="options.usePillows" type="checkbox"><span class="score-check-label">{{ translateUi("允许规划使用活力枕头") }}</span></label>
        </div>
        <template v-if="box.pokemon.some(p => !p.napping && p.pokeId === 778)">
          <h4>{{ translateUi("画皮初始状态") }}</h4>
          <label v-for="p in box.pokemon.filter(p => !p.napping && p.pokeId === 778)" :key="p.uid" class="score-check"><input :model-value="options.initialDisguise[p.uid] ?? true" :checked="options.initialDisguise[p.uid] ?? true" type="checkbox" @change="options.initialDisguise[p.uid] = ($event.target as HTMLInputElement).checked"><span class="score-check-label">{{ boxLabel(p) }} {{ translateUi("· 画皮仍可大成功") }}</span></label>
        </template>
        </div>
        <template #footer>
          <button class="btn ghost" type="button" @click="reset">{{ translateUi("恢复默认设置，保留初始能量与食材") }}</button>
        </template>
      </Dialog>
      <p v-if="inputError" class="amber" role="alert">{{ translateUi(inputError) }}</p>
      <p v-if="!box.pokemon.length" class="muted">{{ translateUi("请先在 Box 添加宝可梦，再开始规划。") }}</p>
      <div v-if="baselines.length" class="field">
        <label for="score-baseline">{{ translateUi("我的队伍") }}</label>
        <select id="score-baseline" v-model="baselineId">
          <option value="">{{ translateUi("无") }}</option>
          <option v-for="team in baselines" :key="team.id" :value="team.id">{{ team.name }}</option>
        </select>
      </div>
      <p v-if="canResume && !busy" class="muted">{{ translateUi('已完成 {done} / {total} 步', { done: progress.completed, total: progress.total }) }}</p>
      <div class="row">
        <button v-if="canResume && !busy" class="btn" type="button" :disabled="!ready" @click="resume()">{{ translateUi('继续规划') }}</button>
        <button class="btn" type="button" :disabled="busy || !ready" @click="start">{{ busy ? translateUi("正在规划 {arg1}%", { arg1: String(percent) }) : canResume ? translateUi('重新规划') : translateUi("开始规划") }}</button>
        <button v-if="busy && result" class="btn ghost" type="button" @click="pause">{{ translateUi('暂停规划') }}</button>
      </div>
      <ProgressDialog :open="busy && !result" :title="translateUi('正在计算冲分规划')" :progress="percent" stage="比较队伍与料理策略" :notice="notice"
        :detail="translateUi('已完成 {done} / {total} 步', { done: progress.completed, total: progress.total })" cancellable :cancel-text="progress.completed ? '暂停规划' : '取消规划'" @cancel="pause" />
      <p v-if="notice" role="status" class="muted">{{ translateUi(notice) }}</p><p v-if="error" role="alert" class="amber">{{ translateUi(error) }}</p>
    </article>
      </div>
    </div>
    <div v-if="result && solution" class="v6-section-stack score-results">
      <p v-if="dirty" class="amber" role="status">{{ translateUi("输入已变化，以下是上次规划结果，请重新规划。") }}</p>
      <article class="card stack" aria-live="polite">
        <div>
          <p class="muted">{{ translateUi('冲分目标') }} {{ translateUi('· 平均新增') }}</p>
          <div class="score-goals" role="group" :aria-label="translateUi('冲分目标')">
            <button v-for="item in recommendations" :key="item.id" class="score-goal" type="button"
              :class="{ active: goal === item.id && selected === 0 }" :aria-pressed="goal === item.id && selected === 0"
              @click="showRecommendation(item.id)">
              <span class="score-goal-name">{{ translateUi(item.label) }}</span>
              <strong class="score-goal-mean">{{ formatExpectation(item.mean) }}</strong>
              <span class="score-goal-tail">{{ item.id === 'stable' ? varianceLabel(item.variance) : 'P10 ' + number(item.p10) }}</span>
              <span class="score-goal-swaps">{{ translateUi('平均换队 {count} 次', { count: item.swaps }) }}</span>
            </button>
          </div>
        </div>
        <div class="score-header">
          <div>
            <p class="muted">{{ scoreLabel }}<span v-if="selected"> · {{ translateUi('方案') }} {{ selected + 1 }}</span></p>
            <strong class="score-total">{{ formatExpectation(result.options.initialStrength + solution.mean) }}</strong>
          </div>
          <button class="btn ghost" type="button" @click="detailsOpen = true">{{ translateUi("详情") }}</button>
        </div>
        <ScoreEnergyChart v-if="energyChart" :chart="energyChart" />
        <div v-for="(row, i) in recommendedRosters" :key="i" class="stack score-team">
          <strong>{{ row.label }}</strong>
          <ScoreRoster :members="row.members" />
        </div>
      </article>
      <Dialog v-if="detailsOpen" variant="drawer" :title="translateUi('规划详情')" @close="detailsOpen = false">
        <article class="card stack">
          <h3>{{ scoreLabel }} {{ formatExpectation(result.options.initialStrength + solution.mean) }}</h3>
          <ScoreEnergyChart v-if="energyChart" :chart="energyChart" />
        </article>
        <article class="card stack">
          <h3>{{ translateUi("操作时间表") }}</h3>
          <p class="muted">{{ translateUi('示例新增能量') }} {{ number(solution.trace.total) }}</p>
          <div class="field"><label for="score-action-day">{{ translateUi("查看日期") }}</label><select id="score-action-day" v-model.number="actionDay"><option v-for="(day, i) in ['周一','周二','周三','周四','周五','周六','周日','下周一结算']" :key="day" :value="i">{{ translateUi(day) }}</option></select></div>
          <div v-for="(segment, i) in daySegments" :key="`segment-${i}`" class="score-action stack">
            <p><strong>{{ displayTime(Math.max(segment.start, actionDay * 1440 + 240)) }} — {{ displayTime(Math.min(segment.end, (actionDay + 1) * 1440 + 240)) }}</strong> · {{ translateUi(segment.purpose) }}</p>
            <ScoreRoster :members="segment.members" />
          </div>
          <div v-for="(action, i) in actions" :key="i" class="score-action">
            <p><strong>{{ displayTime(action.minute) }}</strong> ·
              <span v-if="action.carriedSlot != null">{{ carriedLabel(action.carriedSlot) }} · </span>
              {{ action.itemId != null ? translateUi("使用{item}恢复 {amount} 活力", { item: gameText(action.text), amount: Number(action.energyRecovered?.toFixed(1) ?? 0) }) : translateUi(action.text) }}
              <span v-if="action.reason"> · {{ translateUi(action.reason) }}</span><span v-if="action.energy != null"> · {{ number(action.energy) }} {{ translateUi("能量") }}</span>
            </p>
            <ScoreRoster v-if="action.members?.length" :members="action.members" />
            <p v-if="action.energyBefore" class="muted">{{ translateUi("换队前活力") }} · {{ Object.entries(action.energyBefore).map(([uid, energy]) => name(uid) + ' ' + energy.toFixed(1)).join('、') }}</p>
            <p v-if="action.foods && Object.values(action.foods).some(n => n > 0)" class="muted">{{ foods(action.foods) }}</p>
          </div>
          <p v-if="!actions.length" class="muted">{{ translateUi("这一天没有安排操作。") }}</p>
        </article>
        <article class="card stack">
          <p v-if="goal === 'stable'">{{ translateUi('新增能量方差 {value} · 平均换队 {count} 次', { value: varianceText(solution.variance), count: formatExpectation(solution.averageSwaps ?? 0) }) }}</p>
          <p v-else>{{ translateUi('新增能量第10百分位 {energy} · 平均换队 {count} 次', { energy: number(solution.p10 ?? solution.min), count: formatExpectation(solution.averageSwaps ?? 0) }) }}</p>
          <p>{{ translateUi("初始") }} {{ number(result.options.initialStrength) }} {{ translateUi("＋ 平均新增") }} {{ formatExpectation(solution.mean) }}</p>
          <p class="muted">{{ solution.simulations }} {{ translateUi("次模拟的新增能量范围") }} {{ number(solution.min) }}–{{ number(solution.max) }}{{ translateUi("，标准差") }} {{ number(solution.deviation) }}{{ translateUi("。范围是本次样本的最小／最大值。") }}</p>
          <p v-if="result.baseline && (result.options.fixed?.length || result.options.excluded?.length)" class="muted">{{ translateUi('固定和排除仅影响推荐方案，对照队伍保持原有成员。') }}</p>
          <p v-if="result.baseline" class="muted">{{ translateUi("我的队伍") }} · {{ result.baseline.name }} {{ translateUi("· 平均新增") }} {{ formatExpectation(result.baseline.solution.mean) }}</p>
          <p v-if="baselineDelta.length" class="muted">
            <span v-for="entry in baselineDelta" :key="entry.label"> {{ translateUi(entry.label) }} {{ entry.value > 0 ? '+' : '' }}{{ formatExpectation(entry.value) }}</span>
          </p>
          <p v-if="busy" class="muted" role="status">{{ translateUi('正在规划 {arg1}%', { arg1: String(percent) }) }}</p>
          <template v-else>
            <p v-if="solution.sensitivity.length" class="muted">{{ translateUi('回退复核：') }}
              <span v-for="row in solution.sensitivity" :key="row.rollback" class="score-control">{{ row.rollback }} {{ translateUi('· 平均新增') }} {{ formatExpectation(row.mean) }}</span>
            </p>
            <p v-if="solution.withoutDecay" class="muted">{{ translateUi('无技能衰退对照') }} {{ translateUi('· 平均新增') }} {{ formatExpectation(solution.withoutDecay.mean) }}</p>
            <p class="muted">{{ translateUi("比较") }} {{ result.compared }} {{ translateUi("个方案，共") }} {{ result.simulations }} {{ translateUi("次模拟，用时") }} {{ (result.elapsedMs / 1000).toFixed(1) }} {{ translateUi("秒。") }}</p>
          </template>
          <div class="field"><label for="score-solution">{{ translateUi("比较其他方案") }}</label><select id="score-solution" v-model.number="selected"><option v-for="(s, i) in result.solutions" :key="i" :value="i">{{ translateUi("方案") }} {{ i + 1 }} {{ translateUi("· 平均新增") }} {{ formatExpectation(s.mean) }}{{ result.options.goal === 'stable' ? ' · ' + varianceLabel(s.variance) : result.options.goal === 'easy' ? ' · ' + translateUi('平均换队 {count} 次', {count: formatExpectation(s.averageSwaps ?? 0)}) : '' }}</option></select></div>
        </article>
        <article class="card stack">
          <p>{{ translateUi("优先") }} {{ priorityRecipes.map(id => gameText(recipeById(id)?.name ?? '当前可用料理')).join(' / ') }}{{ translateUi("；预留") }} {{ solution.policy.reserveMeals }} {{ translateUi("餐食材，白天至少间隔") }} {{ solution.policy.rotateMinutes }} {{ translateUi("分钟考虑轮换。") }}</p>
          <template v-if="mealDistribution.length">
            <h4>{{ translateUi("每日成菜次数分布") }}</h4>
            <p v-for="meal in mealDistribution" :key="meal.id" class="muted">
              {{ meal.name }} · {{ meal.entries.map(entry => translateUi("做成 {count} 餐 · {percent}%", entry)).join(' / ') }}
            </p>
          </template>
        </article>
      </Dialog>
    </div>
  </div>
</template>

<style scoped>
.score-plan, .score-input-layout, .score-inputs, .score-results { width: 100%; min-width: 0; }
.score-input-layout > .v6-pane-main, .score-input-layout > .v6-pane-detail { min-width: 0; }
.score-basics { display: grid; grid-template-columns: minmax(0, 1fr); }
.score-inputs h3 { margin: 0; overflow-wrap: anywhere; }
.score-bound { font-variant-numeric: tabular-nums; }
.score-selection-summary { display: flex; align-items: center; justify-content: space-between; width: 100%; min-height: 44px; text-align: start; gap: 8px; }
.score-selection-summary > span:first-child { min-width: 0; overflow-wrap: anywhere; }
.score-selection-summary > span:last-child { flex: none; font-variant-numeric: tabular-nums; }
.score-details h4 { margin: 14px 0 0; }
.score-sleep, .score-team, .score-action { padding: 12px 0; border-bottom: 1px solid var(--line); }
.score-goals { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.score-goal {
  display: grid; justify-items: center; flex: 1 1 150px; gap: 4px; min-width: 0; max-width: 100%; padding: 10px 4px;
  border: 1px solid var(--line); border-radius: var(--radius-control); background: var(--ink-2);
  color: var(--text); font-size: var(--font-12); line-height: 1.4; font-variant-numeric: tabular-nums;
  text-align: left; white-space: normal; overflow-wrap: anywhere;
}
.score-goal.active { border-color: var(--sage); background: rgba(var(--sage-rgb), 0.1); }
.score-goal.active .score-goal-name { color: var(--sage); }
.score-goal-name { font-size: var(--font-14); font-weight: 600; }
.score-goal-mean { font-size: var(--font-14); }
.score-goal-tail, .score-goal-swaps { color: var(--muted); }
.score-control { display: inline-block; margin-right: 12px; }
.score-header { flex-wrap: wrap; justify-content: space-between; display: flex; align-items: center; gap: 12px; }
.score-total { font-size: 28px; font-variant-numeric: tabular-nums; }
.score-plan p { margin: 0; overflow-wrap: anywhere; }
.score-choice { display: flex; align-items: center; gap: 8px; min-height: 44px; text-align: left; white-space: normal; }
.score-check { display: flex; align-items: center; gap: 12px; min-height: 44px; min-width: 0; }
.score-check-label { min-width: 0; overflow-wrap: anywhere; }
.score-goal { min-height: 44px; }
</style>
