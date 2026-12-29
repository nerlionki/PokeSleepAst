<script setup lang="ts">
import UiIconButton from '../../../../core/src/components/shared/UiIconButton.vue'
import { shallowRef } from 'vue'
import LevelSelector from '../../../../core/src/components/shared/LevelSelector.vue'
import SegmentedControl from '../../../../core/src/components/shared/SegmentedControl.vue'
import ToggleField from '../../../../core/src/components/shared/ToggleField.vue'
import RangeSlider from '#platform/RangeSlider.vue';
import TimeField from '../../../../core/src/components/shared/TimeField.vue';
import { t as translateUi } from '../../../../core/src/ui/i18n';
import { AREA_BONUS_MAX, AREA_BONUS_MAX_PERCENT } from '../../../../core/src/calc/areaBonus';
import { EVENT_BONUSES } from '../../../../core/src/calc/sleep';
import FormField from '../../../../core/src/components/shared/FormField.vue';
import { MIX_OPTIONS, eventMixLabel } from '../../../../core/src/calc/sleepRules';
import { normalizeRecipeLevel, RECIPE_LEVEL_MAX } from '../../../../core/src/calc/cook';
import EnvironmentFields from '../../../../core/src/components/shared/EnvironmentFields.vue';
import { INPUT_RANGES } from '../../../../core/src/calc/inputRanges'
import { useSettingsPanel } from '../../../../core/src/composables/useSettingsPanel'

const props = defineProps<{ embedded?: boolean }>();
const emit = defineEmits<{ close: []; recipes: [] }>();
const INPUT_LIMITS = INPUT_RANGES.SettingsPanel
const extraSettingsOpen = shallowRef(false)
const periods = [{ id: 'day', label: '日产' }, { id: 'week', label: '周产' }] as const
const {
  summary,
  store,
  settings,
  shinyUp,
  minPotSize,
  maxPotSize,
  eventMult,
  mixMode,
  wishLimitInput,
  invalidWishLimit,
  resetSettings,
} = useSettingsPanel()
</script>

