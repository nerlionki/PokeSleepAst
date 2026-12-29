import { nextTick, onMounted, onScopeDispose, shallowRef, watch } from 'vue'
import { contentBoxWidth } from '../../../core/src/ui/responsive'
import { useViewport } from './viewport'

let sequence = 0

/** Measure the actual layout content box without putting DOM access in shared panes. */
export function useContainerWidth() {
  const containerId = `v6-layout-${++sequence}`
  const width = shallowRef(0)
  const viewport = useViewport()
  let element: HTMLElement | null = null
  let observer: ResizeObserver | undefined
  let generation = 0
  let disposed = false

  async function refresh() {
    const current = ++generation
    await nextTick()
    if (disposed || current !== generation) return
    const node = document.getElementById(containerId)
    if (node !== element) {
      observer?.disconnect()
      element = node
      if (element && typeof ResizeObserver !== 'undefined') {
        observer ??= new ResizeObserver(() => { void refresh() })
        observer.observe(element)
      }
    }
    if (!element) { width.value = 0; return }
    const style = getComputedStyle(element)
    width.value = contentBoxWidth(element.getBoundingClientRect().width,
      style.paddingLeft, style.paddingRight, style.borderLeftWidth, style.borderRightWidth)
  }

  onMounted(() => { void refresh() })
  watch(viewport, () => { void refresh() }, { flush: 'post' })
  onScopeDispose(() => {
    disposed = true
    observer?.disconnect()
  })
  return { containerId, width, refresh }
}
