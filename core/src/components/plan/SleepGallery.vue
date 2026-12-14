<script setup lang="ts">
  import { gameText, sleepStyleText, t as translateUi } from '../../ui/i18n';

  import clientDefaults from '../../data/client-defaults.resource';

  import { computed, ref, shallowRef } from 'vue';
  import {
    selectionList,
    toggleChoice,
    matchesChoice
  } from '../../calc/multiChoice';
  import { specialtyHit } from '../../calc/specialty';
  import { SPECIALTY_IDS, SPECIALTY_LABELS, SLEEP_TYPE_LABELS, specialtyId, sleepTypeId } from '../../calc/pokemonCategories';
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
  import PokeSprite from '../shared/PokeSprite.vue';
  import BerryIcon from '../shared/BerryIcon.vue';
  import { resetPageScroll } from '#platform/pageScroll';
  const components_plan_SleepGallery_config_clientDefaults =
    clientDefaults.modules.components_plan_SleepGallery;

  const planStore = usePlanStore();
  const { plan } = storeToRefs(planStore);
  const { settings } = storeToRefs(useSettingsStore());
  const activity = useActivities(settings, () => settings.value.island);

  const islandIds = new Set(ISLANDS.map(island => island.id));
  const pokeOf = new Map(POKEDEX.map(poke => [poke.id, poke]));
  const island = ref<string[]>([]);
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
  const panel = shallowRef<'none' | 'type' | 'spec' | 'sleep'>(
    components_plan_SleepGallery_config_clientDefaults[
      'panelInitial'
    ] as unknown as 'none' | 'type' | 'spec' | 'sleep'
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

  function setName(value: string) {
    nameQuery.value = value;
    resetPage();
  }

  function resetPage() {
    page.value = 0;
    resetPageScroll();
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
    panel.value = 'none';
    resetPage();
  }
</script>

<template>
  <div class="stack">
    <article class="card stack">
      <h3>{{ translateUi('睡姿图鉴墙') }}</h3>
      <p class="muted">
        {{
          translateUi(
            '用图鉴立绘铺成照片墙，不抓取游戏内睡姿照片。默认每一张都已选中，表示这些睡姿都收集过。点卡片可以取消或重新选中。反选后，亮着的都是还没收集到的睡姿。'
          )
        }}
      </p>
    </article>
    <div class="field">
      <label>{{ translateUi('地图') }}</label>
      <div class="picker-opts">
        <button
          type="button"
          :class="{ on: !island.length }"
          @click="pickIsland('all')"
        >
          {{ translateUi('全部地图') }}</button
        ><button
          v-for="item in ISLANDS"
          :key="item.id"
          type="button"
          :class="{ on: island.includes(item.id) }"
          @click="pickIsland(item.id)"
        >
          {{ gameText(item.name) }}
        </button>
      </div>
    </div>
    <div class="field">
      <label>{{ translateUi('宝可梦') }}</label>
      <div class="row gallery-search">
        <input
          :value="nameQuery"
          :placeholder="translateUi('宝可梦名称')"
          @input="setName(($event.target as HTMLInputElement).value)"
        /><button class="btn ghost" type="button" @click="resetFilters">
          {{ translateUi('重置') }}
        </button>
      </div>
    </div>
    <div class="seg seg-4">
      <button
        type="button"
        :class="{ on: !stars.length }"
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
        :class="{ on: stars.includes(n) }"
        @click="
          toggleChoice(stars, n, starOptions);
          resetPage();
        "
      >
        ★{{ n }}
      </button>
    </div>
    <div class="seg seg-3">
      <button
        type="button"
        :class="{ on: view === 'all' }"
        @click="
          view = 'all';
          resetPage();
        "
      >
        {{ translateUi('全部') }}
      </button>
      <button
        type="button"
        :class="{ on: view === 'found' }"
        @click="
          view = 'found';
          resetPage();
        "
      >
        {{ translateUi('已发现') }}
      </button>
      <button type="button" :class="{ on: view === 'missing' }" @click="invert">
        {{ translateUi('反选') }}
      </button>
    </div>
    <div class="picker-filters">
      <button
        type="button"
        :class="{ on: panel === 'type' || berryType.length > 0 }"
        @click="togglePanel('type')"
      >
        {{ translateUi('属性') }}
      </button>
      <button
        type="button"
        :class="{ on: panel === 'spec' || specialty.length > 0 }"
        @click="togglePanel('spec')"
      >
        {{ translateUi('类型') }}
      </button>
      <button
        type="button"
        :class="{ on: panel === 'sleep' || sleepType.length > 0 }"
        @click="togglePanel('sleep')"
      >
        {{ translateUi('睡眠类型') }}
      </button>
    </div>
    <div v-if="panel === 'type'" class="picker-opts">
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
        {{ gameText(SPECIALTY_LABELS[item]) }}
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
    <p v-if="view === 'missing'" class="muted">
      {{ translateUi('当前选中的是还没有收集到的睡姿。') }}
    </p>
    <p class="muted">
      {{ filtered.length }} {{ translateUi('个睡姿 · 第') }}
      {{ Math.min(page + 1, pages) }}/{{ pages }} {{ translateUi('页') }}
    </p>
    <div class="style-wall">
      <button
        v-for="{ style, mapStyle, id, islands, key } in slice"
        :key="key"
        type="button"
        class="style-card"
        :class="{ on: view === 'missing' ? !foundKeys.has(id) : foundKeys.has(id) }"
        @click="planStore.toggleStyle(id)"
      >
        <PokeSprite :id="style.pokeId" :name="style.name" />
        <strong>{{ gameText(style.name) }}</strong>
        <span
          >★{{ style.stars
          }}{{ style.styleName ? ` · ${sleepStyleText(style)}` : '' }}</span
        >
        <span v-if="sleepReward(style)" class="style-rewards"
          >EXP {{ sleepReward(style)?.researchExp }} {{ translateUi('· 梦碎') }}
          {{ sleepReward(style)?.shards }} {{ translateUi('· 糖果') }}
          {{ sleepReward(style)?.candy }}</span
        >
        <em v-if="!mapStyle || mapStyle.limited" class="amber">{{
          translateUi('活动限定睡姿')
        }}</em>
        <em v-if="islands.size">{{ islandNames(islands) }}</em>
        <em v-if="island.length && mapStyle">{{ translateUi('解锁等级 · {rank}', { rank: unlockRankLabel(mapStyle) }) }}</em>
      </button>
    </div>
    <div class="row">
      <button
        class="btn ghost"
        type="button"
        :disabled="page <= 0"
        @click="page -= 1"
      >
        {{ translateUi('上一页') }}
      </button>
      <button
        class="btn ghost"
        type="button"
        :disabled="page >= pages - 1"
        @click="page += 1"
      >
        {{ translateUi('下一页') }}
      </button>
    </div>
  </div>
</template>

<style scoped>
  .gallery-search {
    flex-wrap: nowrap;
  }
  .gallery-search > input {
    flex: 1;
    min-width: 0;
    width: 0;
  }
  .gallery-search > button {
    flex-shrink: 0;
  }
</style>
