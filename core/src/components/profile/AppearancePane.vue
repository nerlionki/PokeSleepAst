<script setup lang="ts">
import { t as translateUi, hasInterfaceTranslations, language, languages, setLanguage, t } from '../../ui/i18n'
import { confirmRemoval as confirmAction } from '#platform/confirm'
import type { Language } from '../../ui/i18n'
import clientDefaults from '../../data/client-defaults.resource'

import { ref, watch } from 'vue'
import { useAppearanceStore } from '../../stores/appearance'
import { colorFields, fontFamilies, fontSizes, themes } from '../../ui/appearance'
import type { Appearance, ColorKey, Palette } from '../../ui/appearance'
import ColorPicker from '../shared/ColorPicker.vue'
const components_profile_AppearancePane_config_clientDefaults = clientDefaults.modules.components_profile_AppearancePane

const appearance = useAppearanceStore()
const draft = ref<Palette>({ ...appearance.palette })
const message = ref(components_profile_AppearancePane_config_clientDefaults["messageInitial"])
const changingLanguage = ref(false)
const activeColor = ref<ColorKey | null>((components_profile_AppearancePane_config_clientDefaults["activeColorInitial"] as unknown as ColorKey | null))
watch(() => appearance.palette, palette => { draft.value = { ...palette } }, { deep: true })
function theme(id: Appearance['theme']) {
  message.value = ''
  void appearance.update({ ...appearance.settings, theme: id, colors: {} })
}
function fontSize(id: Appearance['fontSize']) { void appearance.update({ ...appearance.settings, fontSize: id }) }
function fontFamily(id: Appearance['fontFamily']) { void appearance.update({ ...appearance.settings, fontFamily: id }) }
function applyColors() {
  void appearance.update({ ...appearance.settings, colors: { ...draft.value } })
  message.value = '自定义颜色已应用。'
}
async function selectLanguage(next: Language) {
  if (next === language.value || changingLanguage.value) return
  const label = languages.find(option => option.id === next)!.label
  changingLanguage.value = true
  try {
    if (!await confirmAction('确认将界面语言切换为{language}？', { language: label })) return
    message.value = ''
    await setLanguage(next)
  }
  catch { message.value = '语言已切换，但未能保存到本机。' }
  finally { changingLanguage.value = false }
}
function reset() { void appearance.reset(); message.value = '已恢复默认外观。' }
</script>
<template>
  <div class="v6-responsive-split appearance-settings">
    <div class="v6-pane-main v6-section-stack">
      <section class="card stack">
        <h3>{{ t('界面语言') }}</h3>
        <div class="appearance-choices" role="group" :aria-label="t('界面语言')">
          <button v-for="option in languages" :key="option.id" type="button" class="btn ghost" :class="{ selected: language === option.id }" :aria-pressed="language === option.id" :disabled="changingLanguage" @click="selectLanguage(option.id)">{{ option.label }}</button>
        </div>
        <p v-if="!hasInterfaceTranslations(language)" class="muted appearance-hint">{{ t('当前资料缺少所选语言的界面翻译，缺失内容将显示简体中文。') }}</p>
      </section>
      <section class="card stack">
        <h3>{{ translateUi("主题") }}</h3>
        <div class="appearance-themes" role="group" :aria-label="translateUi('主题')">
          <button v-for="item in themes" :key="item.id" type="button" class="btn ghost appearance-choice" :class="{ selected: appearance.settings.theme === item.id }" :aria-pressed="appearance.settings.theme === item.id" @click="theme(item.id)">
            <span class="appearance-swatches" aria-hidden="true"><span v-for="color in [item.colors.ink, item.colors.amber, item.colors.sage]" :key="color" :style="{ backgroundColor: color }"></span></span>
            <span class="appearance-theme-name">{{ translateUi(item.name) }}</span>
            <span class="appearance-theme-indicator" aria-hidden="true">{{ appearance.settings.theme === item.id ? '✓' : '○' }}</span>
          </button>
        </div>
        <p class="muted appearance-hint">{{ translateUi("即时应用并保存在本机。切换主题会重置自定义颜色。") }}</p>
      </section>
      <section class="card stack">
        <h3>{{ translateUi("字体") }}</h3>
        <div class="appearance-choices" role="group" :aria-label="translateUi('字体')"><button v-for="item in fontFamilies" :key="item.id" type="button" class="btn ghost" :class="{ selected: appearance.settings.fontFamily === item.id }" :aria-pressed="appearance.settings.fontFamily === item.id" :style="{ fontFamily: item.family }" @click="fontFamily(item.id)">{{ translateUi(item.name) }}</button></div>
        <p class="muted appearance-hint">{{ translateUi("使用设备自带字体，即时应用并记忆选择。设备缺少对应字体时使用系统替代字体。") }}</p>
      </section>
    </div>
    <div class="v6-pane-detail v6-section-stack">
      <section class="card stack">
        <h3>{{ translateUi("字号") }}</h3>
        <div class="appearance-choices" role="group" :aria-label="translateUi('字号')"><button v-for="item in fontSizes" :key="item.id" type="button" class="btn ghost" :class="{ selected: appearance.settings.fontSize === item.id }" :aria-pressed="appearance.settings.fontSize === item.id" @click="fontSize(item.id)">{{ translateUi(item.name) }}</button></div>
        <p class="muted appearance-hint">{{ translateUi("页面标题、正文、表单和按钮会按同一档位调整。") }}</p>
      </section>
      <section class="card stack">
        <h3>{{ translateUi("自定义颜色") }}</h3>
        <p class="muted appearance-hint">{{ translateUi("点击色块打开调色板，选好后应用。请保持文字与背景清晰可辨。") }}</p>
        <div class="stack">
          <div v-for="field in colorFields" :key="field.key" class="appearance-color-row" :class="{ 'appearance-color-expanded': activeColor === field.key }">
            <span class="appearance-color-label">{{ translateUi(field.label) }}</span>
            <div class="appearance-color-control">
              <ColorPicker v-model="draft[field.key]" :label="field.label" :open="activeColor === field.key" @update:open="activeColor = $event ? field.key : null" />
            </div>
          </div>
        </div>
        <button class="btn" type="button" @click="applyColors">{{ translateUi("应用自定义颜色") }}</button>
      </section>
      <p v-if="message" role="status">{{ t(message) }}</p>
      <p v-if="appearance.error" class="rose" role="alert">{{ translateUi(appearance.error) }}</p>
      <button class="btn ghost" type="button" @click="reset">{{ translateUi("恢复默认外观") }}</button>
    </div>
  </div>
