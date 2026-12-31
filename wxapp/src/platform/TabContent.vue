<script setup lang="ts">
import { provide, nextTick, computed, shallowRef, watch } from 'vue'
import { pageScrollLocks } from './pageScrollLock'
import { useRoute } from './router'

const props = defineProps<{ resetOn?: string }>()
const anchor = shallowRef<string>()
const page = useRoute().name
const scrollEnabled = computed(() => !pageScrollLocks.has(page))
const scrollTop = shallowRef<number>()
let current = 0
let saved = 0
function onScroll(event: { detail: { scrollTop: number } }) {
  current = event.detail.scrollTop
}
provide('tabScroll', {
  enter() {
    saved = current
    scrollTop.value = undefined
    anchor.value = anchor.value === 'tab-content-start' ? 'tab-content-top' : 'tab-content-start'
  },
  back() {
    anchor.value = undefined
    void nextTick(() => { scrollTop.value = saved })
  },
})
watch(() => props.resetOn, () => {
  anchor.value = anchor.value === 'tab-content-start' ? 'tab-content-top' : 'tab-content-start'
})
</script>

<template>
  <view class="tab-content-viewport">
    <scroll-view class="tab-content" :scroll-y="scrollEnabled" :scroll-into-view="anchor" :scroll-top="scrollTop" @scroll="onScroll">
      <view id="tab-content-top" />
      <view id="tab-content-start" />
      <slot />
    </scroll-view>
  </view>
</template>
