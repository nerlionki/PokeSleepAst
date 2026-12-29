import { shallowReactive, type ObjectDirective } from 'vue'
import { route } from './router'

export const pageScrollLocks = shallowReactive(new Map<string, number>())
const owners = new WeakMap<object, string>()

function syncScrollLock(element: object, locked: boolean) {
  const owner = owners.get(element)
  if (locked) {
    if (owner) return
    const page = route.name
    owners.set(element, page)
    pageScrollLocks.set(page, (pageScrollLocks.get(page) ?? 0) + 1)
  } else if (owner) {
    owners.delete(element)
    const count = pageScrollLocks.get(owner) ?? 0
    if (count <= 1) pageScrollLocks.delete(owner)
    else pageScrollLocks.set(owner, count - 1)
  }
}

export const modalScrollLock: ObjectDirective<object, (() => void) | undefined> = {
  mounted(element, binding) { syncScrollLock(element, Boolean(binding.value)) },
  updated(element, binding) { syncScrollLock(element, Boolean(binding.value)) },
  beforeUnmount(element) { syncScrollLock(element, false) },
}
