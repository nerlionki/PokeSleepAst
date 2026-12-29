<script setup lang="ts">
import { t as translateUi } from '../../ui/i18n'
import { shallowRef } from 'vue'
import { canSwitchDataSource, switchDataSource } from '#platform/dataSource'
import { activeSnapshot, resourceContext, RESOURCE_ORIGIN, type ResourceContext } from '../../resources/runtime'
import { taskNavigationLocked } from '../../composables/taskNavigationLock'
const current = resourceContext()
const snapshot = activeSnapshot()
const busy = shallowRef(false)
const error = shallowRef('')
async function select(context: ResourceContext) {
  if (busy.value || taskNavigationLocked.value) return
  busy.value = true; error.value = ''
  try { await switchDataSource(context) }
  catch (cause) { error.value = cause instanceof Error ? cause.message : '切换失败，请重试' }
  finally { busy.value = false }
}
</script>
<template>
  <section v-if="canSwitchDataSource" class="card stack">
    <h3>{{ translateUi("数据源") }}</h3>
    <div class="data-source-row"><span class="muted">{{ translateUi("当前") }}</span><strong>{{ current === 'test' ? translateUi("测试源") : translateUi("正式数据源") }}</strong></div>
    <div v-if="snapshot" class="data-source-row"><span class="muted">{{ translateUi("资料版本") }}</span><strong>{{ String(snapshot.manifest.version) }}</strong></div>
    <p v-else class="amber">{{ translateUi("网络数据未就绪，正在使用本地兜底资料") }}</p>
    <div class="row data-source-options">
      <button v-for="item in (['prod', 'test'] as const)" :key="item" class="btn ghost" :class="{ 'data-source-current': current === item }" type="button" :aria-pressed="current === item" :disabled="busy || taskNavigationLocked || current === item" @click="select(item)">{{ item === 'prod' ? translateUi("正式数据源") : translateUi("测试源") }}</button>
    </div>
    <p class="muted">{{ translateUi("切换后重新打开应用，宝可梦、食谱、食材与计算将使用所选网络数据。") }}</p>
    <p class="muted data-source-origin">{{ RESOURCE_ORIGIN }}/{{ current }}/</p>
    <p v-if="error" role="alert" class="amber">{{ translateUi(error) }}</p>
  </section>
</template>
<style scoped>
.data-source-row { display: flex; justify-content: space-between; flex-wrap: wrap; align-items: baseline; gap: 8px; min-width: 0; }
.data-source-row strong { overflow-wrap: anywhere; }
.data-source-options > .btn { flex: 1 1 100px; min-width: 0; }
.data-source-options .data-source-current { color: var(--sage); border-color: var(--sage); opacity: 1; }
.data-source-origin { min-width: 0; overflow-wrap: anywhere; font-size: var(--font-13); }
</style>
