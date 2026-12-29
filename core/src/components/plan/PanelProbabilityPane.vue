<script setup lang="ts">
import { formatExpectation } from '../../ui/expectation'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { NATURES, POKEDEX, SUBSKILLS, pokeById } from '../../calc/data'
import { boxLabel } from '../../calc/boxFilter'
import { friendTiers } from '../../calc/ingredients'
import { SUBSKILL_GATES } from '../../calc/member'
import { STAT_LABEL } from '../../calc/natureLabels'
import { cloneData } from '../../calc/dataClone'
import { calculatePanelProbability, firstRandomPanelFriendship, panelFriendshipTier, panelGoldMask, panelGoldSlotsEditable, panelIngredientSpreads, panelProbabilitySteps } from '../../calc/panelProbability'
import { useBoxStore } from '../../stores/box'
import { usePanelPlans } from '../../stores/panelPlans'
import { gameText, t } from '../../ui/i18n'
import PokePicker from '#platform/PokePicker.vue'
import Dialog from '#platform/Dialog.vue'
import PanelTargetConditionEditor from './PanelTargetConditionEditor.vue'
import LevelSelector from '../shared/LevelSelector.vue'
import type { PanelSkillGroup } from '../../calc/panelProbability'
import type { NatureStat } from '../../types'
import SubskillIcon from '../shared/SubskillIcon.vue'
import ToggleField from '../shared/ToggleField.vue'
import ProgressDialog from '../shared/ProgressDialog.vue'

const pokemonIds = POKEDEX.filter(row => friendTiers(row.medalGroup).length && row.ingredients.length >= 2 && row.ingredients.length <= 3).map(row => row.id)
const available = new Set(pokemonIds)
const store = usePanelPlans()
const route = useRoute()
const router = useRouter()
const box = useBoxStore()
const selection = ref('')
const result = ref<ReturnType<typeof calculatePanelProbability> | null>(null)
const busy = ref(false)
const progress = ref(0)
const failed = ref(false)
const savingWish = ref(false)
const wishFeedback = ref<'saved' | 'failed'>()
const customNaturesOpen = ref(false)
const draftGroup = ref<PanelSkillGroup | null>(null)
const targetSection = ref<'ingredients' | 'groups' | 'nature' | null>(null)
const targetTitles = { ingredients: '食材组合', groups: '副技能条件', nature: '性格过滤' } as const
function closeGroup() { draftGroup.value = null }
function toggleCustomNatures() { customNaturesOpen.value = !customNaturesOpen.value }
let calculation = 0
const pokemon = computed(() => pokeById(store.selected))
const plan = computed(() => store.plans[store.selected])
const selectedGroups = computed(() => (plan.value?.groups ?? []).filter(group => group.skills.length))
const savedWish = computed(() => store.wishes[store.selected])
const wishLimitReached = computed(() => !savedWish.value && store.wishCount >= store.wishLimit)
const importedSkills = computed(() => {
  const member = box.pokemon.find(row => row.uid === selection.value)
  const groups = selectedGroups.value
  if (!member || member.pokeId !== store.selected || !groups.every(group => group.mode === 'all' &&
    group.fromSlot === group.throughSlot && group.skills.length === 1 &&
    member.subskills?.[group.fromSlot] === group.skills[0])) return []
  return groups.map(group => group.skills[0])
})
const natureStats = [
  { stat: 'help', label: '帮速' },
  { stat: 'ingredient', label: '食材' },
  { stat: 'skill', label: '主技能' },
] as const
const allNatureNames = NATURES.map(nature => nature.name)
const activeNatures = computed(() => new Set(plan.value?.natures ?? allNatureNames))
const naturePresets = natureStats.map(({ stat, label }) => ({
  label,
  boosted: NATURES.filter(nature => nature.up === stat).map(nature => nature.name),
  reduced: NATURES.filter(nature => nature.down === stat).map(nature => nature.name),
}))
const natureBoosts = computed(() => {
  const selected = new Set(plan.value?.natures ?? [])
  return [...new Set(NATURES.flatMap(nature =>
    selected.has(nature.name) && nature.up ? [nature.up as NatureStat] : []
  ))]
})
const groupModeLabels = { all: '全部满足', minimum: '至少满足', exclude: '全部排除' } as const
const spreads = computed(() => pokemon.value ? panelIngredientSpreads(pokemon.value) : [])
const boxMembers = computed(() => box.pokemon.filter(member => available.has(member.pokeId)))
const tiers = computed(() => friendTiers(pokemon.value?.medalGroup))
const currentTier = computed(() => panelFriendshipTier(tiers.value, plan.value?.friendship ?? 0))
const availableGoldSlots = computed(() => panelGoldMask(currentTier.value, []))
const activeGoldSlots = computed(() => panelGoldMask(currentTier.value, plan.value?.goldSlots ?? []))
const canEditGoldSlots = computed(() => panelGoldSlotsEditable(currentTier.value))
const firstRandomFriendship = computed(() => firstRandomPanelFriendship(store.selected))
const invalid = computed(() => !plan.value ||
  !Number.isSafeInteger(plan.value.friendship) || plan.value.friendship < firstRandomFriendship.value ||
  !Number.isSafeInteger(plan.value.catches) || plan.value.catches < 1)

