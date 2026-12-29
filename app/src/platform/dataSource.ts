import { loadJson, saveJson } from './storage'
import { resourceContext, type ResourceContext } from '../../../core/src/resources/runtime'
export const bundleRetryMessage = '暂无礼包资料，请重新打开应用'
export const showPreviewFeatures = import.meta.env.DEV || import.meta.env.VITE_APP_DEBUG === 'true'
export const canSwitchDataSource = showPreviewFeatures
export async function selectedDataSource(): Promise<ResourceContext> {
  return canSwitchDataSource && await loadJson('data-source', 'prod') === 'test' ? 'test' : 'prod'
}
export async function switchDataSource(context: ResourceContext) {
  if (!canSwitchDataSource || context === resourceContext()) return
  await saveJson('data-source', context)
  window.location.reload()
}
