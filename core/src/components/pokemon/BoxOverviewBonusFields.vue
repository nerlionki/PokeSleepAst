<script setup lang="ts">
import { t } from '../../ui/i18n'
import { INPUT_RANGES } from '../../calc/inputRanges'
import { AREA_BONUS_MAX, AREA_BONUS_MAX_PERCENT } from '../../calc/areaBonus'
import type { Settings } from '../../types'
import type { ActivitySelection } from '../../calc/activities'
import EnvironmentFields from '../shared/EnvironmentFields.vue'
import ToggleField from '../shared/ToggleField.vue'
import RangeSlider from '#platform/RangeSlider.vue'
type Environment = Pick<Settings, 'island' | 'berries' | 'helpingBonus' | 'exBuff' | 'exDebuff' | 'exWeeklyBonus'>
defineProps<{ environment: Environment; activitySelection?: ActivitySelection }>()
const emit = defineEmits<{ change: [patch: Partial<Environment>] }>()
const area = defineModel<number>('area', { required: true })
const goodCamp = defineModel<boolean>('goodCamp', { required: true })
const limits = INPUT_RANGES.BoxOverview.overview_area
</script>
<template>
  <div class="v6-section-stack">
    <div class="field" data-swipe-ignore @touchstart.stop @touchend.stop @touchcancel.stop>
      <label for="overview-area">{{ t('营地加成（%）') }}</label>
      <RangeSlider id="overview-area" v-model="area" :min="limits.min" :max="AREA_BONUS_MAX" :step="limits.step" />
      <span class="muted">{{ Math.round(area * 100) }}{{ t('%（上限') }} {{ AREA_BONUS_MAX_PERCENT }}%）</span>
    </div>
    <ToggleField v-model="goodCamp" :label="t('优质露营券')" />
    <p class="muted">{{ t('保留个体自身的帮手奖励和缎带；帮手奖励最多叠加 5 层。加成仅用于本页。') }}</p>
    <EnvironmentFields :value="environment" :activity-selection="activitySelection" @change="emit('change', $event)" />
  </div>
</template>
