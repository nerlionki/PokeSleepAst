<script setup lang="ts">
import { onBeforeUnmount, onMounted, shallowRef, useId, watch } from 'vue'
import { notifyImageUnavailable } from '../platform/imageNotice'
import { resolveImagePath } from '../platform/images'
import { whenImageVisible } from '../platform/imageVisibility'
import { nextTick as afterNativeRender } from '@tarojs/taro'
const props = defineProps<{ src?: string; alt?: string }>()
const emit = defineEmits<{ error: [] }>()
const loaded = shallowRef('')
const visible = shallowRef(false)
const imageId = 'resource-image-' + useId().replace(/[^a-zA-Z0-9_-]/g, '')
let stopObserving: (() => void) | undefined
onMounted(() => { stopObserving = whenImageVisible(imageId, () => { visible.value = true }, afterNativeRender) })
onBeforeUnmount(() => stopObserving?.())
function onError() {
  if (!props.src) return
  notifyImageUnavailable()
  emit('error')
}

watch([() => props.src, visible], async ([src, isVisible], _previous, onCleanup) => {
  let active = true
  onCleanup(() => { active = false })
  loaded.value = ''
  if (!src || !isVisible) return
  try {
    const path = await resolveImagePath(src)
    if (active) loaded.value = path
  } catch {
    if (active) onError()
  }

}, { immediate: true })
</script>
<template><image :id="imageId" :data-resource-id="imageId" :class="{ 'resource-awaiting-image': !visible }" :src="loaded || undefined" mode="aspectFit" :lazy-load="true" @error="loaded && onError()" /></template>