onMounted(async () => {
  await store.hydrate()
  const id = available.has(store.selected) ? store.selected : pokemonIds[0]
  if (id !== undefined) store.choose(id)
  restoreRoutedWish()
})
watch(() => route.query.recruitment, restoreRoutedWish)
watch(plan, () => { result.value = null; failed.value = false; wishFeedback.value = undefined; cancel() }, { deep: true, flush: 'sync' })
onBeforeUnmount(cancel)

function choose(id: number) {
  selection.value = ''
  customNaturesOpen.value = false
  store.choose(id)
}

function restoreRoutedWish() {
  const id = Number(route.query.recruitment)
  if (available.has(id) && store.wishes[id]) {
    choose(id)
    store.restoreWish(id)
    const query = { ...route.query }
    delete query.recruitment
    void router.replace({ path: route.path, query })
  }
}

async function saveRecruitmentWish() {
  if (savingWish.value || wishLimitReached.value || !plan.value) return
  const id = store.selected
  savingWish.value = true
  wishFeedback.value = undefined
  try {
    const saved = await store.saveWish(id)
    if (store.selected === id && !wishLimitReached.value) wishFeedback.value = saved ? 'saved' : 'failed'
  } finally {
    savingWish.value = false
  }
}

function importMember() {
  const member = boxMembers.value.find(row => row.uid === selection.value)
  if (!member) return
  store.choose(member.pokeId)
  const next = store.plans[member.pokeId]!
  const missing = new Set(member.ocrMissing ?? [])
  next.natures = member.natureMinted || missing.has('nature') || !NATURES.some(row => row.name === member.nature)
    ? null : [member.nature]
  const ingredientOptions = spreads.value.filter(spread => spread.slots.every((slot, index) => {
    const selected = member.ingredientSlots?.[index]
    return selected == null || missing.has(index === 0 ? 'ingredient0' : index === 1 ? 'ingredient1' : 'ingredient2') || slot.index === selected
  }))
  next.ingredients = ingredientOptions.length === spreads.value.length ? [] : ingredientOptions.map(spread => spread.key)
  next.groups = (member.subskills ?? []).slice(0, SUBSKILL_GATES.length).flatMap((id, slot) =>
    SUBSKILLS.some(skill => skill.id === id) ? [{ skills: [id], fromSlot: slot, throughSlot: slot, mode: 'all' as const, minimum: 1 }] : [])
  next.allowUpgrade = false
}

function toggle(list: string[], value: string) {
  const index = list.indexOf(value)
  if (index === -1) list.push(value)
  else list.splice(index, 1)
}

function selectNatures(names: string[] | null) {
  if (plan.value) plan.value.natures = names && names.length !== allNatureNames.length ? [...names] : null
}

function excludeNatures(names: string[]) {
  selectNatures([...activeNatures.value].filter(name => !names.includes(name)))
}

function toggleNature(name: string) {
  const names = [...activeNatures.value]
  toggle(names, name)
  selectNatures(names)
}

