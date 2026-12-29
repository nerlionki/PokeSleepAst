<script setup lang="ts">
  import { gameText } from '../../ui/i18n';
  import FallbackImage from '../shared/FallbackImage.vue';
  import { EVENT_PARAMETERS } from '../../calc/activities';
  import { localImage } from '#platform/images';
  import { useDataPaneLayout } from '../../composables/useDataPaneLayout';
  const { containerId, wide, layoutStyle } = useDataPaneLayout();
  const flower = EVENT_PARAMETERS.flower;
  const flowerIcon = localImage(flower.imageFile);
  const seeds = flower.seeds;
</script>

<template>
  <div :id="containerId" :style="layoutStyle" class="v6-section-stack">
    <article class="card stack">
      <div class="row">
        <FallbackImage
          loading="lazy"
          decoding="async"
          class="flower-icon"
          :src="flowerIcon"
          alt=""
          aria-hidden="true"
          ><template #fallback></template
        ></FallbackImage>
        <h3>{{ gameText(flower.name) }}</h3>
      </div>
      <p class="muted">{{ gameText(flower.scope) }}</p>
      <p>{{ gameText(flower.description) }}</p>
    </article>
    <div class="v6-responsive-split" :class="{ 'flower-wide': wide }">
      <article class="v6-pane-detail card stack flower-rules">
        <p>{{ gameText(flower.rules) }}</p>
        <p class="muted">{{ gameText(flower.tutorial) }}</p>
      </article>
      <div class="v6-pane-main stack flower-effects">
        <div v-for="seed in seeds" :key="seed.name" class="card flower-seed">
      <span
        class="seed-color"
        :style="{ backgroundColor: seed.color }"
        aria-hidden="true"
      />
      <div>
        <strong>{{ gameText(seed.name) }}</strong>
        <p>{{ gameText(seed.effect) }}</p>
      </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
  .flower-wide > .flower-effects { order: -1; }
  .flower-rules p { margin: 0; overflow-wrap: anywhere; }
  .flower-seed > div { min-width: 0; overflow-wrap: anywhere; }
  .flower-icon {
    width: 54px;
    height: 54px;
    object-fit: contain;
  }
  .flower-seed {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .seed-color {
    width: 30px;
    height: 30px;
    border: 1px solid var(--rarity-neutral);
    border-radius: 50%;
    flex: 0 0 auto;
  }
  .flower-seed p {
    margin: 4px 0 0;
  }
</style>
