<script setup lang="ts">
withDefaults(defineProps<{ bounded?: boolean }>(), { bounded: true })
</script>

<template>
  <scroll-view v-if="bounded" :scroll-y="true" style="width: 100%; height: 176px; flex: none;"
    @touchstart.stop @touchend.stop @touchcancel.stop>
    <custom-wrapper><slot /></custom-wrapper>
  </scroll-view>
  <slot v-else />
</template>
