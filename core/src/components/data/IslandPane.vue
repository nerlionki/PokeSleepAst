<script setup lang="ts">
import DialogScroll from '#platform/DialogScroll.vue'
  import { gameText, t as translateUi } from '../../ui/i18n';

  import clientDefaults from '../../data/client-defaults.resource';
  import { cloneData } from '../../calc/dataClone';

  import { computed, ref, shallowRef } from 'vue';
  import { ISLANDS, type PokeRow } from '../../calc/data';
  import {
    islandPokemon,
    islandUnlock,
    RANDOM_BERRY_COUNT
  } from '../../calc/islandMeta';
  import { useSettingsStore } from '../../stores/settings';
  import { useActivities } from '../../composables/useActivities';
  import { textHit } from '../../calc/text';
  import type { IslandId } from '../../types';
  import BerryIcon from '../shared/BerryIcon.vue';
  import DataRow from '../shared/DataRow.vue';
  import IslandDetails from './IslandDetails.vue';
  import { useDataPaneLayout } from '../../composables/useDataPaneLayout';
  const { containerId, wide, layoutStyle } = useDataPaneLayout();
  const components_data_IslandPane_config_clientDefaults =
    clientDefaults.modules.components_data_IslandPane;

  const store = useSettingsStore();
  const activity = useActivities(
    computed(() => store.settings),
    () => store.settings.island
  );
  const props = defineProps<{ q: string }>();
  const openId = shallowRef<IslandId | ''>(
    components_data_IslandPane_config_clientDefaults[
      'openIdInitial'
    ] as unknown as IslandId | ''
  );
  const view = shallowRef<'band' | 'spread'>(
    components_data_IslandPane_config_clientDefaults[
      'viewInitial'
    ] as unknown as 'band' | 'spread'
  );
  const folded = ref(new Set<string>());

  function toggleSleep(sleep: string) {
    if (folded.value.has(sleep)) folded.value.delete(sleep);
    else folded.value.add(sleep);
  }

  const SLEEP_ORDER = cloneData(
    components_data_IslandPane_config_clientDefaults['SLEEP_ORDER']
  );

  const islands = computed(() =>
    ISLANDS.filter(i =>
      textHit(
        `${i.name} ${gameText(i.name)} ${islandUnlock(i.id as IslandId)} ${translateUi(islandUnlock(i.id as IslandId))}`,
        props.q
      )
    )
  );
  const preview = computed(() =>
    islands.value.find(island => island.id === openId.value) ?? islands.value[0]
  );
  function chooseIsland(id: IslandId) {
    openId.value = !wide.value && openId.value === id ? '' : id;
  }
  const pokemonOf = computed(
    () =>
      new Map(
        ISLANDS.map(i => [
          i.id,
          islandPokemon(i.id as IslandId, activity.context.value)
        ])
      )
  );

  function groups(id: string) {
    const buckets = new Map<string, PokeRow[]>();
    for (const poke of pokemonOf.value.get(id) ?? []) {
      const list = buckets.get(poke.sleepType) ?? [];
      list.push(poke);
      buckets.set(poke.sleepType, list);
    }
    return [...buckets.entries()].sort((a, b) => {
      const ia = SLEEP_ORDER.indexOf(a[0]);
      const ib = SLEEP_ORDER.indexOf(b[0]);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });
  }
</script>

<template>
  <div :id="containerId" :style="layoutStyle" class="v6-responsive-split">
    <div class="v6-pane-main">
    <article v-for="i in islands" :key="i.id" class="acc">
      <DataRow
        :title="i.name"
        :subtitle="
          translateUi('{arg1} · {arg2} 种', {
            arg1: translateUi(islandUnlock(i.id as IslandId)),
            arg2: String(pokemonOf.get(i.id)?.length ?? 0)
          })
        "
        :aria-pressed="wide ? preview?.id === i.id : openId === i.id"
        :class="{ 'data-pane-selected': wide && preview?.id === i.id }"
        @click="chooseIsland(i.id as IslandId)"
      >
        <template #lead>
          <span class="row" style="gap: 2px">
            <BerryIcon v-for="b in i.berries" :key="b" :name="b" />
            <template v-if="!i.berries.length"
              ><BerryIcon
                v-for="n in RANDOM_BERRY_COUNT"
                :key="`random-${n}`"
                name="随机喜好树果"
                random
            /></template>
          </span>
        </template>
        <template #trail>
          <span class="data-row-chev">{{ !wide && openId === i.id ? '⌃' : '›' }}</span>
        </template>
      </DataRow>
      <IslandDetails
        v-if="!wide && openId === i.id"
        class="acc-body plain"
        :i="i"
        :view="view"
        :groups="groups(i.id)"
        :folded="folded"
        @update:view="view = $event"
        @toggle-sleep="toggleSleep"
      />
    </article>
    </div>
    <div v-if="wide && preview" class="v6-pane-detail card catalog-preview">
      <DialogScroll :key="preview.id">
        <IslandDetails :i="preview" show-title :view="view" :groups="groups(preview.id)" :folded="folded"
          @update:view="view = $event" @toggle-sleep="toggleSleep" />
      </DialogScroll>
    </div>
  </div>
</template>

<style scoped>
.data-pane-selected { color: var(--amber); background: rgba(var(--amber-rgb), .08); }
</style>
