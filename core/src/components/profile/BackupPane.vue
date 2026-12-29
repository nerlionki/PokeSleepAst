<script setup lang="ts">
import { inputTarget, type FormInputEvent } from '../../ui/formInput'
import { gameText, t as translateUi } from '../../ui/i18n'
import { confirmRemoval } from '#platform/confirm'
import clientDefaults from '../../data/client-defaults.resource'

import { backupFileHint, exportText, importBackupText } from '#platform/backup'
import { computed, shallowRef, watch } from 'vue'
import { missingFromBackup, parseBackup } from '../../calc/backupFile'
import { speciesName } from '../../calc/boxFilter'
import { detectBoxSource, exportNative, exportSdrice } from '../../calc/boxio'
import ToggleField from '../shared/ToggleField.vue'
import { useContainerWidth } from '#platform/containerWidth'
import { v6SplitFits } from '../../ui/responsive'
import { resetPageScroll } from '#platform/pageScroll'
import { useBoxStore } from '../../stores/box'
import { useSettingsStore } from '../../stores/settings'
const components_profile_BackupPane_config_clientDefaults = clientDefaults.modules.components_profile_BackupPane


const box = useBoxStore()
const settings = useSettingsStore()
const msg = shallowRef(components_profile_BackupPane_config_clientDefaults["msgInitial"])
const messageValues = shallowRef<Parameters<typeof translateUi>[1]>()
type Backup = Awaited<ReturnType<typeof parseBackup>>
const report = shallowRef<Backup['migration']>()
const review = shallowRef<{ parsed: Backup; missing: Backup['pokemon'] }>()
const released = shallowRef(new Set<string>())
// A changed Box requires a fresh comparison before removals can be confirmed.
watch(() => review.value && box.pokemon, (current, previous) => {
  if (previous && current) review.value = undefined
}, { deep: true, flush: 'sync' })
const skippedCount = shallowRef(0)
const incoming = shallowRef(components_profile_BackupPane_config_clientDefaults["incomingInitial"])
const isIqdoohImport = computed(() => detectBoxSource(incoming.value) === 'iqdooh')
const iqdoohMaxSkillLevel = shallowRef(true)
const readingFile = shallowRef(false)
const { containerId, width } = useContainerWidth()
const wide = computed(() => v6SplitFits(width.value))
const controlsDisabled = computed(() => readingFile.value || !!review.value)
watch(review, value => { if (value && !wide.value) resetPageScroll() }, { flush: 'post' })
const mode = shallowRef<'native' | 'sdrice'>((components_profile_BackupPane_config_clientDefaults["modeInitial"] as unknown as 'native' | 'sdrice'))

async function exportBox() {
  messageValues.value = undefined
  skippedCount.value = 0
  const payload = mode.value === 'sdrice' ? exportSdrice(box.pokemon) : exportNative(box.pokemon)
  const text = JSON.stringify(payload, null, 2)
  try {
    msg.value = await exportText(text, mode.value === 'sdrice' ? 'sdrice-box.json' : 'pokesleep-box.json')
  }
  catch (cause) {
    msg.value = cause instanceof Error ? cause.message : '导出失败，请重试'
  }
}

async function chooseBackupFile() {
  if (readingFile.value || review.value) return
  readingFile.value = true
  try {
    const selected = await importBackupText()
    if (!selected) return
    incoming.value = selected.text
    msg.value = '已读取 {file}，请选择合并导入或覆盖导入；盒子尚未修改'
    messageValues.value = { file: selected.name }
    skippedCount.value = 0
  } catch (cause) {
    msg.value = cause instanceof Error ? cause.message : '文件读取失败，请重试'
    skippedCount.value = 0
  } finally { readingFile.value = false }
}

