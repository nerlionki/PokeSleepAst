<script setup lang="ts">
import { t as translateUi } from '../../../../core/src/ui/i18n'
import { shallowRef } from 'vue'
import { appLogSnapshot, exportAppLogs, recordAppLog } from '../../platform/appLogs'

const snapshot = shallowRef(appLogSnapshot())
const busy = shallowRef(false)
const message = shallowRef('')
async function exportLogs() {
  if (busy.value) return
  busy.value = true; message.value = ''
  try { message.value = await exportAppLogs() }
  catch (error) {
    recordAppLog('logs.export', error)
    message.value = error instanceof Error ? error.message : '日志导出失败，请重试。'
  } finally { snapshot.value = appLogSnapshot(); busy.value = false }
}
</script>

<template>
  <div class="v6-responsive-split">
    <section class="card stack v6-pane-main">
      <h3>{{ translateUi("已记录") }}</h3>
      <p class="app-log-count">{{ snapshot.logs.length }} <span class="muted">{{ translateUi("条日志") }}</span></p>
      <p class="muted">{{ translateUi("自动记录应用异常及计算失败，最多保留最近 200 条。") }}</p>
    </section>
    <section class="card stack v6-pane-detail">
      <h3>{{ translateUi("导出日志") }}</h3>
      <p v-if="!snapshot.storageAvailable" class="amber" role="status">{{ translateUi("本地日志存储暂不可用，请在关闭应用前导出本次日志。") }}</p>
      <p class="muted">{{ translateUi("文件包含 App 版本、运行环境和错误详情，便于排查问题。") }}</p>
      <button class="btn" type="button" :disabled="busy" @click="exportLogs">{{ busy ? translateUi("正在导出…") : translateUi("导出日志 JSON") }}</button>
      <p v-if="message" class="muted" role="status">{{ translateUi(message) }}</p>
    </section>
  </div>
</template>
<style scoped>
.app-log-count { font-size: var(--font-28); font-weight: 700; font-variant-numeric: tabular-nums; }
.app-log-count .muted { font-size: var(--font-13); font-weight: 400; }
</style>
