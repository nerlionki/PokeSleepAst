<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import Dialog from '#platform/Dialog.vue'
import { boxLabel } from '../../calc/boxFilter'
import { trainingCandyCost, trainingMilestone, trainingSeeds, trainingTargetLevels, previewTrainingProduction } from '../../calc/boxTrainingPreview'
import { formatOverviewAmount } from '../../calc/boxOverview'
import { ingredientLabel } from '../../calc/catalogIds'
import { pokeById, SUBSKILLS } from '../../calc/data'
import { SUBSKILL_NOTES } from '../../calc/skills'
import { GAME_LEVEL_MAX } from '../../calc/xp'
import { useProductionActivity } from '../../composables/useProductionActivity'
import { useBoxStore } from '../../stores/box'
import { useSettingsStore } from '../../stores/settings'
import { catalogText, gameText, t } from '../../ui/i18n'
import IngredientIcon from '../shared/IngredientIcon.vue'
import LevelSelector from '../shared/LevelSelector.vue'
import SubskillIcon from '../shared/SubskillIcon.vue'
import ToggleField from '../shared/ToggleField.vue'

const box = useBoxStore()
const { settings } = storeToRefs(useSettingsStore())
const { enabled: activityEnabled, settings: productionSettings, ready, error: settingsError } =
  useProductionActivity('box-training', settings, undefined, false)
const open = ref(false)
const selected = ref('')
const goal = ref<'ingredient' | 'subskill' | 'level' | 'seeds'>('ingredient')
const chosenLevel = ref<number | null>(null)
const gold = ref(0)
const silverSlots = ref<number[]>([])
const seedOnlyYield = ref(false)
const showChoices = ref(false)
const costLabels = { normal: '普通培养', christmas: '大型增强', mini: '迷你增强' }

const available = computed(() => box.pokemon.filter(row => pokeById(row.pokeId)))
const member = computed(() => available.value.find(row => row.uid === selected.value))
const levels = computed(() => member.value && !member.value.ocrMissing?.includes('level')
  ? trainingTargetLevels(member.value.level) : [])
const targetLevel = computed<number | null>({
  get: () => chosenLevel.value !== null && levels.value.includes(chosenLevel.value) ? chosenLevel.value : levels.value[0] ?? null,
  set: value => { chosenLevel.value = value },
})
const milestone = computed(() => {
  if (!member.value) return undefined
  const target = goal.value === 'level' ? targetLevel.value : goal.value === 'seeds' ? member.value.level : goal.value
  return target !== null ? trainingMilestone(member.value, target) : undefined
})
const seeds = computed(() => milestone.value && trainingSeeds(milestone.value.projected, gold.value, silverSlots.value))
const usingSeeds = computed(() => !!seeds.value && (seeds.value.goldUsed > 0 || seeds.value.upgrades.length > 0))
const combined = computed(() => usingSeeds.value && member.value?.level !== milestone.value?.projected.level)
watch([member, goal, targetLevel], () => {
  gold.value = 0
  silverSlots.value = []
  showChoices.value = goal.value === 'seeds'
  seedOnlyYield.value = false
})
watch(seeds, plan => {
  if (plan && gold.value !== plan.goldUsed) gold.value = plan.goldUsed
  if (!usingSeeds.value) seedOnlyYield.value = false
})
function upgrade(index: number, count: number) {
  silverSlots.value.push(...Array<number>(count).fill(index))
}
const cost = computed(() => member.value && milestone.value && goal.value !== 'seeds'
  ? trainingCandyCost(member.value, milestone.value.projected.level)
  : undefined)
const result = computed(() => {
  const current = member.value
  const target = milestone.value
  if (!open.value || !ready.value || !current || !target || !seeds.value ||
    target.ingredients.some(row => !row.ingredient) || target.subskills.some(row => !row.id)) return undefined
  try {
    const base = combined.value && seedOnlyYield.value ? target.projected : current
    return previewTrainingProduction(productionSettings.value, base, seeds.value.projected)
  } catch {
    return { error: '计算失败' }
  }
})

const naturalFoodDelta = computed(() => {
  const preview = result.value
  if (!preview || !('ingredients' in preview)) return null
  return preview.ingredients.reduce((sum, row) => sum + row.delta, 0)
})
const summary = computed(() => {
  const preview = result.value
  if (!preview || !('metrics' in preview)) return []
  return preview.metrics.filter(metric => metric.key !== 'ingredients' || !preview.ingredients.length)
})

