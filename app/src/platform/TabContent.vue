<script setup lang="ts">
import { nextTick, provide, ref, watch } from 'vue'

const props = defineProps<{ resetOn?: string }>()
const content = ref<HTMLElement>()
let saved = 0
provide('tabScroll', {
  enter() {
    saved = content.value?.scrollTop ?? 0
    if (content.value) content.value.scrollTop = 0
  },
  back() {
    void nextTick(() => { if (content.value) content.value.scrollTop = saved })
  },
})
watch(() => props.resetOn, () => {
  if (content.value) content.value.scrollTop = 0
})
</script>

<template><div ref="content" class="tab-content"><slot /></div></template>