<template>
  <div
    class="v6-global-settings"
    v-back="props.embedded ? undefined : () => emit('close')"
    :class="props.embedded ? 'stack' : 'overlay'"
    @click.self="!props.embedded && emit('close')"
  >
    <section :class="props.embedded ? 'v6-section-stack' : 'sheet v6-section-stack'">
      <div v-if="!props.embedded" class="row">
        <h2>{{ translateUi('全局设置') }}</h2>
        <UiIconButton icon="close" :label="translateUi('关闭')" @click="emit('close')" />
            </div>
      <p class="muted">{{ summary }}</p>
      <div class="v6-toolbar settings-presets">
        <button
          class="btn ghost"
          type="button"
          @click="store.applyPreset('default')"
        >
          {{ translateUi('默认作息') }}
        </button>
        <button
          class="btn ghost"
          type="button"
          @click="store.applyPreset('ideal')"
        >
          {{ translateUi('理想满睡') }}
        </button>
        <button
          class="btn ghost"
          type="button"
          @click="store.applyPreset('work18')"
        >
          {{ translateUi('18h 工作') }}
        </button>
        <button
          class="btn ghost"
          type="button"
          @click="store.applyPreset('helpMax')"
        >
          {{ translateUi('帮手 MAX') }}
        </button>
            </div>
      <div class="v6-responsive-split">
        <div class="v6-pane-main v6-section-stack">
          <section class="card stack">
            <h3>{{ translateUi('计算营地') }}</h3>
            <EnvironmentFields :value="settings" settings-layout @change="store.setEnvironment" />
            <FormField
        v-slot="{ id }"
        data-swipe-ignore
        @touchstart.stop
        @touchend.stop
        @touchcancel.stop
        :label="
          translateUi('营地加成 {arg1}%（上限 {arg2}%）', {
            arg1: String(Math.round(settings.areaBonus * 100)),
            arg2: String(AREA_BONUS_MAX_PERCENT)
          })
        "
        ><RangeSlider
          :id="id"
          v-model="settings.areaBonus"
          :min="INPUT_LIMITS.settings_areaBonus.min"
          :max="AREA_BONUS_MAX"
          :step="INPUT_LIMITS.settings_areaBonus.step"
            /></FormField>
          </section>
          <section class="card stack">
            <h3>{{ translateUi('睡眠') }} · {{ translateUi('活力') }}</h3>
            <div class="row">
        <FormField v-slot="{ id }" :label="translateUi('就寝')"
          ><TimeField :id="id" v-model="settings.sleepStart"
        /></FormField>
        <FormField v-slot="{ id }" :label="translateUi('起床')"
          ><TimeField :id="id" v-model="settings.sleepEnd"
        /></FormField>
            </div>
            <FormField v-slot="{ id }" :label="translateUi('睡眠分数')"
        ><input
          :id="id"
          v-model.number="settings.sleepScore"
          type="number"
          :min="INPUT_LIMITS.settings_sleepScore.min"
          :max="INPUT_LIMITS.settings_sleepScore.max"
            /></FormField>
            <ToggleField v-model="settings.incense" label="回复薰香（恢复 ×2）" />
            <ToggleField v-model="settings.goodCamp" label="露营券" />
          </section>
        </div>
        <div class="v6-pane-detail v6-section-stack">
          <section class="card stack">
            <h3>{{ translateUi('料理') }}</h3>
            <FormField v-slot="{ id }" :label="translateUi('本周喜好料理')"
        ><select :id="id" v-model="settings.mealCategory">
          <option value="all">{{ translateUi('全部料理') }}</option>
          <option value="curry">{{ translateUi('咖喱、浓汤') }}</option>
          <option value="salad">{{ translateUi('沙拉') }}</option>
          <option value="dessert">{{ translateUi('点心、饮料') }}</option>
        </select></FormField
            >
            <LevelSelector
        :label="translateUi('全局食谱等级')"
        :model-value="normalizeRecipeLevel(settings.defaultRecipeLevel ?? 1)"
        :min="INPUT_LIMITS.recipeLevelOf_settings_r_name.min"
        :max="RECIPE_LEVEL_MAX"
        @update:model-value="store.setDefaultRecipeLevel"
            />
            <button type="button" class="btn ghost recipe-level-entry" @click="emit('recipes')">
        <span>{{ translateUi('单独设置食谱等级') }}</span>
        <span aria-hidden="true">›</span>
            </button>
            <FormField v-slot="{ id }" :label="translateUi('锅容量')"
        ><input
          :id="id"
          v-model.number="settings.potSize"
          type="number"
          :min="minPotSize"
          :max="maxPotSize"
            /></FormField>
          </section>
          <section class="card stack">
            <h3>{{ translateUi('其他') }} · {{ translateUi('设置') }}</h3>
            <button type="button" class="btn ghost settings-section-entry" :aria-expanded="extraSettingsOpen" @click="extraSettingsOpen = !extraSettingsOpen">
              <span>{{ translateUi('全局闪光 UP') }} · {{ translateUi('活力') }} · {{ translateUi('哨子额外帮忙') }}</span>
              <span aria-hidden="true">{{ extraSettingsOpen ? '⌄' : '›' }}</span>
            </button>
            <div v-show="extraSettingsOpen" class="stack">
            <ToggleField v-model="shinyUp" label="全局闪光 UP" />
            <FormField
        v-slot="{ id }"
        :label="translateUi('日均技能回活力（近似，时序仍会仿真发动）')"
        ><input
          :id="id"
          v-model.number="settings.dailySkillHeal"
          type="number"
          :min="INPUT_LIMITS.settings_dailySkillHeal.min"
            /></FormField>
            <FormField v-slot="{ id }" :label="translateUi('哨子额外帮忙')"
        ><input
          :id="id"
          v-model.number="settings.whistleHelps"
          type="number"
          :min="INPUT_LIMITS.settings_whistleHelps.min"
          :max="INPUT_LIMITS.settings_whistleHelps.max"
            /></FormField>
            </div>
            <FormField v-slot="{ id }" :label="translateUi('活动倍率')"
        ><select :id="id" v-model.number="eventMult">
          <option
            v-if="!EVENT_BONUSES.some(b => b.mult === eventMult)"
            :value="eventMult"
          >
            {{ eventMult }}{{ translateUi('倍（活动）') }}
          </option>
          <option
            v-for="bonus in EVENT_BONUSES"
            :key="bonus.mult"
            :value="bonus.mult"
          >
            {{ translateUi(bonus.label) }}
          </option>
        </select></FormField
            >
            <div class="field">
        <label for="sleep-event-mix">{{
          translateUi('活动跨类型出现数量（睡姿模拟／宝宝效率）')
        }}</label>
        <select id="sleep-event-mix" v-model="mixMode">
          <option
            v-for="option in MIX_OPTIONS"
            :key="option.value"
            :value="option.value"
          >
            {{ translateUi(eventMixLabel(option.value)) }}
          </option>
        </select>
            </div>
            <div class="stack">
        <span class="muted">{{ translateUi('分析周期') }}</span>
        <SegmentedControl v-model="settings.period" :options="periods" />
            </div>
            <FormField v-slot="{ id }" :label="translateUi('招募心愿上限')">
        <input :id="id" v-model="wishLimitInput" type="number" min="0" step="1" />
        <span v-if="invalidWishLimit !== null" class="amber" role="alert">{{ translateUi('请输入有效的非负整数。') }}</span>
            </FormField>
            <button class="btn ghost" type="button" @click="resetSettings">
        {{ translateUi('恢复默认') }}
            </button>
          </section>
        </div>
            </div>
    </section>
  </div>
</template>

<style scoped>
.v6-global-settings .settings-presets > button { flex: 1 1 66px; min-width: 0; min-height: 44px; padding: 6px 4px; white-space: normal; overflow-wrap: anywhere; }
.v6-global-settings .recipe-level-entry,
.v6-global-settings .settings-section-entry {
  display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; min-width: 0;
  text-align: left; white-space: normal; overflow-wrap: anywhere;
}
.v6-global-settings .recipe-level-entry > span:first-child,
.v6-global-settings .settings-section-entry > span:first-child { min-width: 0; overflow-wrap: anywhere; }
.v6-global-settings .recipe-level-entry > span:last-child,
.v6-global-settings .settings-section-entry > span:last-child { flex: none; color: var(--muted); }
</style>
