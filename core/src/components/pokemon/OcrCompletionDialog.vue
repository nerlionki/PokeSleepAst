<script setup lang="ts">
import LevelSelector from '../shared/LevelSelector.vue'
import Dialog from '#platform/Dialog.vue'
import { gameText, t as translateUi } from '../../ui/i18n'


import { INPUT_RANGES } from '../../calc/inputRanges'
const INPUT_LIMITS = INPUT_RANGES.OcrCompletionDialog

import clientDefaults from '../../data/client-defaults.resource'
import { cloneData } from '../../calc/dataClone'

import { computed, reactive } from 'vue'
import type { BoxPokemon } from '../../types'
import { boxLabel } from '../../calc/boxFilter'
import { boxPendingFields, completeOcrFields, OCR_FIELD_LABELS, ocrChoices, type OcrSelections } from '../../calc/ocrCompletion'
import { POKEMON_LEVEL_MAX } from '../../calc/xp'
import { pokeById } from '../../calc/data'
import { skillMaxFor } from '../../calc/mainSkills'
import PokeSprite from '../shared/PokeSprite.vue'
const components_pokemon_OcrCompletionDialog_config_clientDefaults = clientDefaults.modules.components_pokemon_OcrCompletionDialog


const props = defineProps<{ pokemon: BoxPokemon; remaining: number }>()
const emit = defineEmits<{ save: [pokemon: BoxPokemon]; pause: [pokemon: BoxPokemon] }>()
const selections = reactive<OcrSelections>((cloneData(components_pokemon_OcrCompletionDialog_config_clientDefaults["selectionsInitial"]) as unknown as OcrSelections))
const fields = computed(() => boxPendingFields(props.pokemon))
const completed = computed(() => completeOcrFields(props.pokemon, selections))
const pending = computed(() => boxPendingFields(completed.value).length)
const skillMax = computed(() => skillMaxFor(pokeById(props.pokemon.pokeId)?.mainSkill ?? ''))
function pause() { emit('pause', completed.value) }
</script>

<template>
  <Dialog :title="translateUi('补全识别结果')" @close="pause">
        <div class="row">
          <PokeSprite :id="pokemon.pokeId" :name="boxLabel(pokemon)" :shiny="pokemon.shiny" :ribbon-hours="pokemon.tune?.ribbonHours" />
          <strong>{{ boxLabel(pokemon) }}</strong>
          <span class="muted">{{ translateUi("待补全") }} {{ remaining }} {{ translateUi("只") }}</span>
        </div>
        <p class="muted">{{ translateUi("已导入 Box。下列字段未识别，请选择或确认；已识别内容会保留。稍后补全会保存已选项。") }}</p>
        <div v-for="field in fields" :key="field" class="field">
          <label v-if="field !== 'level' && field !== 'skillLevel'" :for="`ocr-${field}`">{{ OCR_FIELD_LABELS[field] }}</label>
          <template v-if="field === 'level' || field === 'skillLevel'">
            <LevelSelector
              :label="translateUi(OCR_FIELD_LABELS[field])"
              :model-value="selections[field] ? Number(selections[field]) : null"
              :min="INPUT_LIMITS.selections_field.min"
              :max="field === 'level' ? POKEMON_LEVEL_MAX : skillMax"
              @update:model-value="value => { if (value != null) selections[field] = String(value) }"
            />
            <button class="btn ghost" type="button" @click="selections[field] = String(pokemon[field])">{{ translateUi("确认使用当前值") }} {{ pokemon[field] }}</button>
          </template>
          <select v-else :id="`ocr-${field}`" v-model="selections[field]">
            <option :value="undefined" disabled>{{ translateUi("请选择") }}</option>
            <option v-for="choice in ocrChoices(pokemon, field)" :key="choice.value" :value="choice.value">{{ gameText(choice.label) }}</option>
          </select>
          <span v-if="selections[field] && completed.ocrMissing?.includes(field)" class="ocr-warning">{{ translateUi("选择无效：请检查等级范围或重复的副技能。") }}</span>
        </div>
        <p class="muted" role="status">{{ pending ? translateUi("还有 {arg1} 项待确认", { arg1: String(pending) }) : translateUi("当前记录已补全") }}</p>
    <template #footer>
      <div class="row">
        <button class="btn ghost" type="button" @click="pause">{{ translateUi("稍后补全") }}</button>
        <button class="btn" type="button" :disabled="pending > 0" @click="emit('save', completed)">{{ translateUi("保存并继续") }}</button>
      </div>
    </template>
  </Dialog>
</template>

<style scoped>
.ocr-warning { color: var(--rose); font-size: var(--font-13); }
button:disabled { opacity: .5; cursor: default; }
</style>