async function applyImport(replace: boolean) {
  if (readingFile.value || review.value) return
  readingFile.value = true
  report.value = undefined
  msg.value = ''
  skippedCount.value = 0
  try {
    const parsed = await parseBackup(incoming.value, iqdoohMaxSkillLevel.value)
    if (!parsed.pokemon.length) {
      msg.value = '没有可导入的宝可梦，请检查 JSON 格式与图鉴编号；盒子未修改'
      skippedCount.value = 0
      return
    }
    if (replace && !await confirmRemoval('确认覆盖盒子？当前盒子内的宝可梦将被替换。')) return
    if (!replace) {
      const missing = missingFromBackup(box.pokemon, parsed)
      if (missing.length) {
        released.value = new Set()
        review.value = { parsed, missing }
        return
      }
    }
    await saveImport(parsed, replace)
  } catch {
    msg.value = 'JSON 无法解析'
  } finally { readingFile.value = false }
}

function toggleReleased(uid: string, event: FormInputEvent) {
  const next = new Set(released.value)
  if (inputTarget(event).checked === true) next.add(uid)
  else next.delete(uid)
  released.value = next
}

async function confirmMerge() {
  if (!review.value || readingFile.value) return
  readingFile.value = true
  try { await saveImport(review.value.parsed, false, released.value) }
  finally { readingFile.value = false }
}

async function saveImport(parsed: Backup, replace: boolean, removed?: ReadonlySet<string>) {
  try {
    await box.importBackup(parsed.pokemon, replace, removed)
    review.value = undefined
    report.value = parsed.migration
    const label = parsed.source === 'rae' ? 'RAE v4' : parsed.source === 'iqdooh' ? 'iqdooh' : parsed.source === 'sdrice' ? 'sdrice' : parsed.source === 'native' ? translateUi('本机') : translateUi('混合')
    msg.value = replace ? '已覆盖导入 {count} 只（{source}）' : '已合并导入 {count} 只（{source}）'
    messageValues.value = { count: parsed.pokemon.length, source: label }
    skippedCount.value = parsed.skipped
  } catch { msg.value = '备份或写入失败，请检查存储空间' }
}

