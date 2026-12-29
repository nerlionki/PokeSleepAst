<script setup lang="ts">
import UiIconButton from '../../../core/src/components/shared/UiIconButton.vue'
import { t as translateUi } from '../../../core/src/ui/i18n'
import { useRoute, useRouter } from 'vue-router'
import DataSourcePane from '../../../core/src/components/profile/DataSourcePane.vue'
import FeaturesPane from '../../../core/src/components/profile/FeaturesPane.vue'
import BackupPane from '../../../core/src/components/profile/BackupPane.vue'
import AppearancePane from '../../../core/src/components/profile/AppearancePane.vue'
import CreditsPane from '../../../core/src/components/profile/CreditsPane.vue'
import SettingsPanel from '../components/layout/SettingsPanel.vue'
import ActivitySettings from '../../../core/src/components/shared/ActivitySettings.vue'
import RecipeLevelsPane from '../../../core/src/components/profile/RecipeLevelsPane.vue'
import UpdateSettings from '../../../core/src/components/update/UpdateSettings.vue'
import GuideEntry from '../../../core/src/components/shared/GuideEntry.vue'
import { useProfilePage } from '../../../core/src/composables/useProfilePage'
import { computed } from 'vue'
import AppLogsPane from '../components/profile/AppLogsPane.vue'
import ProfileEntry from '../../../core/src/components/profile/ProfileEntry.vue'
import { useUpdateStore } from '../stores/update'

const route = useRoute()
const router = useRouter()
const updater = useUpdateStore()
const { tab, userInfo, titles } = useProfilePage(updater.supported ? ['update'] : [])

const logsOpen = computed(() => route.query.tab === 'logs')
function showLogs(tab: 'home' | 'logs') {
  void router.push({ path: route.path, query: { ...route.query, tab } })
}
function goBack() {
  if (tab.value !== 'recipe-levels') {
    tab.value = 'home'
    return
  }
  const previous = router.options?.history.state.back
  const destination = typeof previous === 'string' ? router.resolve(previous) : null
  if (destination?.path === route.path && destination.query.tab === 'settings') router.back()
  else void router.replace({ path: route.path, query: { ...route.query, tab: 'settings' } })
}
</script>

<template>
  <div class="v6-section-stack form-pane v6-layout-wide profile-page">
    <template v-if="logsOpen">
      <div class="profile-subpage-header"><UiIconButton icon="back" :label="translateUi('返回我的')" @click="showLogs('home')" /><h2>{{ translateUi("应用日志") }}</h2></div>
      <AppLogsPane />
    </template>
    <template v-else-if="tab === 'home'">
      <h2>{{ translateUi('我的') }}</h2>
      <section v-if="userInfo" class="card"><h3>{{ userInfo.name }}</h3></section>
      <div class="v6-responsive-split">
        <div class="v6-pane-main v6-section-stack">
          <section class="stack">
            <h3>{{ translateUi('数据与计算') }}</h3>
            <ProfileEntry icon="⇅" label="导入 / 导出" description="Box 备份与恢复" @select="tab = 'backup'" />
            <ProfileEntry icon="☷" label="全局设置" description="营地、作息与料理" @select="tab = 'settings'" />
            <ProfileEntry icon="✧" label="活动加成自定义" description="活动预设与 UP 设置" @select="tab = 'activity-customization'" />
          </section>
          <section class="stack">
            <h3>{{ translateUi('界面与功能') }}</h3>
            <ProfileEntry icon="Aa" label="外观设置" description="语言、主题、字体与字号" @select="tab = 'appearance'" />
            <ProfileEntry icon="☑" label="功能开关" description="选择显示的页面" @select="tab = 'features'" />
          </section>
        </div>
        <div class="v6-pane-detail v6-section-stack">
          <section class="stack">
            <h3>{{ translateUi('关于应用') }}</h3>
            <ProfileEntry icon="♡" label="鸣谢" description="资料来源与贡献者" @select="tab = 'credits'" />
            <ProfileEntry v-if="updater.supported" icon="↻" label="检查更新" description="查看当前版本" @select="tab = 'update'" />
            <ProfileEntry icon="≡" label="应用日志" description="记录与导出异常" @select="showLogs('logs')" />
            <GuideEntry page="profile" />
          </section>
          <DataSourcePane />
        </div>
      </div>
    </template>
    <template v-else>
      <div class="profile-subpage-header"><UiIconButton icon="back" :label="translateUi(tab === 'recipe-levels' ? '返回' : '返回我的')" @click="goBack" /><h2>{{ translateUi(titles[tab]) }}</h2></div>
      <FeaturesPane v-if="tab === 'features'" />
      <BackupPane v-else-if="tab === 'backup'" />
      <AppearancePane v-else-if="tab === 'appearance'" />
      <SettingsPanel v-else-if="tab === 'settings'" embedded @close="tab = 'home'" @recipes="tab = 'recipe-levels'" />
      <ActivitySettings v-else-if="tab === 'activity-customization'" />
      <RecipeLevelsPane v-else-if="tab === 'recipe-levels'" />
      <CreditsPane v-else-if="tab === 'credits'" />
      <UpdateSettings v-else-if="tab === 'update'" />
    </template>
  </div>
</template>
