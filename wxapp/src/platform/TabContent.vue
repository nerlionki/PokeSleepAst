<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue'
import { pageScrollLocks } from './pageScrollLock'
import { useRoute } from './router'

const props = defineProps<{ resetOn?: string }>()
const anchor = shallowRef<string>()
const page = useRoute().name
const scrollEnabled = computed(() => !pageScrollLocks.has(page))
watch(() => props.resetOn, () => {
  anchor.value = anchor.value === 'tab-content-start' ? 'tab-content-top' : 'tab-content-start'
})
</script>

<template>
  <view class="tab-content-viewport">
    <scroll-view class="tab-content" :scroll-y="scrollEnabled" :scroll-into-view="anchor">
      <view id="tab-content-top" />
      <view id="tab-content-start" />
      <slot />
    </scroll-view>
  </view>
</template>
