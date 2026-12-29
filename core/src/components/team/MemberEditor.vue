<script setup lang="ts">
import { t as translateUi, gameText } from '../../ui/i18n'
import { INPUT_RANGES } from '../../calc/inputRanges'
const INPUT_LIMITS = INPUT_RANGES.MemberEditor

import clientDefaults from '../../data/client-defaults.resource'
import { cloneData } from '../../calc/dataClone'

import ToggleField from '../shared/ToggleField.vue'
import { computed, shallowRef, watch } from 'vue'
import { NATURES, SUBSKILLS, pokeById, pokeCatalogById } from '../../calc/data'
import { INGREDIENT_GATES, clearIngredientSlot, ingredientColumns, setIngredientChoice } from '../../calc/ingredients'
import { applySilverSeed, silverSeedCandidates, stepGoldSeed, stepMemberEvolutions, stepSkillLevel, subskillLevelBonus, switchMemberEvolution, undoSilverSeed, SUBSKILL_GATES, type MemberDraft, type MemberTune } from '../../calc/member'
import { evolutionDepth, evolutionStages } from '../../calc/evolution'
import { MEW_SKILLS, normalizeMewSkill } from '../../calc/mew'
import { ownedSelectionSkill } from '../../calc/skillModel'
import { skillByPokedexName, skillMaxFor } from '../../calc/mainSkills'
import { RIBBON_HOURS, ribbonBonus, ribbonStage, stagesLeft } from '../../calc/ribbon'
import { isAllRounder } from '../../calc/specialty'
import { POKEMON_LEVEL_MAX } from '../../calc/xp'
import type { CarryMode, OcrMissingField } from '../../types'
import IngredientIcon from '../shared/IngredientIcon.vue'
import PokeSprite from '../shared/PokeSprite.vue'
import MainSkillIcon from '../shared/MainSkillIcon.vue'
import SubskillIcon from '../shared/SubskillIcon.vue'
import type { MemberEditorField } from './memberEditorFields'
import LevelSelector from '../shared/LevelSelector.vue'
import { useDataPaneLayout } from '../../composables/useDataPaneLayout'
import PokemonSpecialtyMark from '../shared/PokemonSpecialtyMark.vue'
const components_team_MemberEditor_config_clientDefaults = clientDefaults.modules.components_team_MemberEditor


const natureMinted = computed({ get: () => model.value.natureMinted === true, set: (natureMinted: boolean) => patch({ natureMinted }) })
const model = defineModel<MemberDraft>({ required: true })
const props = withDefaults(defineProps<{
  actions?: boolean, shiny?: boolean, ignore?: readonly MemberEditorField[]
  panelTarget?: boolean, panelNatureAdvanced?: boolean, boxLayout?: boolean
}>(), { actions: true, shiny: false, ignore: () => [] })
const { containerId, wide, layoutStyle } = props.boxLayout ? useDataPaneLayout() : { containerId: undefined, wide: shallowRef(false), layoutStyle: shallowRef(undefined) }
const visible = (field: MemberEditorField) => !props.ignore.includes(field)
const emit = defineEmits<{ copy: [], remove: [], confirm: [field: OcrMissingField] }>()

const MODES: { id: CarryMode, label: string }[] = (cloneData(components_team_MemberEditor_config_clientDefaults["MODES"]) as unknown as { id: CarryMode, label: string }[])
const STAT: Record<string, string> = (cloneData(components_team_MemberEditor_config_clientDefaults["STAT"]) as unknown as Record<string, string>)

function natureMark(stat: string | null, arrow: string) {
  if (!stat || !STAT[stat]) return ''
  return `${STAT[stat]}${arrow}`
}