async function wipe() {
  if (!await confirmRemoval('确认清空盒子并重置设置？')) return
  box.replaceAll([])
  settings.reset()
  skippedCount.value = 0
  msg.value = '已清空盒子并重置设置'
}
</script>
<template>
  <div :id="containerId" class="v6-section-stack">
    <div class="v6-responsive-split">
      <!-- While a merge is awaiting review, mobile keeps the review on screen.
           On wider layouts the disabled original controls remain on the left. -->
      <div v-if="!review || wide" class="v6-pane-main v6-section-stack">
        <section class="card stack">
          <h3>{{ translateUi('本机 Box') }}</h3>
          <div class="backup-count"><span class="backup-count-number">{{ box.pokemon.length }}</span><span class="muted backup-count-unit">{{ translateUi('只宝可梦') }}</span></div>
          <p class="muted">{{ translateUi("支持本机、sdrice、iqdooh 和 RAE v4 盒子备份。缺失字段可在 Box 中补全。") }}</p>
        </section>
        <section class="card stack">
          <h3>{{ translateUi('导出备份') }}</h3>
          <div class="field">
            <label>{{ translateUi("导出格式") }}</label>
            <select v-model="mode" :disabled="controlsDisabled">
              <option value="native">{{ translateUi("本机 schemaVersion 2") }}</option>
              <option value="sdrice">{{ translateUi("sdrice 盒子数组") }}</option>
            </select>
          </div>
          <p v-if="mode === 'sdrice'" class="amber">{{ translateUi('第三方格式无法保留空食材槽、待确认字段和全部调校参数。建议同时导出本机备份。') }}</p>
          <button class="btn" type="button" :disabled="controlsDisabled" @click="exportBox">{{ translateUi("导出 Box JSON") }}</button>
        </section>
        <section class="card stack">
          <h3>{{ translateUi('导入备份') }}</h3>
          <button class="btn ghost" type="button" :disabled="controlsDisabled" @click="chooseBackupFile">{{ readingFile ? translateUi("正在读取文件…") : translateUi("选择 JSON 文件") }}</button>
          <p class="muted">{{ translateUi(backupFileHint) }}</p>
          <textarea v-model="incoming" :disabled="controlsDisabled" rows="6" :placeholder="translateUi('粘贴本机、sdrice 或 iqdooh Box JSON')" :aria-label="translateUi('待导入的 Box JSON')"></textarea>
          <ToggleField v-if="isIqdoohImport" v-model="iqdoohMaxSkillLevel" :disabled="controlsDisabled" label="土王导入缺失的主技能按满级处理" />
          <div class="row backup-actions">
            <button class="btn sage" type="button" :disabled="controlsDisabled" @click="applyImport(false)">{{ translateUi("合并导入") }}</button>
            <button class="btn ghost" type="button" :disabled="controlsDisabled" @click="applyImport(true)">{{ translateUi("覆盖导入") }}</button>
          </div>
        </section>
      </div>
      <div class="v6-pane-detail v6-section-stack">
        <section v-if="review" class="card stack">
          <h3>{{ translateUi('合并时确认') }}</h3>
          <strong>{{ translateUi('新文件中没有以下 {count} 只宝可梦。它们已放生吗？', { count: review.missing.length }) }}</strong>
          <p class="muted">{{ translateUi('请只勾选已放生的宝可梦。合并时会从本机 Box 移除勾选的个体，未勾选的全部保留。') }}</p>
          <div class="row backup-actions">
            <button class="btn sage" type="button" :disabled="readingFile" @click="confirmMerge">
              {{ released.size ? translateUi('合并并移除 {count} 只', { count: released.size }) : translateUi('全部保留并合并') }}
            </button>
            <button class="btn ghost" type="button" :disabled="readingFile" @click="review = undefined">{{ translateUi('取消') }}</button>
          </div>
          <label v-for="row in review.missing" :key="row.uid" class="backup-review-row">
            <span class="backup-review-name">
              <strong>{{ row.shiny ? '★ ' : '' }}{{ gameText(speciesName(row.pokeId)) }} · Lv.{{ row.level }}</strong>
              <span v-if="row.name && row.name !== speciesName(row.pokeId)"> · {{ row.name }}</span>
              <span class="muted"> · {{ gameText(row.nature) }} · #{{ row.uid.slice(-6) }}</span>
            </span>
            <input type="checkbox" :checked="released.has(row.uid)" :disabled="readingFile" @change="toggleReleased(row.uid, $event)">
          </label>
        </section>
        <section v-if="!review" class="card stack">
          <h3>{{ translateUi('本机设置') }}</h3>
          <button class="btn ghost" type="button" :disabled="readingFile" @click="wipe">{{ translateUi("清空本机缓存 / 重置设置") }}</button>
        </section>
      </div>
    </div>
    <p v-if="report" class="muted">{{ translateUi('待确认') }} {{ report.pending }} · {{ translateUi('引用冲突') }} {{ report.conflicts }}</p>
    <p v-if="msg" class="amber" role="status">{{ translateUi(msg, messageValues) }}{{ skippedCount ? ' ' + translateUi('跳过 {count} 条', { count: skippedCount }) : '' }}</p>
  </div>
</template>
<style scoped>
.backup-count { display: flex; flex-wrap: nowrap; align-items: baseline; gap: 6px; min-width: 0; white-space: nowrap; font-size: var(--font-28); font-weight: 700; font-variant-numeric: tabular-nums; }
.backup-count-number, .backup-count-unit { flex: 0 0 auto; white-space: nowrap; }
.backup-count .muted { font-size: var(--font-13); font-weight: 400; }
.backup-actions > .btn { flex: 1 1 120px; min-width: 0; }
.backup-review-row { display: flex; align-items: center; justify-content: space-between; min-height: 44px; gap: 10px; padding: 8px 0; border-top: 1px solid var(--line); }
.backup-review-name { flex: 1; min-width: 0; overflow-wrap: anywhere; }
</style>
