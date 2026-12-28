import { t } from '../../../core/src/ui/i18n'

let notified = false
export function notifyImageUnavailable() {
  if (notified) return
  notified = true
  wx.showToast({ title: t('图片加载失败，请重新进入小程序'), icon: 'none', duration: 3500 })
}