const natureOpen = shallowRef(components_team_MemberEditor_config_clientDefaults["natureOpenInitial"])
const silverOpen = shallowRef(components_team_MemberEditor_config_clientDefaults["silverOpenInitial"])
const silverChoices = computed(() => silverSeedCandidates(model.value.level, model.value.subskills))
const skillBonus = computed(() => subskillLevelBonus(model.value.level, model.value.subskills))
const poke = computed(() => pokeById(model.value.pokeId))
const profile = computed(() => pokeCatalogById(model.value.pokeId))
const mainSkill = computed(() => poke.value ? skillByPokedexName(poke.value.mainSkill, poke.value.id) : undefined)
const mainSkillName = computed(() => mainSkill.value?.name ?? poke.value?.mainSkill ?? '')
const stages = computed(() => evolutionStages(model.value.pokeId))
const maxEvolutions = computed(() => evolutionDepth(model.value.pokeId))
const board = computed(() => poke.value ? ingredientColumns(poke.value.ingredients) : [])
const skillMax = computed(() => mainSkill.value?.maxLevel ?? skillMaxFor(poke.value?.mainSkill ?? ''))
const ribbon = computed(() => ribbonBonus(model.value.tune.ribbonHours, stagesLeft(model.value.pokeId)))
const selectedRibbon = computed(() => ribbonStage(model.value.tune.ribbonHours))
const subChoices = computed(() => model.value.subskills.filter(Boolean).length < 5 ? SUBSKILLS : model.value.subskills.flatMap(id => {
  const item = SUBSKILLS.find(skill => skill.id === id)
  return item ? [item] : []
}))
function chooseSub(id: string) {
  const selected = model.value.subskills.indexOf(id)
  if (selected >= 0) { setSub(selected, ''); return }
  const empty = Array.from({ length: 5 }, (_, index) => index).find(index => !model.value.subskills[index])
  if (empty !== undefined) setSub(empty, id)
}

function patch(partial: Partial<MemberDraft>) {
  model.value = { ...model.value, ...partial }
  if ('level' in partial) emit('confirm', 'level')
  if ('nature' in partial) emit('confirm', 'nature')
}

function patchTune(partial: Partial<MemberTune>) {
  model.value = { ...model.value, tune: { ...model.value.tune, ...partial } }
}

watch(() => [model.value.pokeId, model.value.tune.evolutions], () => {
  if (!poke.value) return
  const evolutions = Math.min(maxEvolutions.value, Math.max(0, model.value.tune.evolutions))
  if (evolutions !== model.value.tune.evolutions) patchTune({ evolutions })
}, { immediate: true })

function switchEvolution(id: number) {
  if (id === model.value.pokeId) return
  model.value = switchMemberEvolution(model.value, id)
  emit('confirm', 'skillLevel')
}

function setLevel(level: number) {
  patch({ level: Math.min(POKEMON_LEVEL_MAX, Math.max(1, level)) })
}

function setSub(index: number, id: string) {
  const next = [...model.value.subskills]
  while (next.length < 5) next.push('')
  if (id && next.some((current, slot) => current === id && slot !== index)) return
  next[index] = id
  patch({ subskills: next, tune: { ...model.value.tune, silverSeedHistory: [] } })
  emit('confirm', `subskill${index}` as OcrMissingField)
}

function subName(id: string) {
  return SUBSKILLS.find(item => item.id === id)?.name ?? ''
}

function chooseIngredient(column: number, lineIndex: number) {
  if (!poke.value) return
  if (props.panelTarget) {
    const ingredientSlots: MemberDraft['ingredientSlots'] = [...model.value.ingredientSlots]
    ingredientSlots[column] = ingredientSlots[column] === lineIndex ? null : lineIndex
    patch({ ingredientSlots })
    return
  }
  const next = setIngredientChoice(poke.value.ingredients.length, model.value.ingredientSlots, column, lineIndex)
  if (next) patch({ ingredientSlots: next })
  emit('confirm', `ingredient${column}` as OcrMissingField)
}