function deltaColor(value: number | null) {
  const rounded = Number(value?.toFixed(2))
  return { sage: rounded > 0, rose: rounded < 0 }
}

function signed(value: number | null) {
  if (value === null || !Number.isFinite(value)) return '—'
  const rounded = Number(value.toFixed(2))
  return rounded === 0 ? '0' : (rounded > 0 ? '+' : '') + rounded.toLocaleString()
}

const skillName = (id: string) => gameText(SUBSKILLS.find(skill => skill.id === id)?.name ?? id)
</script>

<template>
  <div>
    <button class="btn ghost" type="button" @click="open = true">{{ t('培养预演') }}</button>
    <Dialog v-if="open" :title="t('培养预演')" @close="open = false">
      <div v-if="available.length" class="stack">
        <label class="field">
          <span>{{ t('从 Box 带入') }}</span>
          <select v-model="selected">
            <option value="">{{ t('请选择') }}</option>
            <option v-for="row in available" :key="row.uid" :value="row.uid">{{ gameText(boxLabel(row)) }} · Lv.{{ row.level }}</option>
          </select>
        </label>
        <label class="field">
          <span>{{ t('培养目标') }}</span>
          <select v-model="goal">
            <option value="ingredient">{{ t('解锁下一档食材') }}</option>
            <option value="subskill">{{ t('解锁下一个副技能') }}</option>
            <option value="level">{{ t('指定等级') }}</option>
            <option value="seeds">{{ t('仅使用种子') }}</option>
          </select>
        </label>
        <div v-if="goal === 'level' && levels.length" class="stack">
          <strong>{{ t('目标等级') }}</strong>
          <LevelSelector v-model="targetLevel" :levels="levels" />
        </div>
        <template v-if="member">
          <template v-if="milestone">
            <strong>Lv.{{ member.level }}<template v-if="member.level !== milestone.projected.level"> → Lv.{{ milestone.projected.level }}</template></strong>
            <p v-if="milestone.projected.level > GAME_LEVEL_MAX" class="muted">
              {{ t('超过当前游戏等级上限，结果为规划推算。') }}
            </p>
            <section v-if="goal !== 'seeds'" class="stack training-yield">
              <strong>{{ t('培养消耗') }}</strong>
              <div v-if="cost && 'costs' in cost" class="stack">
                <div class="training-cost-line muted">
                  <span></span><span class="training-cost-value">{{ t('所需糖果') }}</span><span class="training-cost-value">{{ t('梦之碎片消耗') }}</span>
                </div>
                <div v-for="row in cost.costs" :key="row.mode" class="training-cost-line">
                  <span>{{ t(costLabels[row.mode]) }}</span>
                  <strong class="training-cost-value" :class="{ amber: row.mode === 'christmas' && row.candies > cost.quota }">
                    {{ row.candies.toLocaleString() }}<template v-if="row.mode === 'christmas' && Number.isFinite(cost.quota)"> / {{ cost.quota.toLocaleString() }}</template>
                  </strong>
                  <strong class="training-cost-value">{{ row.shards.toLocaleString() }}</strong>
                </div>
              </div>
              <p v-else class="amber">{{ t(cost && 'error' in cost ? cost.error : '请先确认等级和性格。') }}</p>
            </section>
            <div v-for="{ level, ingredient } in milestone.ingredients" :key="'ingredient-' + level" class="row">
              <span class="muted">Lv.{{ level }}</span>
              <template v-if="ingredient">
                <IngredientIcon :id="ingredient.id" :name="ingredient.name" small />
                <span>{{ gameText(ingredient.name) }} ×{{ ingredient.amount }}</span>
              </template>
              <span v-else class="muted">{{ t('解锁内容待确认') }}</span>
            </div>
            <div v-for="{ level, id } in milestone.subskills" :key="'subskill-' + level" class="row">
              <span class="muted">Lv.{{ level }}</span>
              <template v-if="id">
                <SubskillIcon :id="id" decorative />
                <span>{{ skillName(id) }}</span>
              </template>
              <span v-else class="muted">{{ t('解锁内容待确认') }}</span>
            </div>
            <div v-if="milestone.unlocksHelpingBonus && SUBSKILL_NOTES.helpingBonus" class="row sage">
              <template v-if="!milestone.subskills.some(row => row.id === 'helpingBonus')">
                <SubskillIcon id="helpingBonus" decorative />
                <strong>{{ skillName('helpingBonus') }}</strong>
              </template>
              <span>{{ t(SUBSKILL_NOTES.helpingBonus) }}</span>
            </div>
            <section v-if="seeds" class="stack training-yield">
              <div class="training-yield-line">
                <strong>{{ t('主技能种子') }}</strong>
                <div class="seed-controls">
                  <button type="button" class="btn ghost" :disabled="!seeds.goldUsed" @click="gold--">−</button>
                  <b>×{{ seeds.goldUsed }}</b>
                  <button type="button" class="btn ghost" :disabled="seeds.goldUsed >= seeds.maxGold" @click="gold++">+</button>
                </div>
              </div>
              <div v-if="seeds.before && seeds.skillName" class="training-yield-line muted">
                <span>{{ gameText(seeds.skillName) }}</span>
                <span>Lv.{{ seeds.before }}<template v-if="seeds.before !== seeds.after"> → Lv.{{ seeds.after }}</template></span>
              </div>
              <div v-for="effect in seeds.effects" :key="effect.label" class="training-yield-line">
                <span>{{ gameText(effect.label) }}</span>
                <span>{{ gameText(effect.from) }} → {{ gameText(effect.to) }}</span>
              </div>
              <div class="training-yield-line">
                <strong>{{ t('副技能种子') }}</strong>
                <div class="seed-controls">
                  <button type="button" class="btn ghost" :disabled="!seeds.upgrades.length" @click="silverSlots.pop()">−</button>
                  <b>×{{ seeds.upgrades.length }}</b>
                  <button type="button" class="btn ghost" :disabled="!seeds.choices.length" @click="showChoices = !showChoices">{{ showChoices && seeds.choices.length ? '⌃' : '+' }}</button>
                </div>
              </div>
              <div v-for="(step, index) in seeds.upgrades" :key="index" class="row sage">
                <SubskillIcon :id="step.to" decorative />
                <span>{{ skillName(step.from) }} → {{ skillName(step.to) }}</span>
              </div>
              <p v-if="seeds.missingSubs" class="muted">{{ t('请先确认全部副技能。') }}</p>
              <p v-else-if="!seeds.choices.length" class="muted">{{ t('没有可升级的副技能。') }}</p>
              <template v-else-if="showChoices">
                <p class="muted">{{ t('选择要预演的升级结果，游戏内随机升级。') }}</p>
                <button v-for="choice in seeds.choices" :key="choice.index + '-' + choice.to" type="button"
                  class="btn ghost seed-choice" @click="upgrade(choice.index, choice.count)">
                  <SubskillIcon :id="choice.to" decorative />
                  <span>{{ skillName(choice.from) }} → {{ skillName(choice.to) }}</span>
                  <b>×{{ choice.count }}</b>
                </button>
              </template>
            </section>
            <section class="stack training-yield">
              <div class="row">
                <strong>{{ t(goal === 'seeds' || (combined && seedOnlyYield) ? '种子收益' : '培养收益') }}</strong>
                <span class="muted">{{ t(productionSettings.period === 'week' ? '每周' : '每日') }}</span>
              </div>
              <ToggleField v-model="activityEnabled" label="计入活动加成" :disabled="!ready" />
              <template v-if="activityEnabled && result && 'activities' in result">
                <p v-if="!result.activities.length" class="muted">{{ t('当前个体没有适用的产能加成。') }}</p>
                <div v-for="(group, index) in result.activities" :key="index" class="training-bonuses stack">
                  <div class="row">
                    <strong v-for="event in group.events" :key="event.id">{{ catalogText('活动标题', event.id, event.name) }}</strong>
                    <strong v-if="group.custom">{{ t('自定义') }}</strong>
                  </div>
                  <span v-if="group.range" class="muted">{{ group.range }}</span>
                  <template v-for="row in group.bonuses" :key="row.key + (row.item || '')">
                    <div v-if="row.key !== 'skillIngredientMultiplier'" class="training-yield-line">
                      <span>{{ t(row.label) }} <template v-if="row.item">{{ gameText(row.item) }}</template></span>
                      <strong class="sage">{{ row.value }}</strong>
                    </div>
                  </template>
                  <div v-if="group.levels" class="training-yield-line">
                    <span>{{ t('活动期间主技能等级') }}</span>
                    <strong>Lv.{{ group.levels.before }} → Lv.{{ group.levels.after }}</strong>
                  </div>
                </div>
              </template>
            </section>
            <p v-if="result && 'error' in result" class="amber" role="alert">{{ t(result.error) }}</p>
            <section v-else-if="result && 'metrics' in result" class="stack" aria-live="polite">
              <div v-if="combined" class="row">
                <button type="button" class="btn" :class="{ ghost: seedOnlyYield }" @click="seedOnlyYield = false">{{ t('升级和种子') }}</button>
                <button type="button" class="btn" :class="{ ghost: !seedOnlyYield }" @click="seedOnlyYield = true">Lv.{{ milestone.projected.level }} · {{ t('仅看种子收益') }}</button>
              </div>
              <div v-if="result.carryBonus" class="training-yield-line">
                <span>{{ t('副技能持有上限加成') }}</span>
                <strong class="sage">{{ signed(result.carryBonus) }}</strong>
              </div>
              <div v-for="metric in summary" :key="metric.key" class="training-yield-line">
                <span>{{ t(metric.label) }}</span>
                <strong :class="deltaColor(metric.delta)">{{ signed(metric.delta) }}</strong>
              </div>
              <div v-if="result.ingredients.length" class="stack training-yield">
                <div class="training-yield-line">
                  <strong>{{ t('自然食材产量') }}</strong>
                  <strong :class="deltaColor(naturalFoodDelta)">{{ signed(naturalFoodDelta) }}</strong>
                </div>
                <div v-for="food in result.ingredients" :key="food.name" class="training-yield-line">
                  <span>{{ gameText(ingredientLabel(food.name)) }} <span v-if="food.added" class="sage">{{ t('新增') }}</span></span>
                  <div class="food-values">
                    <span class="muted">{{ formatOverviewAmount(food.before) }} → {{ formatOverviewAmount(food.after) }}</span>
                    <b :class="deltaColor(food.delta)">{{ signed(food.delta) }}</b>
                  </div>
                </div>
              </div>
              <p class="muted">
                {{ t('活动加成独立设置，其余产能设置沿用个体对比。') }}
                <template v-if="member.tune?.carryMode === 'full'">{{ t('全时满包') }}</template>
                <template v-else-if="member.tune?.carryMode === 'unlimited'">{{ t('无持有上限') }}</template>
                <template v-else-if="productionSettings.sleepStart !== productionSettings.sleepEnd">
                  {{ t('清醒时及时收取，睡眠期间按持有上限估算满包影响。') }}
                  {{ productionSettings.sleepStart }}–{{ productionSettings.sleepEnd }}
                </template>
              </p>
            </section>
          </template>
          <p v-else class="muted">{{ t(member.ocrMissing?.includes('level') ? '请先确认等级。' : '这个目标已没有下一档。') }}</p>
        </template>
        <p v-if="settingsError" class="amber" role="alert">{{ t(settingsError) }}</p>
      </div>
      <p v-else class="muted">{{ t('先在 Box 加入可计算的个体。') }}</p>
    </Dialog>
  </div>
</template>

<style scoped>
.training-bonuses {
  border-left: 3px solid var(--line);
  padding-left: 10px;
  gap: 6px;
}
.training-yield {
  border-top: 1px solid var(--line);
  padding-top: 12px;
}
.training-yield-line {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 8px;
  font-variant-numeric: tabular-nums;
}
.seed-controls, .seed-choice, .food-values {
  display: flex;
  align-items: center;
  gap: 8px;
}
.seed-controls .btn { min-width: 36px; padding: 6px 10px; }
.seed-controls b { min-width: 2em; text-align: center; }
.seed-choice { width: 100%; text-align: left; white-space: normal; height: auto; }
.seed-choice span { flex: 1; }
.food-values { margin-left: auto; white-space: nowrap; }
.food-values b { min-width: 4em; text-align: right; }
.training-cost-line {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.training-cost-value { text-align: right; }
</style>
