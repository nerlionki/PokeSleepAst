<script setup lang="ts">
import UiIconButton from '../../generated/components/shared/UiIconButton.vue'
import { t as translateUi } from '../../../../core/src/ui/i18n'
import { useRoute, useRouter } from 'vue-router'
import DataSourcePane from '../../generated/components/profile/DataSourcePane.vue'
import FeaturesPane from '../../generated/components/profile/FeaturesPane.vue'
import BackupPane from '../../generated/components/profile/BackupPane.vue'
import AppearancePane from '../../generated/components/profile/AppearancePane.vue'
import CreditsPane from '../../generated/components/profile/CreditsPane.vue'
import SettingsPanel from './SettingsPanel.vue'
import ActivitySettings from '../../generated/components/shared/ActivitySettings.vue'
import RecipeLevelsPane from '../../generated/components/profile/RecipeLevelsPane.vue'
import GuideEntry from '../../generated/components/shared/GuideEntry.vue'
import { useProfilePage } from '../../../../core/src/composables/useProfilePage'
import ShareEntry from '../../components/ShareEntry.vue'
import ProfileEntry from '../../generated/components/profile/ProfileEntry.vue'

const route = useRoute()
const router = useRouter()
const { tab, userInfo, titles } = useProfilePage()

function goBack() {
  if (tab.value !== 'recipe-levels') {
    tab.value = 'home'
    return
  }
  void router.replace({ path: route.path, query: { ...route.query, tab: 'settings' } })
}
</script>

<template>
  <view class="v6-section-stack form-pane v6-layout-wide profile-page">
    <template v-if="tab === 'home'">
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
            <GuideEntry page="profile" />
            <ShareEntry />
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
    </template>
  </view>
</template>
