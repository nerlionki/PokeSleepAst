<script setup lang="ts">
  import { catalogText, gameText, t as translateUi } from '../../ui/i18n';
  import { bundleRetryMessage } from '#platform/dataSource';
  import { localImage, publicImage } from '#platform/images';
  import { itemImage } from '../../calc/items';
  import { pokemonInitial } from '../../ui/pokemonInitial';
  import { pokemonIconUrl } from '../../calc/raeImage';
  import { pokeById } from '../../calc/data';
  import FallbackImage from '../shared/FallbackImage.vue';
  import { useContainerWidth } from '#platform/containerWidth';
  import { V6_LAYOUT, v6CardGridVariables } from '../../ui/responsive';
  import { fontSizes } from '../../ui/appearance';
  import { useAppearanceStore } from '../../stores/appearance';

  import {
    computed,
    onMounted,
    onActivated,
    onDeactivated,
    onUnmounted,
    shallowRef,
    watch
  } from 'vue';
  import type { Activity } from '../../calc/activities';
  import {
    bundleItem,
    bundlesForActivity,
    eventBundleCatalog,
    visibleEventBundles
  } from '../../calc/eventBundles';
  import {
    activityNow,
    retainActivityClock
  } from '../../composables/activityClock';
  const props = defineProps<{ q?: string; event?: Activity }>();
  const appearance = useAppearanceStore();
  const { containerId, width, refresh: refreshGrid } = useContainerWidth();
  const minCardWidth = computed(() => Math.ceil(V6_LAYOUT.cardMinWidth * Math.max(1,
    fontSizes.find(size => size.id === appearance.settings.fontSize)?.scale ?? 1)));
  const gridStyle = computed(() => ({
    '--v6-card-min-width': `${minCardWidth.value}px`,
    ...(width.value > 0 ? v6CardGridVariables(width.value, minCardWidth.value) : {})
  }));
  const now = shallowRef(new Date());
  let timer: ReturnType<typeof setTimeout> | undefined;
  let release: (() => void) | undefined;
  function stop() {
    clearTimeout(timer);
    timer = undefined;
    release?.();
    release = undefined;
  }
  function refresh() {
    clearTimeout(timer);
    now.value = new Date();
    const midnight = new Date(now.value);
    midnight.setHours(24, 0, 0, 0);
    timer = setTimeout(
      refresh,
      Math.max(1, midnight.getTime() - now.value.getTime())
    );
  }
  function start() {
    if (props.event) return;
    if (!release) release = retainActivityClock();
    refresh();
  }
  onMounted(start);
  onActivated(start);
  onDeactivated(stop);
  onUnmounted(stop);
  watch(activityNow, () => {
    if (release) refresh();
  });
  const catalog = computed(() => {
    try {
      return { data: eventBundleCatalog(!!props.event), error: '' };
    } catch (error) {
      return {
        data: null,
        error: error instanceof Error ? error.message : '礼包资料无法读取'
      };
    }
  });
  const rows = computed(() => {
    const data = catalog.value.data;
    if (!data) return [];
    return props.event
      ? bundlesForActivity(data, props.event)
      : visibleEventBundles(data, now.value, props.q);
  });
  const displayRows = computed(() =>
    rows.value.map(bundle => ({
      ...bundle,
      contents: bundle.items.map(entry => {
        const item = bundleItem(entry);
        const incense =
          item?.pokemonItem?.kind === 'incense'
            ? item.pokemonItem
            : entry.pokemonIncense;
        const seedPokemon =
          entry.pokemonSeedId === undefined
            ? undefined
            : pokeById(entry.pokemonSeedId);
        const pokemonId = incense?.pokemonId ?? seedPokemon?.id;
        const icon =
          (seedPokemon
            ? publicImage('items/32.webp')
            : item
              ? itemImage(item)
              : '') ||
          (incense ? localImage(`incense/pokemon/${incense.typeId}.webp`) : '');
        return {
          entry,
          item,
          pokemonId,
          avatar: pokemonId ? pokemonIconUrl(pokemonId) : '',
          icon,
          seedPokemon
        };
      })
    }))
  );
  // The grid can be mounted or resized after a search, data arrival or font change.
  watch([() => displayRows.value.length, minCardWidth, () => appearance.settings.fontFamily],
    () => { void refreshGrid(); }, { flush: 'post' });
  onActivated(() => { void refreshGrid(); });
  const time = (value: string) => value.replace('T', ' ').slice(0, 16);
