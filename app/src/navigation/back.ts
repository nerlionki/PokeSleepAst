import { handleTaskNavigationBack } from '../../../core/src/composables/taskNavigationLock'
import type { ObjectDirective } from 'vue'
import type { Router } from 'vue-router'
import { lockPageScroll } from '../platform/pageScrollLock'

interface BackHandler { run: () => void; priority: () => number }

export function createBackStack() {
  const handlers: BackHandler[] = []
  return {
    add(run: () => void, priority: () => number = () => 20) {
      const handler = { run, priority }
      handlers.push(handler)
      return () => { const index = handlers.indexOf(handler); if (index >= 0) handlers.splice(index, 1) }
    },
    handle() {
      const top = [...handlers].reverse().sort((a, b) => b.priority() - a.priority())[0]
      if (!top) return false
      top.run()
      return true
    },
  }
}

export const backStack = createBackStack()
const registrations = new WeakMap<HTMLElement, { run: () => void; remove: () => void }>()
function syncBackDirective(element: HTMLElement, run?: () => void) {
  const existing = registrations.get(element)
  if (!run) {
    existing?.remove()
    registrations.delete(element)
  } else if (existing) {
    existing.run = run
  } else {
    const unlock = lockPageScroll()
    const handler = { run, remove: () => {} }
    const remove = backStack.add(() => handler.run(), () => Number.parseInt(getComputedStyle(element).zIndex) || 20)
    handler.remove = () => { remove(); unlock() }
    registrations.set(element, handler)
  }
}
export const backDirective: ObjectDirective<HTMLElement, (() => void) | undefined> = {
  mounted(element, binding) { syncBackDirective(element, binding.value) },
  updated(element, binding) { syncBackDirective(element, binding.value) },
  beforeUnmount(element) { syncBackDirective(element) },
}

export function installAndroidBack(router: Router, target: Pick<Window, 'addEventListener' | 'removeEventListener'> = window, confirmExit: () => Promise<void> = async () => {}) {
  let navigating = false
  let confirmingExit = false
  const stop = router.afterEach(() => { navigating = false })
  const onBack = () => {
    if (confirmingExit || handleTaskNavigationBack() || backStack.handle() || navigating) return
    const current = router.currentRoute.value
    const tabs = current.meta.backTabs
    const mainTab = Array.isArray(tabs)
    if (mainTab) {
      const section = typeof current.query.tab === 'string' && tabs.includes(current.query.tab) ? current.query.tab : tabs[0]
      // Each bottom tab's initial section is a boundary, even with older route history.
      if (section === tabs[0]) {
        confirmingExit = true
        void Promise.resolve().then(confirmExit).catch(error => console.warn('退出确认无法打开', error)).finally(() => { confirmingExit = false })
        return
      }
    }
    const previous = router.options.history.state.back
    const destination = typeof previous === 'string' ? router.resolve(previous) : null
    // Only move through app routes; never leave the WebView at the initial page.
    if (destination?.matched.length && (!mainTab || destination.path === current.path)) {
      navigating = true
      router.back()
    } else if (mainTab) {
      // A deep link into a section must return to this tab, rather than another main tab.
      navigating = true
      void router.replace({ path: current.path, query: { ...current.query, tab: tabs[0] } })
    }
  }
  target.addEventListener('appBackButton', onBack)
  return () => { stop(); target.removeEventListener('appBackButton', onBack) }
}
