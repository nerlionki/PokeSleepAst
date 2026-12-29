import { computed, nextTick, onMounted, onScopeDispose, shallowRef, watch, type Ref } from 'vue'
import { boxScrollOffset, measureBoxRows } from '#platform/boxRows'
import { useViewport } from '#platform/viewport'
import { useAppearanceStore } from '../stores/appearance'
import { language } from '../ui/i18n'
import { v6CardColumns } from '../ui/responsive'
import type { BoxPokemon } from '../types'

// Row heights include the trailing gap. Measure the mounted rows only, since
// nicknames, translations, accessibility settings and preview content can wrap.
export function useBoxWindow(
  items: Readonly<Ref<readonly BoxPokemon[]>>,
  view: Readonly<Ref<'grid' | 'list' | 'detail'>>,
  width: Readonly<Ref<number>>,
  resetKey: Readonly<Ref<string>>,
  id: string,
) {
  const viewport = useViewport()
  const appearance = useAppearanceStore()
  const columns = computed(() => view.value === 'grid'
    ? Math.max(3, v6CardColumns(width.value, 110, 8))
    : view.value === 'list' ? 1 : v6CardColumns(width.value, 300))
  const rowStyle = computed(() => ({ gridTemplateColumns: 'repeat(' + columns.value + ',minmax(0,1fr))' }))
  const revision = shallowRef(0)
  const top = shallowRef(0)
  const collapsed = computed(() => top.value > 72 && items.value.length / columns.value > 9)
  const height = computed(() => Math.max(210, Math.floor(viewport.value.visibleHeight - (collapsed.value ? 292 : 420))))
  const scrollStyle = computed(() => ({ height: height.value + 'px' }))
  const heights = new Map<number, number>()
  const measured = shallowRef(0)
  const offsets = computed(() => {
    void measured.value
    const estimate = view.value === 'grid' ? 154 : view.value === 'list' ? 82 : 290
    const values = [0]
    for (let i = 0; i < Math.ceil(items.value.length / columns.value); i++) {
      values.push(values[i]! + (heights.get(i) ?? estimate))
    }
    return values
  })
  function locate(y: number) {
    const edges = offsets.value
    let lo = 0, hi = edges.length - 1
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2)
      if (edges[mid + 1]! <= y) lo = mid + 1
      else hi = mid
    }
    return Math.min(lo, Math.max(0, edges.length - 2))
  }
  const start = computed(() => Math.max(0, locate(top.value) - 3))
  const end = computed(() => Math.min(offsets.value.length - 1, locate(top.value + height.value) + 4))
  const before = computed(() => offsets.value[start.value]! + 'px')
  const after = computed(() => (offsets.value.at(-1)! - offsets.value[end.value]!) + 'px')
  const rows = computed(() => {
    const result = []
    for (let index = start.value; index < end.value; index++) {
      const first = index * columns.value
      result.push({ index, members: items.value.slice(first, first + columns.value) })
    }
    return result
  })
  let generation = 0
  watch([resetKey, view, columns], () => {
    top.value = 0
    revision.value++
  })
  watch([items, width, view, language, () => appearance.variables], () => {
    heights.clear()
    measured.value++
  })
  async function measure() {
    const ticket = ++generation
    const visible = rows.value
    if (!visible.length) return
    await nextTick()
    const sizes = await measureBoxRows(id)
    if (ticket !== generation || sizes.length !== visible.length) return
    let changed = false
    sizes.forEach((size, i) => {
      const index = visible[i]!.index
      if (size > 0 && heights.get(index) !== size) {
        heights.set(index, size)
        changed = true
      }
    })
    if (changed) measured.value++
  }
  onMounted(measure)
  watch([rows, width, revision, language, () => appearance.variables], measure, { flush: 'post' })
  onScopeDispose(() => { generation++ })
  function scroll(event: Parameters<typeof boxScrollOffset>[0]) {
    top.value = Math.max(0, boxScrollOffset(event))
  }
  return { collapsed, revision, rowStyle, scrollStyle, rows, before, after, scroll }
}