function addGroup() {
  draftGroup.value = { skills: [], fromSlot: 0, throughSlot: 2, mode: 'all', minimum: 1 }
}

function saveGroup() {
  if (!draftGroup.value || !plan.value) return
  plan.value.groups.push(draftGroup.value)
  draftGroup.value = null
}

async function calculate() {
  if (invalid.value || busy.value || !plan.value || !pokemon.value) return
  const run = ++calculation
  const task = panelProbabilitySteps(pokemon.value, cloneData(plan.value))
  const pause = () => new Promise<void>(resolve => setTimeout(resolve, 0))
  busy.value = true
  progress.value = 0
  failed.value = false
  try {
    await nextTick()
    await pause()
    while (run === calculation) {
      const deadline = Date.now() + 12
      do {
        const step = task.next()
        if (step.done) {
          result.value = step.value
          return
        }
        progress.value = step.value * 100
      } while (Date.now() < deadline)
      await pause()
    }
  } catch {
    if (run === calculation) failed.value = true
  } finally {
    if (run === calculation) busy.value = false
  }
}

function cancel() {
  calculation++
  busy.value = false
}

function percent(value: number) {
  const pct = value * 100
  return (pct > 0 && pct < 0.0001 ? pct.toExponential(2) : Number(pct.toPrecision(5))) + '%'
}

function expectedCatchesText(value: number) {
  return Number.isFinite(value) ? formatExpectation(value) : t('不可达')
}
function count(value: number) {
  return Number.isFinite(value) ? Number(value.toFixed(1)).toLocaleString() : t('不可达')
}

function lockedLevels(mask: number) {
  return SUBSKILL_GATES.filter((_, slot) => mask & (1 << slot)).map(level => 'Lv.' + level).join(' · ') || t('无')
}
</script>