</script>
<template>
  <div class="v6-section-stack bundle-pane">
    <h3 v-if="!event">{{ translateUi('活动礼包') }}</h3>
    <p v-if="!event || rows.length" class="muted bundle-formula">
      {{
        translateUi(
          '性价比 = 单买钻石总价 ÷ 礼包钻石价；无单买价的道具不计入。'
        )
      }}
    </p>
    <p v-if="catalog.error" class="amber" role="alert">
      {{ translateUi(catalog.error) }}
    </p>
    <p v-else-if="!catalog.data" class="muted">
      {{ translateUi(bundleRetryMessage) }}
    </p>
    <p v-else-if="!rows.length" class="muted">
      {{
        event
          ? translateUi('该活动暂无已收录礼包。')
          : q
            ? translateUi('没有匹配的活动礼包。')
            : translateUi('当前没有已公布且在展示期内的活动礼包。')
      }}
    </p>
    <div v-if="displayRows.length" :id="containerId" class="v6-card-grid bundle-grid" :style="gridStyle">
      <article v-for="bundle in displayRows" :key="bundle.id" class="card stack bundle-card">
        <div class="bundle-summary stack">
          <div class="bundle-heading">
            <div class="bundle-copy stack">
              <h3>{{ catalogText('活动礼包', bundle.id, bundle.name) }}</h3>
              <p>
                {{ bundle.price.amount.toLocaleString('zh-CN') }}
                {{ translateUi(bundle.price.unit) }} {{ translateUi('· 限购') }}
                {{ bundle.purchaseLimit }} {{ translateUi('次') }}
              </p>
              <p class="muted">
                {{
                  catalogText('活动标题', event?.id ?? bundle.eventId, bundle.eventName)
                }}
              </p>
            </div>
            <div class="bundle-value" :aria-label="translateUi('礼包性价比')">
              <p>
                <span class="muted">{{ translateUi('纯球') }} </span
                ><strong>{{
                  bundle.valuation?.biscuits == null
                    ? '—'
                    : `${bundle.valuation.biscuits}×`
                }}</strong>
              </p>
              <p>
                <span class="muted">{{ translateUi('含道具') }} </span
                ><strong>{{
                  bundle.valuation?.total == null
                    ? '—'
                    : `${bundle.valuation.total}×`
                }}</strong>
              </p>
            </div>
          </div>
          <p v-if="bundle.saleStartsAt && bundle.saleEndsAt" class="muted">
            {{
              translateUi(
                bundle.saleStartsAt.length > 10 ? '销售：' : '销售日期：'
              )
            }}{{ time(bundle.saleStartsAt) }} ～ {{ time(bundle.saleEndsAt).slice(0, 10) }} <span v-if="bundle.saleStartsAt.length > 10" class="sale-clock">{{ time(bundle.saleEndsAt).slice(11) }}{{ translateUi('（当地时间）') }}</span>
          </p>
          <p v-else class="muted">{{ translateUi('销售时间未确认') }}</p>
        </div>
        <p v-if="!bundle.valuation" class="muted">
          {{ translateUi('当前资料包未提供性价比，请更新网络资料后查看。') }}
        </p>
        <div class="bundle-items">
          <div
            v-for="(
              { entry, item, pokemonId, avatar, icon, seedPokemon }, index
            ) in bundle.contents"
            :key="index"
            class="bundle-item"
          >
            <div class="bundle-item-main">
              <FallbackImage
                v-if="pokemonId"
                class="bundle-avatar"
                :src="avatar"
                alt=""
                ><template #fallback><span class="bundle-avatar image-fallback">{{ pokemonInitial(pokemonId ?? 0) }}</span></template
              ></FallbackImage>
              <FallbackImage v-if="icon" class="bundle-item-icon" :src="icon" alt=""
                ><template #fallback><span /></template
              ></FallbackImage>
              <p class="bundle-item-name">
                {{
                  seedPokemon
                    ? translateUi('主技能种子（{pokemon}）', {
                        pokemon: gameText(seedPokemon.name)
                      })
                    : gameText(item?.name ?? entry.name)
                }}
                ×{{ entry.quantity }}
              </p>
            </div>
            <span
              v-if="!item && !entry.pokemonIncense && !seedPokemon"
              class="muted bundle-excluded"
            >{{ translateUi('（道具目录未匹配）') }}</span>
            <span
              v-else-if="bundle.valuation?.excluded.includes(entry.name)"
              class="muted bundle-excluded"
            >{{ translateUi('（无单买价，未计入）') }}</span>
          </div>
        </div>
      </article>
    </div>
  </div>
</template>

<style scoped>
  .bundle-pane, .bundle-grid, .bundle-card, .bundle-summary, .bundle-items { min-width: 0; max-width: 100%; }
  .bundle-card { align-content: start; overflow-wrap: anywhere; }
  .bundle-summary,
  .bundle-copy {
    gap: 4px;
  }
  .bundle-summary .sale-clock { display: inline; white-space: nowrap; }
  .bundle-summary p {
    margin: 0;
  }
  .bundle-heading {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 12px;
  }
  .bundle-copy {
    flex: 1 1 140px;
    min-width: 0;
  }
  .bundle-copy h3 {
    overflow-wrap: anywhere;
  }
  .bundle-value {
    flex: 0 1 auto;
    max-width: 100%;
    min-width: 0;
    text-align: right;
    overflow-wrap: anywhere;
    font-size: var(--font-12);
    line-height: 1.6;
  }
  .bundle-value strong {
    font-size: var(--font-14);
    font-variant-numeric: tabular-nums;
  }
  .bundle-formula,
  .bundle-excluded {
    font-size: var(--font-12);
    overflow-wrap: anywhere;
  }
  .bundle-items {
    margin-top: 4px;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .bundle-item {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 4px 6px;
    min-height: 24px;
    min-width: 0;
  }
  .bundle-item-main {
    display: flex;
    flex: 1 1 140px;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }
  .bundle-item-name {
    flex: 1;
    min-width: 0;
    margin: 0;
    overflow-wrap: anywhere;
  }
  .bundle-excluded {
    flex: 0 1 auto;
    min-width: 0;
    max-width: 100%;
    text-align: right;
    overflow-wrap: anywhere;
  }
  .bundle-avatar,
  .bundle-item-icon {
    flex: none;
    width: 24px;
    height: 24px;
    object-fit: contain;
  }
  .bundle-avatar + .bundle-item-icon {
    width: 19px;
    height: 19px;
  }
</style>
