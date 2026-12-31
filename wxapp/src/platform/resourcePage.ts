import { defineComponent, h, onScopeDispose, shallowRef, type Component } from 'vue'
import { useReady } from '@tarojs/taro'
import { t } from './i18nFacade'
import { notifyImageUnavailable } from './imageNotice'
import { resourcesReady, startResources } from './resources'

// Webpack coalesces simultaneous downloads and caches successful modules.
// Do not reinitialize the resource snapshot or update an abandoned page on retry.
export function featureComponent(loader: () => Promise<{ default: Component }>) {
  return defineComponent({
    inheritAttrs: false,
    setup(_, { attrs, slots }) {
      const component = shallowRef<Component>()
      const failed = shallowRef(false)
      let active = true
      onScopeDispose(() => { active = false })
      async function load() {
        failed.value = false
        try {
          const feature = await loader()
          if (active) component.value = feature.default
        } catch (error) {
          console.error('[feature-package]', error)
          if (active) failed.value = true
        }
      }
      void load()
      return () => {
        if (component.value) return h(component.value, attrs, slots)
        return failed.value
          ? h('button', { class: 'btn ghost', onClick: load }, t('重试'))
          : h('view', { class: 'muted', role: 'status' }, t('加载中'))
      }
    },
  })
}

/** Keep the first render synchronous; download only after that view is ready. */
export function useResourcePage(loader: () => Promise<{ default: Component }>) {
  const ready = shallowRef(false)
  let active = true
  onScopeDispose(() => { active = false })
  void resourcesReady.then(source => {
    if (!active) return
    ready.value = true
    if (source === 'bundled') notifyImageUnavailable()
  })
  useReady(() => {
    wx.nextTick(() => { void startResources() })
  })
  const Content = featureComponent(loader)
  return { ready, Content }
}
