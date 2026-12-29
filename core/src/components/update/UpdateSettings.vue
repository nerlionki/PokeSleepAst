<script setup lang="ts">
import { t as translateUi } from '../../ui/i18n'
import { useUpdateStore } from '../../stores/update'
const store = useUpdateStore()
</script>

<template>
  <section v-if="store.supported" class="card stack update-settings">
    <h3>{{ translateUi("应用更新") }}</h3>
    <div class="update-version"><span class="muted">{{ translateUi("当前版本") }}</span><strong>{{ store.currentVersion }}</strong></div>
    <button class="btn" type="button" :disabled="store.busy" @click="store.check()">
      {{ store.phase === 'checking' ? translateUi("正在检查…") : translateUi("检查更新") }}
    </button>
    <a class="update-link" href="https://github.com/nerlionki/PokeSleepAst/releases" target="_blank" rel="noopener noreferrer"><span>{{ translateUi("前往发布页下载") }}</span><span aria-hidden="true">↗</span></a>
    <p v-if="store.message" class="muted" role="status">{{ translateUi(store.message) }}</p>
  </section>
</template>
<style scoped>
.update-settings { width: 100%; max-width: 520px; min-width: 0; }
.update-version, .update-link { display: flex; justify-content: space-between; align-items: baseline; flex-wrap: wrap; gap: 8px; min-width: 0; }
.update-link { min-height: 44px; padding: 10px 0; color: var(--sage); }
</style>
