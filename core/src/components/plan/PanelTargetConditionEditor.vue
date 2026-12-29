<script setup lang="ts">
import { NATURES } from '../../calc/data'
import type { PanelCatchPlan, PanelSkillGroup, panelIngredientSpreads } from '../../calc/panelProbability'
import { gameText, t } from '../../ui/i18n'
import Dialog from '#platform/Dialog.vue'
import ToggleField from '../shared/ToggleField.vue'
import PanelSkillGroupFields from './PanelSkillGroupFields.vue'
defineProps<{
  plan: PanelCatchPlan
  spreads: ReturnType<typeof panelIngredientSpreads>
  activeNatures: Set<string>
  naturePresets: readonly { label: string; boosted: string[]; reduced: string[] }[]
  customNaturesOpen: boolean
  draftGroup: PanelSkillGroup | null
  only?: 'ingredients' | 'groups' | 'nature'
  toggle: (list: string[], value: string) => void
  selectNatures: (names: string[] | null) => void
  excludeNatures: (names: string[]) => void
  toggleNature: (name: string) => void
  toggleCustomNatures: () => void
  addGroup: () => void
  closeGroup: () => void
  saveGroup: () => void
}>()
</script>
<template>
          <div class="v6-section-stack panel-target-editor">
            <section v-if="!only || only === 'ingredients'" class="v6-section-stack">
              <strong>{{ t('食材组合') }}</strong>
              <button type="button" class="btn" :class="{ ghost: plan.ingredients.length > 0 }"
                :aria-pressed="!plan.ingredients.length" @click="plan.ingredients = []">{{ t('不限制') }}</button>
              <div class="ingredient-choices">
                <button v-for="spread in spreads" :key="spread.key" type="button" class="btn" :class="{ ghost: !plan.ingredients.includes(spread.key) }"
                  :aria-pressed="plan.ingredients.includes(spread.key)" @click="toggle(plan.ingredients, spread.key)">
                  {{ spread.key }} · {{ spread.slots.map(slot => gameText(slot.name)).join(' / ') }}
                </button>
              </div>
            </section>
            <section v-if="!only || only === 'groups'" class="v6-section-stack">
              <strong>{{ t('副技能条件') }}</strong>
              <ToggleField v-model="plan.allowUpgrade" label="计入副技能种子升级" />
              <div v-for="(group, index) in plan.groups" :key="index" class="panel-group stack">
                <PanelSkillGroupFields :group="group" />
                <button type="button" class="btn ghost" @click="plan.groups.splice(index, 1)">{{ t('移除条件组') }}</button>
              </div>
              <button type="button" class="btn ghost" aria-haspopup="dialog" @click="addGroup">{{ t('添加条件组') }}</button>
              <Dialog v-if="draftGroup" :title="t('添加条件组')" @close="closeGroup()">
                <PanelSkillGroupFields :group="draftGroup" />
                <template #footer>
                  <button type="button" class="btn sage" :disabled="!draftGroup.skills.length" @click="saveGroup">{{ t('完成') }}</button>
                </template>
              </Dialog>
            </section>
            <section v-if="!only || only === 'nature'" class="v6-section-stack">
              <div class="panel-nature-heading">
                <strong>{{ t('性格过滤') }}</strong>
                <span class="muted">{{ activeNatures.size }} / {{ NATURES.length }}</span>
              </div>
              <div class="panel-nature-presets">
                <button type="button" class="btn" :class="{ ghost: activeNatures.size !== NATURES.length }"
                  @click="selectNatures(null)">{{ t('全部') }}</button>
                <button v-for="{ label, boosted } in naturePresets" :key="label" type="button" class="btn"
                  :class="{ ghost: activeNatures.size !== boosted.length || !boosted.every(name => activeNatures.has(name)) }"
                  @click="selectNatures(boosted)">{{ t(label) }}↑</button>
                <button v-for="{ label, reduced } in naturePresets" :key="'exclude-' + label" type="button" class="btn"
                  :class="{ ghost: !activeNatures.size || reduced.some(name => activeNatures.has(name)) }"
                  @click="excludeNatures(reduced)">{{ t('排除{stat}↓', { stat: t(label) }) }}</button>
                <button type="button" class="btn" :class="{ ghost: activeNatures.size > 0 }"
                  @click="selectNatures([])">{{ t('清空') }}</button>
                <button type="button" class="btn panel-nature-custom" :class="{ ghost: !customNaturesOpen }"
                  :aria-expanded="customNaturesOpen" @click="toggleCustomNatures()">{{ t('自定义') }}</button>
              </div>
              <div v-if="customNaturesOpen" class="row panel-choices">
                <button v-for="nature in NATURES" :key="nature.name" type="button" class="btn"
                  :class="{ ghost: !activeNatures.has(nature.name) }" :aria-pressed="activeNatures.has(nature.name)"
                  @click="toggleNature(nature.name)">{{ gameText(nature.name) }}</button>
              </div>
            </section>
          </div>

</template>
<style scoped>
.panel-probability { min-width: 0; }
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
