import type { PlanningResultStorage } from '../../../core/src/composables/usePlanningResultCache'

export const planningResultStorage: PlanningResultStorage = {
  read: key => new Promise(resolve => wx.getStorage({
    key, success: ({ data }) => resolve(typeof data === 'string' ? data : undefined),
    fail: () => resolve(undefined),
  })),
  write: (key, data) => new Promise<void>((resolve, reject) => wx.setStorage({
    key, data, success: () => resolve(), fail: reject,
  })),
}
