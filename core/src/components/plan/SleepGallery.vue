<script setup lang="ts">
  import { gameText, sleepStyleText, t as translateUi } from '../../ui/i18n';

  import clientDefaults from '../../data/client-defaults.resource';

  import { nextTick, computed, ref, shallowRef, watch } from 'vue';
  import {
    selectionList,
    toggleChoice,
    matchesChoice
  } from '../../calc/multiChoice';
  import { specialtyHit } from '../../calc/specialty';
  import { PokemonSpecialty, SPECIALTY_IDS, SPECIALTY_LABELS, SLEEP_TYPE_LABELS, specialtyId, sleepTypeId } from '../../calc/pokemonCategories';
  import { nationalDex } from '../../calc/pokedexOrder';
  import { pokeHit } from '../../calc/pokeSearch';
  import { storeToRefs } from 'pinia';
  import { BERRIES, ISLANDS, POKEDEX, SLEEP_STYLES, berryByType, type SleepStyleRow } from '../../calc/data';
  import { RANK_ORDER, resolvedSleepdex, raeSleepStyleId, styleUnlockRequirement } from '../../calc/sleep';
  import type { IslandId } from '../../types';
  import { sleepReward } from '../../calc/sleepRewards';
  import { SLEEPDEX_CATALOG } from '../../calc/sleepdexCatalog';
  import { usePlanStore } from '../../stores/plans';
  import { useSettingsStore } from '../../stores/settings';
  import { useActivities } from '../../composables/useActivities';
  import { activitySleepStyles } from '../../calc/activities';
  import { hasShiny, sleepStyleImageUrl } from '../../calc/raeImage';
  import { activeSnapshot } from '../../resources/runtime';
  import SleepStyleImage from './SleepStyleImage.vue';
  import BerryIcon from '../shared/BerryIcon.vue';
  import PokemonSpecialtyMark from '../shared/PokemonSpecialtyMark.vue';
  import { resetPageScroll, scrollToGallery } from '#platform/pageScroll';
  import { useDataPaneLayout } from '../../composables/useDataPaneLayout';
  import { useContainerWidth } from '#platform/containerWidth';
  import { v6CardColumns } from '../../ui/responsive';
  import { useAppearanceStore } from '../../stores/appearance';
  const { containerId, wide, layoutStyle } = useDataPaneLayout();
  const cards = useContainerWidth();
  const appearance = useAppearanceStore();
  const cardsColumns = computed(() => cards.width.value > 0 ? v6CardColumns(cards.width.value, Math.ceil(130 * Math.max(1, Number.parseFloat(appearance.variables['--font-16'] ?? '16') / 16)), 8) : 2);
  watch([wide, () => appearance.variables], () => { void cards.refresh(); }, { flush: 'post' });
  const components_plan_SleepGallery_config_clientDefaults =
    clientDefaults.modules.components_plan_SleepGallery;

  const planStore = usePlanStore();
  const { plan } = storeToRefs(planStore);
  const { settings } = storeToRefs(useSettingsStore());
  const activity = useActivities(settings, () => settings.value.island);

  const islandIds = new Set(ISLANDS.map(island => island.id));
  const pokeOf = new Map(POKEDEX.map(poke => [poke.id, poke]));
  const island = ref<string[]>([]);
  const shiny = shallowRef(false);
  // Limited legendary rewards can have artwork despite being unavailable as shiny.
  // Holiday variants without a permanent map placement remain eligible.
  const limitedStyles = new Set(SLEEP_STYLES.filter(row => row.limited).map(row => row.raeStyleId));
  const hasShinyCatalog = Object.keys(activeSnapshot()?.manifest.assets ?? {})
    .some(key => key.startsWith('images/pokemon/sleep/shiny/'));
  function toggleShiny() {
    shiny.value = !shiny.value;
    resetPage();
  }
  const showCollectionHelp = shallowRef(false);
  const rankLabels = { 普通: '普通{level}', 超级: '超级{level}', 高级: '高级{level}', 大师: '大师{level}' };
  function unlockRankLabel(style: SleepStyleRow) {
    const index = styleUnlockRequirement(style.island as IslandId, style);
    const rank = index == null ? undefined : RANK_ORDER[index];
    return rank?.replace(/^(普通|超级|高级|大师)(\d+)$/, (_, tier: keyof typeof rankLabels, level: string) =>
      translateUi(rankLabels[tier], { level })) ?? '？';
  }
  const nameQuery = shallowRef(
    components_plan_SleepGallery_config_clientDefaults['nameQueryInitial']
  );
  const stars = ref<number[]>([]);
  const starOptions = [...new Set([...SLEEP_STYLES, ...SLEEPDEX_CATALOG].map(style => style.stars))].sort((a, b) => a - b);
  const view = shallowRef<'all' | 'found' | 'missing'>(
    components_plan_SleepGallery_config_clientDefaults[
      'viewInitial'
    ] as unknown as 'all' | 'found' | 'missing'
  );
  const berryType = ref(
    selectionList(
      components_plan_SleepGallery_config_clientDefaults['berryTypeInitial']
    )
  );
  const specialty = ref(
    selectionList(
      components_plan_SleepGallery_config_clientDefaults['specialtyInitial']
    ).map(specialtyId).filter(id => id !== undefined)
  );
  const sleepType = ref(
    selectionList(
      components_plan_SleepGallery_config_clientDefaults['sleepTypeInitial']
    ).map(sleepTypeId).filter(id => id !== undefined)
  );
  const panel = shallowRef<'none' | 'map' | 'type' | 'spec' | 'sleep'>(
    components_plan_SleepGallery_config_clientDefaults[
      'panelInitial'
    ] as unknown as 'none' | 'map' | 'type' | 'spec' | 'sleep'
  );
  const page = shallowRef(
    components_plan_SleepGallery_config_clientDefaults['pageInitial']
  );
  const PAGE = components_plan_SleepGallery_config_clientDefaults['PAGE'] as 48;

  const types = computed(() => [...new Set(BERRIES.map(berry => berry.type))]);
  const specs = SPECIALTY_IDS;
  const sleeps = computed(() => [
    ...new Set(POKEDEX.map(poke => sleepTypeId(poke.sleepType)).filter(id => id !== undefined))
  ]);

  const foundKeys = computed(() => new Set(resolvedSleepdex(plan.value)));

  const filtered = computed(() => {
    const found = foundKeys.value;
    const mapRows = [
      ...activitySleepStyles(SLEEP_STYLES, activity.context.value),
      ...SLEEP_STYLES.filter(style => style.limited)
    ].filter(style => islandIds.has(style.island));
    const mappedIds = new Set(mapRows.map(raeSleepStyleId));
    const rows = [
      ...mapRows,
      ...(island.value.length ? [] : SLEEPDEX_CATALOG.filter(style => !mappedIds.has(style.id)))
    ].filter(style => {
      if ('island' in style && !matchesChoice(island.value, style.island)) return false;
      const poke = pokeOf.get(style.pokeId);
      if (
        nameQuery.value &&
        !(poke ? pokeHit(poke, nameQuery.value, style.name) : false)
      )
        return false;
      if (stars.value.length && !stars.value.includes(style.stars))
        return false;
      const id = raeSleepStyleId(style);
      if (id == null) return false;
      if (shiny.value && (
        specialtyId(poke?.specialty) === PokemonSpecialty.All ||
        limitedStyles.has(id) || ('limited' in style && style.limited) ||
        (hasShinyCatalog && !hasShiny(style.pokeId) && !sleepStyleImageUrl(style.pokeId, id, style.stars, true))
      )) return false;
      if (view.value === 'found' && !found.has(id)) return false;
      if (view.value === 'missing' && found.has(id)) return false;
      if (!matchesChoice(berryType.value, poke?.berryType)) return false;
      if (
        specialty.value.length &&
        !specialty.value.some(value =>
          specialtyHit(poke?.specialty ?? '', value)
        )
      )
        return false;
      if (!matchesChoice(sleepType.value, sleepTypeId(style.sleepType))) return false;
      return true;
    });
    const cards = new Map<string, { style: (typeof rows)[number]; mapStyle?: SleepStyleRow; id: number; islands: Set<string>; key: string }>();
    for (const style of rows) {
      const id = raeSleepStyleId(style);
      if (id == null) continue;
      const mapStyle = 'island' in style ? style : undefined;
      const key = island.value.length && mapStyle ? `${mapStyle.island}:${id}` : String(id);
      const card = cards.get(key);
      if (card) {
        if (mapStyle) {
          card.islands.add(mapStyle.island);
          if (card.mapStyle?.limited && !mapStyle.limited) {
            card.style = mapStyle;
            card.mapStyle = mapStyle;
          }
        }
      } else {
        cards.set(key, { style, mapStyle, id, islands: new Set(mapStyle ? [mapStyle.island] : []), key });
      }
    }
    return [...cards.values()].sort(({ style: a, id: aId }, { style: b, id: bId }) =>
      nationalDex(a.pokeId) - nationalDex(b.pokeId) || a.pokeId - b.pokeId
        || a.stars - b.stars || aId - bId
    );
  });

  const pages = computed(() =>
    Math.max(1, Math.ceil(filtered.value.length / PAGE))
  );
  const slice = computed(() => {
    const start = Math.min(page.value, pages.value - 1) * PAGE;
    return filtered.value.slice(start, start + PAGE);
  });

  function islandNames(ids: Set<string>) {
    return ISLANDS.filter(item => ids.has(item.id))
      .map(item => gameText(item.name)).join(' · ');
  }

  const facets = computed(() => [
    { key: 'map', label: '地图', count: island.value.length },
    { key: 'type', label: '属性', count: berryType.value.length },
    { key: 'spec', label: '专长', count: specialty.value.length },
    { key: 'sleep', label: '睡眠类型', count: sleepType.value.length },
  ] as const);

  function resetPage() {
    page.value = 0;
    resetPageScroll();
  }

  function changePage(delta: number) {
    page.value = Math.min(pages.value - 1, Math.max(0, Math.min(page.value, pages.value - 1) + delta));
    showCollectionHelp.value = false;
    void nextTick(() => scrollToGallery('gallery-results'));
  }

  function pickIsland(id: string) {
    if (id === 'all') island.value = [];
    else
      toggleChoice(
        island.value,
        id,
        ISLANDS.map(item => item.id)
      );
    resetPage();
  }

  function invert() {
    view.value = view.value === 'missing' ? 'all' : 'missing';
    resetPage();
  }

  function togglePanel(which: typeof panel.value) {
    panel.value = panel.value === which ? 'none' : which;
  }

  function resetFilters() {
    nameQuery.value = '';
    berryType.value = [];
    specialty.value = [];
    sleepType.value = [];
    island.value = [];
    stars.value = [];
    view.value = 'all';
    shiny.value = false;
    panel.value = 'none';
    resetPage();
  }