function clearIngredient(column: number) {
  if (!poke.value) return
  const next = clearIngredientSlot(poke.value.id, model.value.ingredientSlots, column)
  if (next) patch({ ingredientSlots: next })
  emit('confirm', `ingredient${column}` as OcrMissingField)
}

function setSkill(level: number) {
  const next = stepSkillLevel({ skillLevel: model.value.skillLevel, goldSeeds: model.value.tune.goldSeeds }, level, skillMax.value)
  model.value = { ...model.value, skillLevel: next.skillLevel, tune: { ...model.value.tune, goldSeeds: next.goldSeeds } }
  emit('confirm', 'skillLevel')
}

function stepGold(delta: number) {
  const next = stepGoldSeed({ skillLevel: model.value.skillLevel, goldSeeds: model.value.tune.goldSeeds }, delta, skillMax.value, skillBonus.value)
  if (next) {
    model.value = { ...model.value, skillLevel: next.skillLevel, tune: { ...model.value.tune, goldSeeds: next.goldSeeds } }
    emit('confirm', 'skillLevel')
  }
}

function stepSilver(index?: number) {
  const next = index == null ? undoSilverSeed(model.value) : applySilverSeed(model.value, index)
  if (next) {
    model.value = next
    if (index != null) emit('confirm', `subskill${index}` as OcrMissingField)
  }
  silverOpen.value = false
}

function stepEvolution(delta: number) {
  const next = stepMemberEvolutions(model.value, delta)
  if (next === model.value) return
  model.value = next
  emit('confirm', 'skillLevel')
}
</script>

