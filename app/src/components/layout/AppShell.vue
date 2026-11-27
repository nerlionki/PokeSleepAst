<script setup lang="ts">
import { t as translateUi, language } from '../../../../core/src/ui/i18n'
import { useFeaturesStore } from '../../../../core/src/stores/features'
import TabIcon from './TabIcon.vue'
import GuideTour from '../../../../core/src/components/shared/GuideTour.vue'
import { taskNavigationLocked } from '../../../../core/src/composables/taskNavigationLock'
import { usePageTab } from '../../../../core/src/composables/usePageTab'
import { onMounted, watchEffect } from 'vue'
import { useAppearanceStore } from '../../../../core/src/stores/appearance'
import { RouterLink, RouterView, useRoute } from 'vue-router'
import { tabDestination } from '../../router'
import { useBoxStore } from '../../stores/box'
import { usePlanStore } from '../../stores/plans'
import { useRosterStore } from '../../stores/roster'
import { useSettingsStore } from '../../stores/settings'
import UpdateDialog from '../update/UpdateDialog.vue'
import { useUpdateStore } from '../../stores/update'
import { useViewport } from '../../platform/viewport'
import { viewportVariables } from '../../../../core/src/ui/responsive'

const route = useRoute()
const pokemonTab = usePageTab(['dex', 'box', 'wall'] as const, 'dex')
const settings = useSettingsStore()
const updater = useUpdateStore()
const appearance = useAppearanceStore()
const viewport = useViewport()
watchEffect(() => {
  document.documentElement.lang = language.value
  for (const [key, value] of Object.entries(appearance.variables)) document.documentElement.style.setProperty(key, value)
  for (const [key, value] of Object.entries(viewportVariables(viewport.value))) document.documentElement.style.setProperty(key, value)
})

onMounted(async () => {
  void updater.initialize()
  await Promise.all([
    settings.hydrate(),
    useFeaturesStore().hydrate(),
    appearance.hydrate(),
    useBoxStore().hydrate(),
    useRosterStore().hydrate(),
    usePlanStore().hydrate(),
  ])
})
</script>

<template>
  <div class="app-shell" :class="{
    'dex-shell': route.name === 'pokemon' && pokemonTab === 'dex',
    'pokemon-list-shell': route.name === 'pokemon' && pokemonTab !== 'dex',
    'fixed-tabs-shell': route.name === 'plan' || route.name === 'data' || route.name === 'team',
  }">
    <main class="page">
      <RouterView />
    </main>
    <nav class="tabbar" :inert="taskNavigationLocked" :aria-disabled="taskNavigationLocked">
      <RouterLink :to="tabDestination('pokemon')">
        <TabIcon name="pokemon" />
        {{ translateUi("宝可梦") }}
      </RouterLink>
      <RouterLink :to="tabDestination('plan')">
        <TabIcon name="plan" />
        {{ translateUi("规划") }}
      </RouterLink>
      <RouterLink :to="tabDestination('team')">
        <TabIcon name="team" />
        {{ translateUi("配队") }}
      </RouterLink>
      <RouterLink :to="tabDestination('data')">
        <TabIcon name="data" />
        {{ translateUi("资料") }}
      </RouterLink>
      <RouterLink :to="tabDestination('profile')">
        <TabIcon name="profile" />
        {{ translateUi("我的") }}
      </RouterLink>
    </nav>
    <UpdateDialog />
    <GuideTour />
  </div>
</template>