<template>
  <div v-if="store.ready && plan" class="v6-responsive-split form-pane v6-layout-wide panel-probability">
    <section class="v6-pane-main v6-section-stack">
    <div class="field">
      <label>{{ t('选择宝可梦') }}</label>
      <PokePicker :model-value="store.selected" :allowed-ids="pokemonIds" editor-title="面板概率" @update:model-value="choose">
        <template v-if="plan.ingredients.length || selectedGroups.length || natureBoosts.length" #summary>
          <div class="panel-summary">
            <div v-if="plan.ingredients.length" class="panel-summary-row muted" role="group" :aria-label="t('食材组合')">
              <span>{{ t('食材组合') }} · {{ plan.ingredients.join(' / ') }}</span>
            </div>
            <div v-if="importedSkills.length" class="panel-summary-row" role="group" :aria-label="t('副技能条件')">
              <SubskillIcon v-for="(id, index) in importedSkills" :key="index" :id="id" />
            </div>
            <template v-else>
              <div v-for="(group, index) in selectedGroups" :key="index"
                class="panel-summary-row" role="group" :aria-label="t(groupModeLabels[group.mode])">
                <span v-if="group.mode === 'minimum'" class="muted">≥{{ group.minimum }}</span>
                <span v-else-if="group.mode === 'exclude'" class="rose">×</span>
                <SubskillIcon v-for="id in group.skills" :key="id" :id="id" />
              </div>
            </template>
            <div v-if="natureBoosts.length" class="panel-summary-row sage" role="group" :aria-label="t('性格')">
              <span v-for="stat in natureBoosts" :key="stat">↑ {{ gameText(STAT_LABEL[stat]) }}</span>
            </div>
          </div>
        </template>
        <template #editor>
          <PanelTargetConditionEditor :plan="plan" :spreads="spreads" :active-natures="activeNatures" :nature-presets="naturePresets"
            :custom-natures-open="customNaturesOpen" :draft-group="draftGroup" :toggle="toggle" :select-natures="selectNatures"
            :exclude-natures="excludeNatures" :toggle-nature="toggleNature" :add-group="addGroup" :save-group="saveGroup"
            :close-group="closeGroup" :toggle-custom-natures="toggleCustomNatures" />
        </template>
        <template #editorFooter="{ close }">
          <button type="button" class="btn" @click="close">{{ t('完成') }}</button>
        </template>
      </PokePicker>
    </div>
    <label v-if="boxMembers.length" class="field">
      <span>{{ t('从 Box 载入副本') }}</span>
      <select v-model="selection" @change="importMember">
        <option value="">{{ t('手动设置') }}</option>
        <option v-for="member in boxMembers" :key="member.uid" :value="member.uid">{{ boxLabel(member) }} · Lv.{{ member.level }}</option>
      </select>
    </label>
    <section class="card v6-section-stack">
      <h3>{{ t('目标条件') }}</h3>
      <button type="button" class="panel-target-row" @click="targetSection = 'ingredients'"><span><strong>{{ t('食材组合') }}</strong><span class="muted">{{ plan.ingredients.length ? plan.ingredients.join(' / ') : t('不限制') }}</span></span><span>›</span></button>
      <button type="button" class="panel-target-row" @click="targetSection = 'groups'"><span><strong>{{ t('副技能条件') }}</strong><span class="muted">{{ selectedGroups.length ? selectedGroups.length : t('添加条件组') }}</span></span><span>›</span></button>
      <ToggleField v-model="plan.allowUpgrade" label="计入副技能种子升级" />
      <button type="button" class="panel-target-row" @click="targetSection = 'nature'"><span><strong>{{ t('性格过滤') }}</strong><span class="muted">{{ activeNatures.size === NATURES.length ? t('全部') : activeNatures.size + ' / ' + NATURES.length }}</span></span><span>›</span></button>
    </section>
    </section>
    <section class="v6-pane-detail v6-section-stack">
      <section class="card v6-section-stack">
        <h3>{{ t('捕捉计划') }}</h3>
        <LevelSelector v-model="plan.friendship" :min="firstRandomFriendship" :extend-by="100" :value-prefix="''" :label="t('当前友情等级')" :disabled="busy" />
        <label class="field"><span>{{ t('计划捕捉数量') }}</span><input v-model.number="plan.catches" type="number" min="1" step="1"></label>
    <p v-if="firstRandomFriendship > 1" class="muted">{{ t('首只特殊宝可梦的性格和副技能固定，从第二只开始计算。') }}</p>
    <section class="stack">
      <strong>{{ t('锁金') }}</strong>
      <div v-if="canEditGoldSlots && availableGoldSlots" class="row panel-choices">
        <template v-for="(level, slot) in SUBSKILL_GATES" :key="level">
          <ToggleField v-if="availableGoldSlots & (1 << slot)" :label="'Lv.' + level"
            :model-value="Boolean(activeGoldSlots & (1 << slot))" @update:model-value="plan.goldSlots[slot] = $event" />
        </template>
      </div>
      <span v-else class="muted">{{ lockedLevels(activeGoldSlots) }}</span>
    </section>

    <div class="row">
      <button type="button" class="btn" :disabled="invalid || busy" @click="calculate">{{ t('计算面板概率') }}</button>
      <button type="button" class="btn ghost" :disabled="savingWish || busy || wishLimitReached" @click="saveRecruitmentWish">
        {{ t(savingWish ? '正在保存心愿…' : savedWish ? '更新招募心愿' : '保存招募心愿') }}
      </button>
    </div>
    <p v-if="wishLimitReached" class="amber" role="status">{{ t('已达招募心愿上限（{limit} 条）。可在「我的 → 全局设置」调整，或在 Box 移除已有心愿。', { limit: store.wishLimit }) }}</p>
    <p v-if="wishFeedback === 'saved'" class="sage" role="status">{{ t('招募心愿已保存，可在 Box 查看。') }}</p>
    <p v-else-if="wishFeedback === 'failed'" class="amber" role="alert">{{ t('招募心愿保存失败，请重试。') }}</p>
    <p v-else-if="savedWish && !store.storageError" class="muted" role="status">{{ t('此物种已有招募心愿，可在 Box 查看。') }}</p>
    <p v-if="failed" class="amber" role="alert">{{ t('计算失败') }}</p>
    <p v-if="store.storageError && wishFeedback !== 'failed'" role="status">{{ t('面板概率设置未能读取或保存') }}</p>
      </section>
    <section v-if="result" class="card v6-section-stack" aria-live="polite">
      <h3>{{ t('计算结果') }}</h3>
      <div class="panel-result-target stack">
        <span>{{ t('计划捕捉数量') }} · {{ plan.catches.toLocaleString() }}</span>
        <div>{{ t('至少获得一只的概率') }} <strong>{{ percent(result.cumulativeProbability) }}</strong></div>
      </div>
      <div class="panel-result-row">
        <span>{{ t('单次符合概率') }}</span><strong>{{ percent(result.segments[0]!.probability) }}</strong>
      </div>
      <div class="panel-result-row">
        <span>{{ t('平均捕捉数量') }}</span><strong>{{ expectedCatchesText(result.expectedCatches) }}</strong>
      </div>
      <strong>{{ t('达到目标概率所需捕捉数量') }}</strong>
      <div v-for="item in result.milestones" :key="item.target" class="panel-result-row">
        <span>{{ percent(item.target) }}</span><strong>{{ count(item.catches) }}</strong>
      </div>
    </section>
    <section v-else class="card stack">
      <h3>{{ t('计算结果') }}</h3>
      <div v-for="label in ['至少获得一只的概率', '单次符合概率', '平均捕捉数量', '达到目标概率所需捕捉数量']" :key="label" class="panel-result-row"><span>{{ t(label) }}</span><strong>—</strong></div>
    </section>
    </section>
    <Dialog v-if="targetSection" :title="t(targetTitles[targetSection])" @close="targetSection = null">
          <PanelTargetConditionEditor :plan="plan" :spreads="spreads" :active-natures="activeNatures" :nature-presets="naturePresets"
            :custom-natures-open="customNaturesOpen" :draft-group="draftGroup" :toggle="toggle" :select-natures="selectNatures"
            :exclude-natures="excludeNatures" :toggle-nature="toggleNature" :add-group="addGroup" :save-group="saveGroup"
            :close-group="closeGroup" :toggle-custom-natures="toggleCustomNatures"  :only="targetSection" />

      <template #footer><button type="button" class="btn sage" @click="targetSection = null">{{ t('完成') }}</button></template>
    </Dialog>
    <ProgressDialog :open="busy" title="正在计算面板概率" :progress="progress" cancellable @cancel="cancel" />
  </div>