<template>
  <div :id="boxLayout ? containerId : undefined" class="stack member-editor" :class="{ 'box-editor-layout': boxLayout, 'box-editor-wide': boxLayout && wide }" :style="boxLayout ? layoutStyle : undefined">
    <div v-if="profile && visible('profile')" class="row editor-profile">
      <PokeSprite :id="profile.id" :name="profile.name" :shiny="props.shiny" :ribbon-hours="model.tune.ribbonHours" unknown-placeholder />
      <div>
        <strong>{{ gameText(profile.name) }}</strong>
        <p v-if="boxLayout" class="row muted"><PokemonSpecialtyMark :specialty="profile.specialty" show-label />{{ gameText(profile.berryType) }}</p>
        <p v-if="poke" class="muted"><MainSkillIcon :id="mainSkill?.id" :name="mainSkillName" decorative /> {{ gameText(mainSkillName) }}</p>
        <p v-else class="muted">{{ gameText(profile.mainSkill) || '？' }}</p>
      </div>
    </div>

    <section v-if="stages.length > 1 && visible('evolutionChain')" class="evo-chain editor-chain" :aria-label="translateUi('进化链')">
      <h3>{{ translateUi("进化链") }}</h3>
      <div class="evo-stages">
        <template v-for="(stage, index) in stages" :key="index">
          <span v-if="index" class="evo-arrow" aria-hidden="true">→</span>
          <div class="evo-stage">
            <button v-for="node in stage" :key="node.id" type="button" class="evo-node"
              :class="{ on: node.id === model.pokeId }" :aria-pressed="node.id === model.pokeId"
              @click="switchEvolution(node.id)">
              <PokeSprite :id="node.id" :name="node.name" :shiny="props.shiny" />
              <span class="evo-name">{{ gameText(node.name) }}</span>
            </button>
          </div>
        </template>
      </div>
    </section>

    <label v-if="poke && ownedSelectionSkill(poke.id) && visible('mewSkill')" class="field editor-mew">
      <span>{{ gameText(ownedSelectionSkill(poke.id)?.name) }} {{ translateUi("· 当前习得技能") }}</span>
      <select :value="normalizeMewSkill(model.mewSkill)" @change="patch({ mewSkill: Number(($event.target as HTMLSelectElement).value) })">
        <option v-for="skill in MEW_SKILLS" :key="skill.id" :value="skill.id">{{ gameText(skill.name) }} · {{ (skill.rate * 100).toFixed(2) }}%</option>
      </select>
      <small class="muted">{{ translateUi("保留原主技能等级，效果按所选技能等级上限计算。") }}</small>
    </label>

    <LevelSelector
      v-if="visible('level')" class="editor-level"
      :label="translateUi('等级')"
      :model-value="model.level"
      :min="INPUT_LIMITS.model_level.min"
      :max="POKEMON_LEVEL_MAX"
      :key-levels="components_team_MemberEditor_config_clientDefaults.LEVELS"
      @update:model-value="setLevel"
    />
    <div v-if="boxLayout && $slots.boxIdentity" class="editor-identity v6-section-stack"><slot name="boxIdentity" /></div>
    <label v-if="visible('exp')" class="field editor-exp">
      <span>LV↑ EXP</span>
      <input :value="model.tune.exp" type="number" :min="INPUT_LIMITS.model_tune_exp.min" @input="patchTune({ exp: Math.max(0, Number(($event.target as HTMLInputElement).value) || 0) })">
    </label>

    <template v-if="poke && visible('ingredients')">
    <div class="ing-board editor-ingredients">
      <section v-for="(col, colIndex) in board" :key="colIndex" class="ing-col">
        <h3>Lv {{ INGREDIENT_GATES[colIndex] }}</h3>
        <button v-if="panelTarget" type="button" class="ing-token" :class="{ on: model.ingredientSlots[colIndex] == null }" @click="model.ingredientSlots[colIndex] != null && chooseIngredient(colIndex, model.ingredientSlots[colIndex]!)">{{ translateUi('不限制') }}</button>
        <button v-else-if="isAllRounder(poke) && colIndex > 0" type="button" class="ing-token" :class="{ on: model.ingredientSlots[colIndex] == null }" @click="clearIngredient(colIndex)">{{ translateUi("空") }}</button>
        <p v-if="!panelTarget && isAllRounder(poke) && colIndex === 0 && model.ingredientSlots[0] == null" class="amber" role="alert">{{ translateUi("Lv.1 食材不能为空，请选择实际食材。") }}</p>
        <div class="ing-col-items">
          <button
            v-for="(cell, cellIndex) in col"
            :key="`${colIndex}-${cellIndex}`"
            type="button"
            class="ing-token"
            :class="{ on: model.ingredientSlots[colIndex] === cell.index }"
            @click="chooseIngredient(colIndex, cell.index)"
          >
            <IngredientIcon :id="cell.id" :name="cell.name" />
            <span class="ing-qty">{{ cell.amount }}</span>
          </button>
        </div>
      </section>
    </div>
    <p v-if="!panelTarget" class="muted editor-ingredient-help">{{ translateUi("亮着的是当前食材组合。30 级点选决定第 2 槽，60 级点选决定第 3 槽。") }}{{ isAllRounder(poke) ? translateUi("Lv.1 必须选择食材，不能留空。") : translateUi("第 1 槽固定。") }}</p>
    </template>

    <div v-if="poke && visible('evolutions')" class="tune-row editor-evolutions">
      <span>{{ translateUi("进化次数") }}</span>
      <button type="button" :disabled="model.tune.evolutions <= 0" @click="stepEvolution(-1)">−</button>
      <b>{{ model.tune.evolutions }}</b>
      <button type="button" :disabled="model.tune.evolutions >= maxEvolutions" @click="stepEvolution(1)">+</button>
    </div>
    <div v-if="poke && visible('seeds')" class="tune-row editor-seeds">
      <span>{{ translateUi("金种子") }}</span>
      <button type="button" :disabled="model.tune.goldSeeds <= 0" @click="stepGold(-1)">−</button>
      <b>{{ model.tune.goldSeeds }}</b>
      <button type="button" :disabled="model.skillLevel + skillBonus >= skillMax" @click="stepGold(1)">+</button>
      <span>{{ translateUi("银种子") }}</span>
      <button type="button" :disabled="model.tune.silverSeeds <= 0" @click="stepSilver()">−</button>
      <b>{{ model.tune.silverSeeds }}</b>
      <button type="button" :disabled="!silverChoices.length || model.tune.silverSeeds >= 9" @click="silverOpen = !silverOpen">+</button>
    </div>
    <div v-if="visible('seeds') && silverOpen" class="picker-opts editor-seed-options">
      <button v-for="choice in silverChoices" :key="choice.index" type="button" @click="stepSilver(choice.index)">
        Lv.{{ SUBSKILL_GATES[choice.index] }} · {{ subName(choice.from) }} → {{ subName(choice.to) }}
      </button>
    </div>
    <LevelSelector
      v-if="poke && visible('skill')" class="editor-skill"
      :label="translateUi('主技能等级')"
      :model-value="model.skillLevel"
      :min="1"
      :max="skillMax"
      @update:model-value="setSkill"
    />

    <section v-if="visible('subskills')" class="stack subskill-section editor-subskills" :aria-label="translateUi('副技能')">
      <p class="muted">{{ translateUi("副技能") }} {{ model.subskills.filter(Boolean).length }}{{ translateUi("/5 · 点击已选技能可移除") }}</p>
      <div class="picker-opts subskill-tags">
        <button v-for="item in subChoices" :key="item.id" type="button" class="chip" :class="[`rarity-${item.rarity}`, { on: model.subskills.includes(item.id) }]" :aria-pressed="model.subskills.includes(item.id)" @click="chooseSub(item.id)">
          <b v-if="model.subskills.includes(item.id)" class="subskill-level">Lv.{{ SUBSKILL_GATES[model.subskills.indexOf(item.id)] }}</b>
          <SubskillIcon :id="item.id" decorative />
          <span>{{ gameText(item.name) }}</span>
          <span v-if="model.subskills.includes(item.id)" aria-hidden="true">×</span>
        </button>
      </div>
    </section>

    <template v-if="visible('nature')">
    <ToggleField v-if="!panelTarget" class="editor-nature" v-model="natureMinted" :label="translateUi('已使用净白薄荷（性格无加减成）')" />
    <button class="btn ghost editor-nature" type="button" @click="natureOpen = !natureOpen">{{ translateUi("性格 ·") }} {{ panelTarget && !model.nature ? translateUi(panelNatureAdvanced ? '高级条件' : '不限制') : gameText(model.nature) }}</button>
    <div v-if="natureOpen" class="picker-opts editor-nature">
      <button v-if="panelTarget" type="button" :class="{ on: !model.nature && !panelNatureAdvanced }" @click="patch({ nature: '' }); natureOpen = false">{{ translateUi('不限制') }}</button>
      <button v-for="nature in NATURES" :key="nature.name" type="button" :class="{ on: model.nature === nature.name }" @click="patch({ nature: nature.name }); natureOpen = false">
        {{ gameText(nature.name) }} {{ model.natureMinted ? '' : natureMark(nature.up, '↑') }} {{ model.natureMinted ? '' : natureMark(nature.down, '↓') }}
      </button>
    </div>

    </template>
    <template v-if="visible('ribbon')">
    <p class="muted editor-ribbon">{{ translateUi("睡饱饱勋章 · 还能进化") }} {{ stagesLeft(model.pokeId) }} {{ translateUi("次") }}</p>
    <div class="lv-row editor-ribbon">
      <button v-for="hours in RIBBON_HOURS" :key="hours" type="button" :class="{ on: selectedRibbon === hours }" @click="hours !== selectedRibbon && patchTune({ ribbonHours: hours })">
        {{ hours === 0 ? translateUi("无") : translateUi("{arg1}小时", { arg1: String(hours) }) }}
      </button>
    </div>
    <p class="muted editor-ribbon"><template v-if="visible('ribbonCarry')">{{ translateUi("持有 +") }}{{ ribbon.carry }}，</template>{{ ribbon.speedCut ? translateUi("帮忙间隔缩短 {arg1}%，帮忙速度变快", { arg1: String(Math.round(ribbon.speedCut * 100)) }) : translateUi("帮忙间隔不变") }}</p>
    </template>

    <template v-if="visible('carryMode')">
    <p class="muted editor-carry">{{ translateUi("持有上限计算模式") }}</p>
    <div class="seg seg-4 editor-carry">
      <button v-for="mode in MODES" :key="mode.id" type="button" :class="{ on: model.tune.carryMode === mode.id }" @click="patchTune({ carryMode: mode.id })">{{ translateUi(mode.label) }}</button>
    </div>

    </template>
    <div v-if="props.actions && visible('actions')" class="row editor-actions">
      <button class="btn ghost" type="button" @click="emit('copy')">{{ translateUi("复制") }}</button>
      <button class="btn ghost rose" type="button" @click="emit('remove')">{{ translateUi("移除") }}</button>
    </div>
  </div>