</script>

<template>
  <div :id="containerId" class="v6-responsive-split gallery-v6" :style="layoutStyle">
    <div class="v6-pane-main v6-section-stack gallery-controls">
    <div class="row gallery-search">
      <input class="picker-search" v-model="nameQuery" :aria-label="translateUi('宝可梦名称')" :placeholder="translateUi('宝可梦名称')" @input="resetPage" />
      <button type="button" class="art-mode" :class="{ on: shiny }" :aria-pressed="shiny"
        :aria-label="translateUi('闪光')" @click="toggleShiny">
        <span aria-hidden="true">✦</span>{{ translateUi(shiny ? '闪光' : '普通') }}
      </button>
      <button type="button" class="btn ghost" @click="resetFilters">{{ translateUi('重置') }}</button>
    </div>
    <div class="picker-filters gallery-facets">
      <button v-for="facet in facets" :key="facet.key" type="button"
        :class="{ on: panel === facet.key || facet.count }" :aria-expanded="panel === facet.key"
        @click="togglePanel(facet.key)">
        <span>{{ translateUi(facet.label) }}</span>
        <b v-if="facet.count" class="choice-count">{{ facet.count }}</b>
        <span v-else class="v6-filter-chevron" :class="{ expanded: panel === facet.key }" aria-hidden="true" />
      </button>
    </div>
    <div v-if="panel === 'map'" class="picker-opts">
      <button type="button" :class="{ on: !island.length }" @click="pickIsland('all')">{{ translateUi('全部地图') }}</button>
      <button v-for="item in ISLANDS" :key="item.id" type="button" :class="{ on: island.includes(item.id) }"
        :aria-pressed="island.includes(item.id)" @click="pickIsland(item.id)">{{ gameText(item.name) }}</button>
    </div>
    <div v-else-if="panel === 'type'" class="picker-opts">
      <button
        type="button"
        :class="{ on: !berryType.length }"
        @click="berryType = []; resetPage()"
      >
        {{ translateUi('全部') }}
      </button>
      <button
        v-for="item in types"
        :key="item"
        type="button"
        :class="{ on: berryType.includes(item) }"
        @click="toggleChoice(berryType, item, types); resetPage()"
      >
        <BerryIcon :name="berryByType(item)?.name ?? ''" small />{{ gameText(item) }}
      </button>
    </div>
    <div v-else-if="panel === 'spec'" class="picker-opts">
      <button
        type="button"
        :class="{ on: !specialty.length }"
        @click="specialty = []; resetPage()"
      >
        {{ translateUi('全部') }}
      </button>
      <button
        v-for="item in specs"
        :key="item"
        type="button"
        :class="{ on: specialty.includes(item) }"
        @click="toggleChoice(specialty, item, specs); resetPage()"
      >
        <PokemonSpecialtyMark :specialty="item" :selected="specialty.includes(item)" />{{ gameText(SPECIALTY_LABELS[item]) }}
      </button>
    </div>
    <div v-else-if="panel === 'sleep'" class="picker-opts">
      <button
        type="button"
        :class="{ on: !sleepType.length }"
        @click="sleepType = []; resetPage()"
      >
        {{ translateUi('全部') }}
      </button>
      <button
        v-for="item in sleeps"
        :key="item"
        type="button"
        :class="{ on: sleepType.includes(item) }"
        @click="toggleChoice(sleepType, item, sleeps); resetPage()"
      >
        {{ gameText(SLEEP_TYPE_LABELS[item]) }}
      </button>
    </div>
    <div class="picker-filters gallery-stars">
      <button
        type="button"
        :class="{ on: !stars.length }" :aria-pressed="!stars.length"
        @click="
          stars = [];
          resetPage();
        "
      >
        {{ translateUi('全部星') }}
      </button>
      <button
        v-for="n in starOptions"
        :key="n"
        type="button"
        :class="{ on: stars.includes(n) }" :aria-pressed="stars.includes(n)"
        @click="
          toggleChoice(stars, n, starOptions);
          resetPage();
        "
      >
        ★{{ n }}
      </button>
    </div>
    <div class="seg seg-3 gallery-mode">
      <button
        type="button"
        :class="{ on: view === 'all' }" :aria-pressed="view === 'all'"
        @click="
          view = 'all';
          resetPage();
        "
      >
        {{ translateUi('全部') }}
      </button>
      <button
        type="button"
        :class="{ on: view === 'found' }" :aria-pressed="view === 'found'"
        @click="
          view = 'found';
          resetPage();
        "
      >
        {{ translateUi('已发现') }}
      </button>
      <button type="button" :class="{ on: view === 'missing' }" :aria-pressed="view === 'missing'" @click="invert">
        {{ translateUi('反选') }}
      </button>
    </div>
    <p v-if="view === 'missing'" class="muted">
      {{ translateUi('当前选中的是还没有收集到的睡姿。') }}
    </p>
    </div>
    <div id="gallery-results" class="v6-pane-detail v6-section-stack gallery-results">
    <div class="gallery-summary">
      <button type="button" class="btn ghost" :aria-label="translateUi('上一页')" :disabled="page <= 0" @click="changePage(-1)">‹</button>
      <button type="button" class="gallery-count" :aria-expanded="showCollectionHelp" @click="showCollectionHelp = !showCollectionHelp">
        {{ filtered.length }} {{ translateUi('个睡姿 · 第') }} {{ Math.min(page + 1, pages) }}/{{ pages }} {{ translateUi('页') }} ⓘ
      </button>
      <button type="button" class="btn ghost" :aria-label="translateUi('下一页')" :disabled="page >= pages - 1" @click="changePage(1)">›</button>
    </div>
    <article v-if="showCollectionHelp" class="card stack">
      <h3>{{ translateUi('收集记录') }}</h3>
      <p class="muted">
        {{
          translateUi(
            '点卡片可标记或取消收集。反选只显示未收集的睡姿。切换普通和闪光不会改变收集记录，缺图时显示图鉴头像。'
          )
        }}
      </p>
    </article>
    <p v-if="!filtered.length" class="muted">{{ translateUi('没有符合条件的睡姿') }}</p>
    <div :id="cards.containerId" class="style-wall gallery-card-grid" :style="{ gridTemplateColumns: 'repeat(' + cardsColumns + ', minmax(0, 1fr))' }">
      <button
        v-for="{ style, mapStyle, id, islands, key } in slice"
        :key="key"
        type="button"
        class="style-card"
        :class="{ on: view === 'missing' ? !foundKeys.has(id) : foundKeys.has(id) }"
        :aria-pressed="foundKeys.has(id)" @click="planStore.toggleStyle(id)"
      >
        <div class="gallery-card-top"><b>★{{ style.stars }}</b><span class="gallery-found-mark" :class="{ found: foundKeys.has(id) }">{{ foundKeys.has(id) ? '✓' : '○' }}</span></div>
        <SleepStyleImage :key="key + (shiny ? '-shine' : '-normal')" :poke-id="style.pokeId"
          :rae-style-id="id" :stars="style.stars" :shiny="shiny" :name="gameText(style.name)" />
        <strong>{{ gameText(style.name) }}</strong>
        <span>{{ style.styleName ? sleepStyleText(style) : '？' }}</span>
        <div v-if="sleepReward(style)" class="gallery-rewards"><span>EXP {{ sleepReward(style)?.researchExp }} {{ translateUi('· 梦碎') }} {{ sleepReward(style)?.shards }}</span><span>{{ translateUi('· 糖果').replace(/^·\s*/, '') }} {{ sleepReward(style)?.candy }}</span></div>
        <em v-if="!mapStyle || mapStyle.limited" class="amber">{{
          translateUi('活动限定睡姿')
        }}</em>
        <em v-if="islands.size">{{ islandNames(islands) }}</em>
        <em v-if="island.length && mapStyle">{{ translateUi('解锁等级 · {rank}', { rank: unlockRankLabel(mapStyle) }) }}</em>
      </button>
    </div>
    <div v-if="pages > 1" class="row gallery-pager">
      <button
        class="btn ghost"
        type="button"
        :disabled="page <= 0"
        @click="changePage(-1)"
      >
        {{ translateUi('上一页') }}
      </button>
      <button
        class="btn ghost"
        type="button"
        :disabled="Math.min(page, pages - 1) >= pages - 1"
        @click="changePage(1)"
      >
        {{ translateUi('下一页') }}
      </button>
    </div>
    </div>
  </div>
