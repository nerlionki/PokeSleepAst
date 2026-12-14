import { useActivities } from './useActivities';
import { storeToRefs } from 'pinia';
import { computed, ref } from 'vue';
import { POT_TIERS } from '../calc/data';
import { useSettingsStore } from '../stores/settings';

export function useSettingsPanel() {
  const store = useSettingsStore();
  const { settings, summary } = storeToRefs(store);
  const activity = useActivities(settings, () => settings.value.island);
  const eventMult = activity.field(
    'drowsyPowerMultiplier',
    () => settings.value.eventMult
  );
  const shinyUp = activity.field('shinyUp', () => settings.value.shinyUp);
  const mixMode = activity.field(
    'eventMix',
    () => settings.value.sleepEventMix
  );
  const maxPotSize = Math.max(...POT_TIERS.map(tier => tier.pot));
  const minPotSize = Math.min(...POT_TIERS.map(tier => tier.pot));
  const invalidWishLimit = ref<string | null>(null);
  const wishLimitInput = computed({
    get: () => invalidWishLimit.value ?? String(store.recruitmentWishLimit),
    set: (value: string | number) => {
      const text = String(value);
      invalidWishLimit.value = text.trim() && store.setRecruitmentWishLimit(Number(text)) ? null : text;
    }
  });
  function resetSettings() {
    invalidWishLimit.value = null;
    store.reset();
  }

  return {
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
  }
}
