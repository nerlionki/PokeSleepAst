<script setup lang="ts">
import { computed } from 'vue'
import { gameText, individualName, t } from '../../ui/i18n'
import { INGREDIENTS, SUBSKILLS, pokeById, pokeCatalogById } from '../../calc/data'
import { catalogSkillForPokemon } from '../../calc/mainSkills'
import { evolutionStages, catalogEvolutionStages } from '../../calc/evolution'
import { INGREDIENT_GATES, slotDrop } from '../../calc/ingredients'
import { SUBSKILL_GATES, unlockedSubskills } from '../../calc/member'
import { resolveMemberSkill } from '../../calc/mew'
import { effectiveNature } from '../../calc/natureLabels'
import { findingRate } from '../../calc/produce'
import { savedIngredientId } from '../../calc/boxFilter'
import { boxPendingFields } from '../../calc/ocrCompletion'
import type { SavedPokemon } from '../../calc/boxSnapshot'
import type { BoxPokemon } from '../../types'
import PokeSprite from '../shared/PokeSprite.vue'
import ShinyMark from '../shared/ShinyMark.vue'
import PokemonSpecialtyMark from '../shared/PokemonSpecialtyMark.vue'
import IngredientIcon from '../shared/IngredientIcon.vue'
import SubskillIcon from '../shared/SubskillIcon.vue'
import MainSkillIcon from '../shared/MainSkillIcon.vue'

const props = defineProps<{ pokemon: BoxPokemon & Pick<SavedPokemon, 'ingredientSelections'> }>()
const emit = defineEmits<{ edit: []; compare: []; remove: []; complete: [] }>()
const species = computed(() => pokeCatalogById(props.pokemon.pokeId))
const name = computed(() => individualName(props.pokemon.name, species.value?.name) || '#' + props.pokemon.pokeId)
const selectedSkill = computed(() => {
  const poke = pokeById(props.pokemon.pokeId)
  return poke ? resolveMemberSkill(poke, props.pokemon) : undefined
})
const skill = computed(() => species.value && catalogSkillForPokemon(selectedSkill.value
  ? { ...species.value, mainSkill: selectedSkill.value.name, mainSkillId: selectedSkill.value.id }
  : species.value))
const individualRates = computed<{ ingredient?: number; skill?: number }>(() => {
  const pokemon = props.pokemon
  const missing = boxPendingFields(pokemon)
  if (missing.includes('level') || (!pokemon.natureMinted && missing.includes('nature'))
    || SUBSKILL_GATES.some((gate, i) => pokemon.level >= gate && missing.some(field => field === 'subskill' + i))) return {}
  const subs = unlockedSubskills(pokemon.level, pokemon.subskills)
  const nature = effectiveNature(pokemon)
  const ingredientBase = species.value?.ingredientRate
  const skillBase = selectedSkill.value?.rate
  return {
    ingredient: typeof ingredientBase === 'number' ? findingRate(ingredientBase, nature, 'ingredient', subs, 'ingS', 'ingM') : undefined,
    skill: typeof skillBase === 'number' ? findingRate(skillBase, nature, 'skill', subs, 'skillS', 'skillM') : undefined,
  }
})
const pending = computed(() => boxPendingFields(props.pokemon).length)
const stages = computed(() => species.value?.status === 'partial' ? catalogEvolutionStages(species.value) : evolutionStages(props.pokemon.pokeId))
const ingredients = computed(() => INGREDIENT_GATES.map((level, index) => {
  const choice = props.pokemon.ingredientSlots[index]
  const lines = species.value?.ingredients ?? []
  const drop = choice != null && choice >= 0 && choice < lines.length ? slotDrop(lines, index, choice) : null
  const savedId = savedIngredientId(props.pokemon, level)
  const ingredient = drop ?? (savedId == null ? undefined : INGREDIENTS.find(item => item.id === savedId))
  return { level, ingredient, drop, locked: props.pokemon.level < level }
}))
const subskills = computed(() => SUBSKILL_GATES.map((level, index) => ({
  level, locked: props.pokemon.level < level, skill: SUBSKILLS.find(item => item.id === props.pokemon.subskills[index])
})))
const percent = (value?: number) => typeof value === 'number' && Number.isFinite(value) ? (value * 100).toFixed(2) + '%' : '？'
</script>

