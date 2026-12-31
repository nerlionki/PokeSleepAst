<script setup lang="ts" generic="T extends string">
import { t as translateUi } from '../../ui/i18n'
import { taskNavigationLocked } from '../../composables/taskNavigationLock'
import SegmentedControl from './SegmentedControl.vue'
import { useContainerWidth } from '#platform/containerWidth'
import { useAppearanceStore } from '../../stores/appearance'
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useGuideStore } from '../../stores/guide'
import { useFeaturesStore } from '../../stores/features'
const props = withDefaults(defineProps<{
  options: readonly { id: T, label: string, disabled?: boolean }[]
  disabled?: boolean
  guideId?: string
  pageTabs?: boolean
}>(), { disabled: false })
const model = defineModel<T>({ required: true })
const route = useRoute()
const features = useFeaturesStore()
const visibleOptions = computed(() => props.options.filter(option => features.enabled(route.path.replace(/^\//, ''), option.id)))
const expanded = ref(false)
const { containerId, width } = useContainerWidth()
const appearance = useAppearanceStore()
const guide = useGuideStore()
watch(() => guide.mode, mode => { if (mode) expanded.value = false })
const capacity = computed(() => {
  const font = Number.parseFloat(appearance.variables['--font-16'] ?? '16')
  const minWidth = (route.path === '/pokemon' ? 4.4 : 5.2) * (font || 16)
  return Math.max(2, Math.floor(((width.value || 350) - 8) / minWidth))
})
const foldable = computed(() => visibleOptions.value.length > capacity.value)
const items = computed(() => {
  const all = visibleOptions.value
  if (expanded.value || !foldable.value) return all
  const first = all.slice(0, capacity.value - 1)
  const current = all.find(option => option.id === model.value)
  if (current && !first.includes(current)) first[first.length - 1] = current
  return first
})
watch(model, () => { expanded.value = false })
</script>

<template>
  <div v-if="pageTabs && visibleOptions.length" :id="containerId" class="page-tab-strip page-navigation">
    <div :id="guideId" class="seg page-options" :style="{ gridTemplateColumns: 'repeat(' + Math.min(capacity, items.length + Number(foldable)) + ', minmax(0, 1fr))' }">
      <button v-for="opt in items" :key="opt.id" :id="guideId ? guideId + '-' + opt.id : undefined"
        type="button" :disabled="disabled || taskNavigationLocked || opt.disabled"
        :aria-pressed="model === opt.id" :class="{ on: model === opt.id }"
        @click="model = opt.id; expanded = false">{{ translateUi(opt.label) }}</button>
      <button v-if="foldable" type="button" :disabled="disabled || taskNavigationLocked" :aria-expanded="expanded" @click="expanded = !expanded">
        {{ translateUi(expanded ? '收起' : '更多') }}<span class="nav-arrow" :class="{ up: expanded }" />
      </button>
    </div>
  </div>
  <SegmentedControl v-else-if="visibleOptions.length" v-model="model" :guide-id="guideId" :options="visibleOptions" :disabled="disabled || taskNavigationLocked" />
  <p v-else class="muted">{{ translateUi("本页功能已隐藏，可在“我的 → 功能开关”重新开启。") }}</p>
</template>

<style scoped>
.page-navigation { max-height: 48vh; overflow-y: auto; background: var(--ink-2); border-radius: 14px; }
.page-navigation .page-options button { min-height: 44px; padding: 5px 2px; font-size: var(--font-13); line-height: 1.3; white-space: normal; overflow-wrap: anywhere; gap: 6px; }
.page-navigation .page-options button.on { background: var(--card); box-shadow: inset 0 0 0 1px var(--amber); color: var(--amber); font-weight: 700; }
.nav-arrow { flex: none; width: 6px; height: 6px; border: solid currentColor; border-width: 0 1.5px 1.5px 0; transform: translateY(-2px) rotate(45deg); }
.nav-arrow.up { transform: translateY(2px) rotate(225deg); }
</style>