</template>

<style scoped>
.panel-probability { min-width: 0; }
.panel-target-row { display:flex; justify-content:space-between; align-items:center; min-height:44px; gap:8px; width:100%; text-align:left; background:var(--ink-2); border:1px solid var(--line); border-radius:8px; padding:8px; color:var(--text); }
.panel-target-row > span:first-child { display:grid; gap:3px; min-width:0; overflow-wrap:anywhere; }
.panel-target-row > span:last-child { flex:none; }
.panel-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(8rem, 1fr)); gap: .5rem; align-items: end; }
.panel-target-editor { min-width: 0; padding: 2px 2px 12px; overflow-wrap: anywhere; }
.ingredient-choices { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .5rem; }
.ingredient-choices button { white-space: normal; min-width: 0; }
.panel-result-target { padding: .75rem; border-radius: .75rem; background: var(--ink-2); }
.panel-result-target strong { font-size: var(--font-22); color: var(--sage); }
.panel-result-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: .5rem; align-items: baseline; overflow-wrap: anywhere; }
.panel-result-row strong { text-align: right; }
.panel-choices { flex-wrap: wrap; gap: .4rem; }
.panel-group { padding: .75rem; border: 1px solid var(--line); border-radius: .75rem; }
.panel-summary { --subskill-icon-size: 18px; display: grid; grid-template-columns: minmax(0, 1fr); gap: 3px; }
.panel-summary-row { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; font-size: var(--font-12); overflow-wrap: anywhere; }
.panel-nature-heading { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.panel-nature-presets { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
.panel-nature-presets .btn { min-width: 0; min-height: 36px; margin: 0; padding: 4px; font-size: var(--font-12); overflow-wrap: anywhere; }
.panel-nature-custom { grid-column: 1 / -1; }
</style>
