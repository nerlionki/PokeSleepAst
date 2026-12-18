import { watch } from 'vue'
import { taskNavigationLocked } from '../../../core/src/composables/taskNavigationLock'
import { hydrateLanguage, t } from './i18nFacade'

let installed = false
let visible = false
let pending: 'ready' | 'failed' | undefined
let showing = false
let handled = false
let manager: WechatMiniprogram.UpdateManager | undefined

function showUpdate() {
  if (!manager || !pending || handled || showing || !visible || taskNavigationLocked.value) return
  if (pending === 'failed') {
    pending = undefined
    wx.showToast({ title: t('小程序更新失败，下次打开时重试'), icon: 'none' })
    return
  }
  showing = true
  wx.showModal({
    title: t('发现新版本'),
    content: t('新版宝睡助手已下载，是否立即重启小程序？'),
    confirmText: t('重启'),
    cancelText: t('稍后'),
    success(result) {
      if (!result.confirm) { handled = true; return }
      // A calculation may have started while the native dialog was visible.
      if (!visible || taskNavigationLocked.value || pending !== 'ready') return
      handled = true
      try { manager?.applyUpdate() }
      catch { wx.showToast({ title: t('小程序更新失败，下次打开时重试'), icon: 'none' }) }
    },
    complete() { showing = false },
  })
}

export function setUpdateVisibility(value: boolean) {
  visible = value
  if (visible) showUpdate()
}

export function installMiniProgramUpdate() {
  if (installed || typeof wx.getUpdateManager !== 'function') return
  try {
    manager = wx.getUpdateManager()
    installed = true
    const notify = async (state: 'ready' | 'failed') => {
      await hydrateLanguage()
      pending = state
      showUpdate()
    }
    manager.onUpdateReady(() => { void notify('ready') })
    manager.onUpdateFailed(() => { void notify('failed') })
    watch(taskNavigationLocked, showUpdate, { flush: 'sync' })
  } catch {
    // Unsupported embedded environments must still be able to start.
    manager = undefined
  }
}

