import { Preferences } from '@capacitor/preferences'
import type { PlanningResultStorage } from '../../../core/src/composables/usePlanningResultCache'

export const planningResultStorage: PlanningResultStorage = {
  async read(key) { return (await Preferences.get({ key })).value ?? undefined },
  async write(key, value) { await Preferences.set({ key, value }) },
}
