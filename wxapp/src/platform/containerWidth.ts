import { nextTick, onMounted, onScopeDispose, shallowRef, watch } from 'vue'
import Taro, { useDidShow } from '@tarojs/taro'
import { contentBoxWidth } from '../../../core/src/ui/responsive'
import { useViewport } from './viewport'

let sequence = 0
const horizontalEdges = ['padding-left', 'padding-right', 'border-left-width', 'border-right-width'] as const

/** Native selector query; call refresh after conditional sections or font changes. */
export function useContainerWidth() {
  const containerId = `v6-layout-${++sequence}`
  const width = shallowRef(0)
  const viewport = useViewport()
  let generation = 0
  let disposed = false

  async function refresh() {
    const current = ++generation
    await nextTick()
    await new Promise<void>(resolve => Taro.nextTick(resolve))
    if (disposed || current !== generation) return
    const query = Taro.createSelectorQuery()
    query.select('#' + containerId).fields({ size: true, computedStyle: [...horizontalEdges] })
    query.exec(results => {
      if (disposed || current !== generation) return
      const box = results?.[0] as ({ width: number } & Partial<Record<typeof horizontalEdges[number], string>>) | null | undefined
      width.value = box ? contentBoxWidth(box.width, ...horizontalEdges.map(edge => box[edge])) : 0
    })
  }

  onMounted(() => { void refresh() })
  useDidShow(() => { void refresh() })
  watch(viewport, () => { void refresh() }, { flush: 'post' })
  onScopeDispose(() => { disposed = true; generation++ })
  return { containerId, width, refresh }
}