</template>

<style scoped>

/* Box only: keep editable identity and species information before selected
   ingredients and place tuning controls after the subskill choices. */
.member-editor.box-editor-layout { display: flex; flex-direction: column; min-width: 0; gap: 10px; }
.box-editor-layout > * { min-width: 0; order: 20; }
.box-editor-layout .editor-profile { order: 1; }
.box-editor-layout .editor-chain { order: 2; }
.box-editor-layout .editor-level { order: 3; }
.box-editor-layout .editor-identity { order: 4; }
.box-editor-layout .editor-nature { order: 5; }
.box-editor-layout .editor-mew { order: 6; }
.box-editor-layout .editor-skill { order: 7; }
.box-editor-layout .editor-ingredients { order: 8; }
.box-editor-layout .editor-ingredient-help { order: 9; }
.box-editor-layout .editor-subskills { order: 10; }
.box-editor-layout .editor-exp { order: 11; }
.box-editor-layout .editor-evolutions { order: 12; }
.box-editor-layout .editor-seeds { order: 13; }
.box-editor-layout .editor-seed-options { order: 14; }
.box-editor-layout .editor-ribbon { order: 15; }
.box-editor-layout .editor-carry { order: 16; }
.box-editor-layout.box-editor-wide { display: grid; grid-template-columns: minmax(0,1fr) minmax(0,1fr); grid-auto-flow: row dense; align-items: start; gap: 10px 14px; }
.box-editor-wide .editor-profile, .box-editor-wide .editor-chain { grid-column: 1 / -1; }
.box-editor-wide .editor-level, .box-editor-wide .editor-identity, .box-editor-wide .editor-nature,
.box-editor-wide .editor-mew, .box-editor-wide .editor-skill, .box-editor-wide .editor-ingredients,
.box-editor-wide .editor-ingredient-help { grid-column: 1; }
.box-editor-wide .editor-subskills, .box-editor-wide .editor-exp, .box-editor-wide .editor-evolutions,
.box-editor-wide .editor-seeds, .box-editor-wide .editor-seed-options, .box-editor-wide .editor-ribbon,
.box-editor-wide .editor-carry { grid-column: 2; }

.subskill-tags { display: flex; flex-wrap: wrap; gap: 8px; }
.subskill-tags button { display: inline-flex; align-items: center; gap: 6px; max-width: 100%; min-height: 40px; white-space: normal; text-align: left; }
.subskill-tags button.on.rarity-gold { background: var(--rarity-gold); color: var(--on-accent); }
.subskill-tags button.on.rarity-blue { background: var(--rarity-blue); color: var(--on-sage); }
.subskill-tags button.on.rarity-white { background: var(--text); color: var(--ink); }
.subskill-tags button.on :deep(.sub-ico) { color: inherit; }
.subskill-level { flex-shrink: 0; font-variant-numeric: tabular-nums; font-size: var(--font-12); }
</style>