</template>
<style scoped>
.gallery-v6 { align-items: flex-start; gap: 8px; }
.gallery-v6 .gallery-controls, .gallery-v6 .gallery-results { gap: 8px; }
.gallery-controls .gallery-facets { grid-template-columns: repeat(3,minmax(0,1fr)) minmax(0,1.42fr); gap:4px; }
.gallery-controls .gallery-stars { display:flex; flex-wrap:wrap; gap:4px; }
.gallery-controls .gallery-stars button { flex:1 1 34px; }
.gallery-controls .gallery-stars button:first-child { flex-basis:56px; }
.gallery-controls .picker-filters button { padding:4px 2px; font-size:var(--font-13); }
.gallery-summary { display:grid; grid-template-columns:44px minmax(0,1fr) 44px; align-items:center; gap:6px; }
.gallery-summary .btn { padding:0; min-height:44px; font-size:22px; }
.gallery-count { background:transparent; border:0; min-height:44px; color:var(--muted); font-size:var(--font-13); font-variant-numeric:tabular-nums; }
.gallery-card-grid .style-card { position:relative; text-align:center; gap:4px; }
.gallery-card-grid .style-card strong { font-size:var(--font-15); }
.gallery-card-grid .style-card .gallery-rewards { width:100%; border-top:1px solid var(--line); padding-top:6px; margin-top:3px; }
.gallery-card-top b { background:var(--ink-2); border-radius:10px; padding:2px 7px; font-size:var(--font-12); }
.gallery-controls, .gallery-results { min-width: 0; }
.gallery-search { flex-wrap: nowrap; gap:6px; }
.art-mode { display:flex; align-items:center; justify-content:center; gap:4px; min-height:44px; padding:0 10px; border-radius:var(--radius-control); border:1px solid var(--line); background:var(--ink); color:var(--muted); font-size:var(--font-13); }
.art-mode.on { color:var(--amber); border-color:var(--amber); background:var(--card); }
.gallery-search > input { flex: 1; min-width: 0; width: 0; }
.gallery-controls .picker-filters button,
.gallery-controls .picker-opts button,
.gallery-mode button,
.gallery-pager button { min-height: 44px; }
.gallery-pager { display: flex; flex-wrap: wrap; gap: 8px; }
.gallery-pager button { flex: 1 1 100px; }
.gallery-card-grid { width: 100%; min-width: 0; gap: 8px; }
.gallery-card-grid .style-card { min-width: 0; width: 100%; border: 1px solid var(--line); border-radius: var(--radius-control); }
.gallery-card-grid .style-card.on { outline: none; border-color: var(--sage); }
.gallery-card-top { width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 4px; }
.gallery-card-top b { color: var(--amber); }
.gallery-found-mark { width: 22px; height: 22px; border-radius: 50%; border: 1px solid var(--line); display: inline-flex; align-items: center; justify-content: center; font-size: 14px; }
.gallery-found-mark.found { background: var(--sage); color: var(--on-sage); border-color: var(--sage); }
.gallery-rewards { min-width: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 2px; }
.v6-filter-chevron { display: block; box-sizing: border-box; flex: none; width: 7px; height: 7px; border-right: 1.5px solid currentColor; border-bottom: 1.5px solid currentColor; transform: translateY(-2px) rotate(45deg); }
.v6-filter-chevron.expanded { transform: translateY(2px) rotate(225deg); }
</style>
