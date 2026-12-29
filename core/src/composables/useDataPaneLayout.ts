import { computed, watch } from 'vue'
import { useContainerWidth } from '#platform/containerWidth'
import { dataPaneGeometry } from '../ui/dataPaneLayout'
import { useAppearanceStore } from '../stores/appearance'

/** Data panes opt into a split only when their own content box fits both sections. */
export function useDataPaneLayout() {
  const { containerId, width, refresh } = useContainerWidth()
  const appearance = useAppearanceStore()
  const geometry = computed(() => dataPaneGeometry(width.value, Number.parseFloat(appearance.variables['--font-16'] ?? '16')))
  const wide = computed(() => geometry.value.wide)
  const layoutStyle = computed(() => ({
    '--v6-main-min-width': `${geometry.value.main}px`,
    '--v6-detail-min-width': `${geometry.value.detail}px`,
  }))
  const iconColumns = computed(() => geometry.value.iconColumns)
  watch(() => appearance.variables, () => { void refresh() }, { flush: 'post' })
  return { containerId, width, wide, layoutStyle, iconColumns, refresh }
}