</template>
<style scoped>
.appearance-hint { margin: 0; font-size: var(--font-13); line-height: 1.6; }
.appearance-choices { display: flex; flex-wrap: wrap; gap: 8px; }
.appearance-choices > button { flex: 1 1 64px; min-width: 0; min-height: 44px; white-space: normal; overflow-wrap: anywhere; }
.appearance-themes { display: flex; flex-direction: column; gap: 8px; }
.appearance-choices .selected,
.appearance-themes .selected { border-color: var(--amber); color: var(--amber); }
.appearance-choice { display: flex; align-items: center; gap: 8px; min-width: 0; min-height: 48px; text-align: left; }
.appearance-swatches { display: flex; gap: 3px; flex: none; }
.appearance-swatches > span { width: 16px; height: 16px; border: 1px solid var(--line); border-radius: 4px; flex: none; }
.appearance-theme-name { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.appearance-theme-indicator { flex: none; }
.appearance-color-row { display: flex; align-items: center; flex-wrap: wrap; justify-content: space-between; gap: 8px; min-width: 0; }
.appearance-color-label { flex: 1 1 80px; min-width: 0; overflow-wrap: anywhere; }
.appearance-color-control { flex: 0 1 132px; max-width: 100%; min-width: 0; }
.appearance-color-expanded .appearance-color-control { flex: 1 1 100%; }
</style>
