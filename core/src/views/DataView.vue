<script setup lang="ts">
  import { t as translateUi } from '../ui/i18n';
  import TabContent from '#platform/TabContent.vue';
  import Segmented from '../components/shared/Segmented.vue';
  import GuideEntry from '../components/shared/GuideEntry.vue';
  import { useTabSwipe } from '#platform/tabSwipe';
  import clientDefaults from '../data/client-defaults.resource';

  import { shallowRef } from 'vue';
  import { useFeaturesStore } from '../stores/features';
  const features = useFeaturesStore();
  import { usePageTab } from '../composables/usePageTab';
  import BerryPane from '../components/data/BerryPane.vue';
  import IngredientPane from '../components/data/IngredientPane.vue';
  import IslandPane from '../components/data/IslandPane.vue';
  import NaturePane from '../components/data/NaturePane.vue';
  import PotPane from '../components/data/PotPane.vue';
  import RecipePane from '../components/data/RecipePane.vue';
  import SkillPane from '../components/data/SkillPane.vue';
  import ItemPane from '../components/data/ItemPane.vue';
  import FlowerPane from '../components/data/FlowerPane.vue';
  import EventBundlesPane from '../components/data/EventBundlesPane.vue';
  import ActivityCalendarPane from '../components/data/ActivityCalendarPane.vue';
  import FriendshipMilesPane from '../components/data/FriendshipMilesPane.vue';
  const views_DataView_config_clientDefaults =
    clientDefaults.modules.views_DataView;

  const options = [
    { id: 'island', label: '营地' },
    { id: 'berry', label: '树果' },
    { id: 'ing', label: '食材' },
    { id: 'recipe', label: '食谱' },
    { id: 'skill', label: '技能' },
    { id: 'nature', label: '性格' },
    { id: 'pot', label: '锅容量' },
    { id: 'item', label: '道具' },
    { id: 'flower', label: '彩庆花' },
    { id: 'bundles', label: '活动礼包' },
    { id: 'calendar', label: '活动日历' },
    { id: 'friendship-miles', label: '友好哩程' }
  ] as const;
  const q = shallowRef(views_DataView_config_clientDefaults['qInitial']);
  const tabs = options.map(option => option.id);
  const tab = usePageTab(tabs, 'island');
  const swipe = useTabSwipe(tab, () =>
    tabs.filter(id => features.enabled('data', id))
  );
</script>

<template>
  <div
    @touchstart.stop="swipe.touchStart"
    @touchend.stop="swipe.touchEnd"
    @touchcancel.stop="swipe.touchCancel"
    class="stack fixed-tab-view"
  >
    <div class="v6-data-heading"><h2>{{ translateUi('资料') }}</h2></div>
    <GuideEntry page="data" :show-trigger="false" />
    <Segmented
      page-tabs
      guide-id="guide-data-tabs"
      v-model="tab"
      class="plan-tabs"
      :options="options"
    />
    <input
      v-model="q"
      class="picker-search"
      :aria-label="translateUi('搜索功能或名称')"
      :placeholder="translateUi('搜索功能或名称')"
    />
    <TabContent :reset-on="tab + ':' + q">
      <IslandPane v-if="tab === 'island'" :q="q" />
      <BerryPane v-else-if="tab === 'berry'" :q="q" />
      <IngredientPane v-else-if="tab === 'ing'" :q="q" />
      <RecipePane v-else-if="tab === 'recipe'" :q="q" />
      <SkillPane v-else-if="tab === 'skill'" :q="q" />
      <NaturePane v-else-if="tab === 'nature'" :q="q" />
      <PotPane v-else-if="tab === 'pot'" :q="q" />
      <ItemPane v-else-if="tab === 'item'" :q="q" />
      <FlowerPane v-else-if="tab === 'flower'" />
      <EventBundlesPane v-else-if="tab === 'bundles'" :q="q" />
      <ActivityCalendarPane v-else-if="tab === 'calendar'" :q="q" />
      <FriendshipMilesPane v-else-if="tab === 'friendship-miles'" :q="q" />
    </TabContent>
  </div>
</template>

<style scoped>
.v6-data-heading { flex: none; min-width: 0; padding-top: 8px; }
.v6-data-heading h2 { overflow-wrap: anywhere; }
</style>