<template>
  <section class="v6-section-stack box-individual-detail">
    <div class="row individual-header">
      <PokeSprite :id="pokemon.pokeId" :name="name" :shiny="pokemon.shiny" :ribbon-hours="pokemon.tune?.ribbonHours" large unknown-placeholder />
      <div class="individual-name">
        <strong>{{ gameText(species?.name) || name }} <ShinyMark v-if="pokemon.shiny" /></strong>
        <div class="row individual-specialty">
          <PokemonSpecialtyMark :specialty="species?.specialty" show-label />
          <span>{{ pokemon.ocrMissing?.includes('nature') ? t('未选择') : gameText(pokemon.nature) }}</span>
        </div>
      </div>
      <strong class="individual-level">Lv.{{ pokemon.level }}</strong>
    </div>
    <div v-if="pokemon.name && pokemon.name !== species?.name" class="individual-data-row"><span>{{ t('名称') }}</span><b class="individual-data-value">{{ pokemon.name }}</b></div>
    <div class="individual-data-row"><span>{{ t('属性') }}</span><span class="individual-data-value">{{ gameText(species?.berryType) || '？' }}</span></div>
    <section class="card v6-section-stack">
      <h3>{{ t('个体详情') }}</h3>
      <div class="individual-probabilities">
        <div><span>{{ t('食材率') }}</span><b>{{ percent(individualRates.ingredient) }}</b><span>{{ t('基础') }} {{ percent(species?.ingredientRate) }}</span></div>
        <div><span>{{ t('技能概率') }}</span><b>{{ percent(individualRates.skill) }}</b><span>{{ t('基础') }} {{ percent(selectedSkill?.rate ?? species?.skillRate) }}</span></div>
      </div>
      <div class="individual-data-row">
        <span class="row individual-skill"><MainSkillIcon v-if="skill" :id="skill.id" :name="skill.name" decorative />{{ gameText(skill?.name || species?.mainSkill) || '？' }}</span>
        <b class="individual-data-value">Lv.{{ pokemon.skillLevel }}</b>
      </div>
      <p v-if="pokemon.natureMinted || pokemon.napping" class="muted">
        <span v-if="pokemon.natureMinted">{{ t('· 净白薄荷') }}</span>
        <span v-if="pokemon.napping">{{ t('· 午睡岛') }}</span>
      </p>
    </section>
    <section class="card v6-section-stack">
      <h3>{{ t('食材槽') }}</h3>
      <div v-for="slot in ingredients" :key="slot.level" class="individual-data-row" :class="{ 'slot-locked': slot.locked }">
        <span>Lv.{{ slot.level }}</span>
        <div class="row individual-slot individual-data-value"><IngredientIcon v-if="slot.ingredient" :id="slot.ingredient.id" :name="slot.ingredient.name" small />
          <span>{{ slot.ingredient ? gameText(slot.ingredient.name) : '？' }}<template v-if="slot.drop"> ×{{ slot.drop.amount }}</template></span>
        </div>
      </div>
    </section>
    <section class="card v6-section-stack">
      <h3>{{ t('副技能') }}</h3>
      <div v-for="slot in subskills" :key="slot.level" class="individual-data-row" :class="{ 'slot-locked': slot.locked }">
        <span>Lv.{{ slot.level }}</span>
        <span class="row individual-slot individual-data-value"><SubskillIcon v-if="slot.skill" :id="slot.skill.id" :locked="slot.locked" />{{ slot.skill ? gameText(slot.skill.name) : t('未选择') }}</span>
      </div>
    </section>
    <section v-if="stages.length > 1" class="card evo-chain">
      <h3>{{ t('进化链') }}</h3>
      <div class="evo-stages">
        <template v-for="(stage, i) in stages" :key="i">
          <span v-if="i" class="evo-arrow" aria-hidden="true">→</span>
          <div class="evo-stage">
            <div v-for="node in stage" :key="node.id" class="evo-node" :class="{ on: node.id === pokemon.pokeId }">
              <PokeSprite :id="node.id" :name="node.name" />
              <span class="evo-name">{{ gameText(node.name) }}</span>
              <em v-for="condition in node.conditions" :key="condition" class="evo-condition">{{ condition }}</em>
            </div>
          </div>
        </template>
      </div>
    </section>
    <p v-if="pending" class="amber">{{ pending }} {{ t('项待补全') }}</p>
    <p v-if="!selectedSkill" class="muted">{{ t('资料暂不完整，无法计算') }}</p>
    <div class="v6-toolbar">
      <button type="button" class="btn" @click="emit('edit')">{{ t('编辑') }}</button>
      <button type="button" class="btn ghost" :disabled="!selectedSkill" @click="emit('compare')">{{ t('个体对比') }}</button>
      <button v-if="pending" type="button" class="btn ghost" @click="emit('complete')">{{ t('补全') }}</button>
      <button type="button" class="btn ghost" @click="emit('remove')">{{ t('删除') }}</button>
    </div>
  </section>
</template>

<style scoped>
.box-individual-detail, .individual-header, .individual-name, .individual-slot, .individual-skill { min-width: 0; overflow-wrap: anywhere; }
.individual-header { flex-wrap: nowrap; gap: 10px; align-items: center; }
.individual-name { flex: 1 1 auto; }
.individual-specialty { color: var(--muted); font-size: var(--font-12); gap: 6px; flex-wrap: wrap; }
.individual-level { white-space: nowrap; }
.individual-data-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px; font-size: var(--font-13); }
.individual-data-row > span:first-child { color: var(--muted); flex: 0 0 auto; }
.individual-data-row > .individual-data-value { min-width: 0; overflow-wrap: anywhere; }
.individual-probabilities { display: flex; flex-wrap: wrap; gap: 8px; }
.individual-probabilities > div { display: flex; flex-direction: column; flex: 1 1 90px; min-width: 0; gap: 4px; border: 1px solid var(--line); padding: 8px; border-radius: 8px; }
.individual-probabilities span { font-size: var(--font-12); color: var(--muted); }
.individual-probabilities b { color: var(--sage); font-size: var(--font-18); font-variant-numeric: tabular-nums; }
.slot-locked { opacity: .55; }
</style>
