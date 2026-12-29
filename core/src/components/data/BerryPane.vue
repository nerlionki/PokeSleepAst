<script setup lang="ts">
import DialogScroll from '#platform/DialogScroll.vue'
  import { gameText } from '../../ui/i18n';
  import clientDefaults from '../../data/client-defaults.resource';

  import { computed, shallowRef } from 'vue';
  import { BERRIES } from '../../calc/data';
  import { textHit } from '../../calc/text';
  import BerryIcon from '../shared/BerryIcon.vue';
  import DrawerSheet from '../shared/DrawerSheet.vue';
  import BerryDetails from './BerryDetails.vue';
  import { useDataPaneLayout } from '../../composables/useDataPaneLayout';
  const { containerId, wide, layoutStyle, iconColumns } = useDataPaneLayout();
  const components_data_BerryPane_config_clientDefaults =
    clientDefaults.modules.components_data_BerryPane;

  const props = defineProps<{ q: string }>();
  const open = shallowRef(
    components_data_BerryPane_config_clientDefaults['openInitial']
  );

  const list = computed(() =>
    BERRIES.filter(b =>
      textHit(
        `${b.name} ${gameText(b.name)} ${b.type} ${gameText(b.type)}`,
        props.q
      )
    )
  );
  const current = computed(() => BERRIES.find(b => b.name === open.value));
  const tab = shallowRef<'energy' | 'production'>('energy');
  const preview = computed(() => list.value.find(berry => berry.name === open.value) ?? list.value[0]);
  function showBerry(name: string) {
    tab.value = 'energy';
    open.value = name;
  }
</script>

<template>
  <div :id="containerId" :style="layoutStyle" class="v6-responsive-split">
    <div class="v6-pane-main">
      <div class="icon-grid" :style="{ gridTemplateColumns: 'repeat(' + Math.min(3, iconColumns) + ', minmax(0, 1fr))' }">
        <button
          v-for="b in list" :key="b.name" type="button" class="icon-cell"
          :class="{ on: (wide ? preview?.name : open) === b.name }"
          :aria-pressed="(wide ? preview?.name : open) === b.name"
          @click="showBerry(b.name)"
        >
          <BerryIcon :name="b.name" />
          <span>{{ gameText(b.name) }}</span>
          <small class="muted">{{ gameText(b.type) }}</small>
        </button>
      </div>
    </div>
    <div v-if="wide && preview" class="v6-pane-detail card catalog-preview">
      <DialogScroll :key="preview.name">
        <BerryDetails :current="preview" :tab="tab" show-title @update:tab="tab = $event" />
      </DialogScroll>
    </div>
    <DrawerSheet v-if="!wide && current" :title="gameText(current.name)" @close="open = ''">
      <BerryDetails :current="current" :tab="tab" @update:tab="tab = $event" />
    </DrawerSheet>
  </div>
</template>
