<script setup lang="ts">
import { t as translateUi } from '../../ui/i18n'
import { FEATURE_GROUPS, useFeaturesStore } from '../../stores/features'
import ToggleField from '../shared/ToggleField.vue'
const features = useFeaturesStore()
const columns = [FEATURE_GROUPS.slice(0, 2), FEATURE_GROUPS.slice(2)]
</script>
<template>
  <div class="v6-section-stack">
    <p class="muted">{{ translateUi("关闭后隐藏对应功能 tab，已保存的数据仍会保留。") }}</p>
    <p v-if="features.error" class="amber" role="alert">{{ translateUi(features.error) }}</p>
    <div class="v6-responsive-split">
      <div v-for="(groups, index) in columns" :key="index" class="v6-section-stack" :class="index ? 'v6-pane-detail' : 'v6-pane-main'">
        <section v-for="group in groups" :key="group.page" class="card stack">
          <h3>{{ translateUi(group.label) }}</h3>
          <ToggleField v-for="[id, label] in group.tabs" :key="id" :label="label"
            :model-value="features.enabled(group.page, id)"
            @update:model-value="value => { if (value !== features.enabled(group.page, id)) features.toggle(group.page, id) }" />
        </section>
      </div>
    </div>
  </div>
</template>
