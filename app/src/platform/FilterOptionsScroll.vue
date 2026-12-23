<script setup lang="ts">
withDefaults(defineProps<{ bounded?: boolean }>(), { bounded: true })
</script>

<template>
  <div v-if="bounded" class="filter-options-scroll"><slot /></div>
  <slot v-else />
</template>

<style scoped>
.filter-options-scroll {
  height: 176px;
  min-width: 0;
  flex: none;
  overflow-y: auto;
  overscroll-behavior-y: contain;
}
</style>
