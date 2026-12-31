<script setup lang="ts">
  import { computed, shallowRef, watch } from 'vue';
  // DataView also loads bundles before the calendar. Keep the shared WXSS order identical.
  import EventBundlesPane from './EventBundlesPane.vue';
  import EventCandySchedule from './EventCandySchedule.vue';
  import EventMissions from './EventMissions.vue';
  import { activityWeeks, archivedWeekSections, weeklyAreas, weeklyUps, type ActivityWeek } from '../../ui/activityWeeks';
  import { localActivityDate, offsetActivityDate, type Activity } from '../../calc/activities';
  import { BERRIES, ISLANDS, pokeById } from '../../calc/data';
  import { ingredientKey } from '../../calc/catalogIds';
  import { INGREDIENT_CATALOG } from '../../calc/ingredientCatalog';
  import { MAIN_SKILLS } from '../../calc/mainSkills';
  import { gameText, t } from '../../ui/i18n';
  import SegmentedControl from '../shared/SegmentedControl.vue';
  import BerryIcon from '../shared/BerryIcon.vue';
  import IngredientIcon from '../shared/IngredientIcon.vue';
  import { useRouter } from 'vue-router';
  import { showPreviewFeatures } from '#platform/dataSource';
  import { shopsForEvent } from '../../calc/eventExchange';
  import { useEventExchanges } from '../../composables/useEventExchanges';
  import { useFeaturesStore } from '../../stores/features';
  import EventExchangeOffers from './EventExchangeOffers.vue';
  import ActivityPokemonIcons from './ActivityPokemonIcons.vue';
  import resourceMeta from '../../data/meta.resource';
  import type {
    ActivityArchive,
    ActivityBonusGroup,
    ActivityBonusItem,
    ActivityBonusPart,
    ActivityBonusRef
  } from '../../resources/activityArchive';

  const props = defineProps<{ event: Activity; announcedOn?: string | null; selectedDate?: string; bonusesOnly?: boolean }>();
  const meta: { activityArchive?: ActivityArchive } = resourceMeta as { activityArchive?: ActivityArchive };
  const record = computed(() => {
    const events = meta?.activityArchive?.events;
    return events?.find(event => event.id === props.event.id)
      ?? events?.find(event => props.event.source && event.source === props.event.source);
  });
  const weeks = computed(() => props.bonusesOnly ? [] : activityWeeks(props.event));
  const initialDate = props.selectedDate ?? localActivityDate();
  const weekId = shallowRef<ActivityWeek['id']>(weeks.value.find(w => w.startsOn <= initialDate && initialDate < w.endsOn)?.id ?? 'first');
  const week = computed(() => weeks.value.find(w => w.id === weekId.value));
  const sections = computed(() => archivedWeekSections(record.value, week.value));
  const areas = computed(() => weeklyAreas(record.value?.bonusGroups ?? [], week.value));
  const berries = computed(() => record.value?.berryGroup?.items ?? []);
  const notes = computed(() => record.value?.notes ?? []);
  const router = useRouter();
  const features = useFeaturesStore();
  const { plannerShops } = useEventExchanges(showPreviewFeatures);
  const shops = computed(() => shopsForEvent(record.value));
  const canPlanExchange = computed(() => features.enabled('plan', 'exchange')
    && plannerShops.value.some(shop => shop.event.id === record.value?.id));
  function openExchangePlan() {
    if (!canPlanExchange.value || !record.value) return;
    void router.push({ path: '/plan', query: { tab: 'exchange', ...(showPreviewFeatures ? { exchangeEvent: record.value.id } : {}) } });
  }
  const encounterUps = computed(() => {
    const ups = meta?.activityArchive?.encounterUps;
    if (!ups) return [];
    return (ups[props.event.id] ?? ups[record.value?.id ?? ''] ?? [])
      .filter(group => group.pokemonIds.length > 0);
  });
  const upsForWeek = computed(() => weeklyUps(encounterUps.value, week.value));
  const tierNames = {
    large: '大 UP',
    medium: '中 UP',
    small: '小 UP',
    special: '特别 UP'
  };
  const tabs = computed(() => [
    { id: 'bonuses', label: '活动加成' },
    ...(upsForWeek.value.length ? [{ id: 'ups', label: '出没提升' } as const] : []),
    { id: 'bundles', label: '活动礼包' },
    ...(shops.value.length ? [{ id: 'exchange', label: '兑换道具' } as const] : [])
  ] as const);
  const tab = shallowRef<'bonuses' | 'ups' | 'bundles' | 'exchange'>('bonuses');
  watch(tabs, options => {
    if (!options.some(option => option.id === tab.value)) tab.value = 'bonuses';
  });
  const groupOrder = [
    'energy',
    'candy',
    'research',
    'sleep',
    'ingredient',
    'helper'
  ];
  const groupTitles: Record<ActivityBonusGroup['id'], string> = {
    energy: '能量倍率',
    candy: '糖果增强',
    research: '睡眠研究奖励',
    sleep: '睡眠类型与异色',
    ingredient: '食材额外掉落',
    helper: '帮手加成'
  };
  const fieldLabels: Record<string, string> = {
    drowsyPowerMultiplier: '睡意之力',
    cookingEnergyMultiplier: '料理',
    berryEnergyMultiplier: '树果能量',
    potSizeMultiplier: '锅容量',
    potCapacityBonus: '锅容量',
    researchExpMultiplier: '研究EXP',
    dreamShardsMultiplier: '梦之碎片',
    skillDreamShardsMultiplier: '梦之碎片',
    researchCandyMultiplier: '糖果',
    sleepExpMultiplier: '睡眠EXP',
    ingredientCountBonus: '食材',
    skillIngredientMultiplier: '食材',
    berryCountBonus: '树果',
    skillBerryMultiplier: '树果',
    skillRateMultiplier: '主技能发动率',
    skillLevelBonus: '主技能等级',
    carryCapacityBonus: '持有上限',
    carryCapacityMultiplier: '持有上限',
    mealRecoveryBonus: '活力',
    mealRecoveryMultiplier: '活力',
    skillHealingMultiplier: '活力',
    helpIntervalMultiplier: '帮忙间隔',
    skillStrengthMultiplier: '主技能',
    eventMix: '睡眠类型'
  };
  const categoryNames: Record<string, string> = {
    curry: '咖喱／浓汤',
    salad: '沙拉',
    dessert: '点心／饮料'
  };
  const list = (names: string[]) => names.map(gameText).join('、');
  const island = (id: string) => ISLANDS.find(row => row.id === id)?.name ?? id;
  const dateRange = (phase: Pick<Activity, 'startsOn' | 'endsOn'>) =>
    `${phase.startsOn} – ${offsetActivityDate(phase.endsOn, -1)}`;
  const orderedAreas = computed(() =>
    [...areas.value].sort(
      (a, b) => Number(!a.area.length) - Number(!b.area.length)
    )
  );

  // Keep the resource's distinct bonus-area scopes visible before any tab.
  // Individual bonus groups remain in their original area cards below.
  const activityScopeLabels = computed(() => [...new Set(orderedAreas.value.map(area =>
    area.area.length ? list(area.area.map(island)) : t('全部营地')
  ))]);

  function orderedGroups(groups: ActivityBonusGroup[]) {
    return [...groups].sort(
      (a, b) => groupOrder.indexOf(a.id) - groupOrder.indexOf(b.id)
    );
  }

  function berryName(id: number) {
    return BERRIES.find(row => row.id === id)?.name ?? '';
  }

  function ingredientVisual(ref: ActivityBonusRef) {
    if (ref.kind !== 'ingredient') return null;
    const key = ingredientKey(typeof ref.id === 'number' ? String(ref.id) : `announced:${ref.id}`);
    const row = INGREDIENT_CATALOG.find(item => item.key === key);
    return row ? { id: row.imageId, name: row.name, imageFile: row.imageFile } : null;
  }

  function refText(ref: ActivityBonusRef): string {
    if (ref.kind === 'field') return t(fieldLabels[ref.id] ?? ref.id);
    if (ref.kind === 'text') return t(ref.value);
    if (
      ref.kind === 'type' ||
      ref.kind === 'specialty' ||
      ref.kind === 'skillFamily'
    )
      return gameText(ref.id);
    if (ref.kind === 'skill')
      return gameText(
        MAIN_SKILLS.find(skill => skill.id === ref.id)?.name ?? String(ref.id)
      );
    if (ref.kind === 'pokemon')
      return gameText(pokeById(ref.id)?.name ?? String(ref.id));
    if (ref.kind === 'ingredient')
      return gameText(ingredientVisual(ref)?.name ?? String(ref.id));
    return `${t('队伍包含')} ${ref.ids.map(id => gameText(pokeById(id)?.name ?? String(id))).join('、')}`;
  }

  function numberText(value: number) {
    return String(Number(value.toFixed(4)));
  }

  function partText(part: ActivityBonusPart) {
    if (
      part.kind === 'multiply' ||
      part.kind === 'add' ||
      part.kind === 'limit'
    ) {
      const value = numberText(typeof part.value === 'number' ? part.value : 0);
      const label = part.text ? t(part.text) : '';
      if (part.kind === 'multiply')
        return label ? `${value}x ${label}` : `${value}x`;
      if (part.kind === 'add')
        return label ? `+${value} ${label}` : `+${value}`;
      return label ? `${label}MAX ${value}` : `MAX ${value}`;
    }
    if (part.kind === 'text') return part.value === '特别出没' ? '' : t(String(part.value ?? ''));
    if (part.kind === 'mix') return t(part.value === 'all' ? '全部' : '可以遇见全部类型的宝可梦');
    if (part.kind === 'category')
      return t(categoryNames[String(part.value)] ?? String(part.value));
    return '';
  }

  function partsText(parts: ActivityBonusPart[]) {
    return parts.map(partText).filter(Boolean).join(' / ');
  }

  function itemDetail(item: ActivityBonusItem) {
    const scope = item.scope?.map(refText).join('、') ?? '';
    const end = item.endsOn ? offsetActivityDate(item.endsOn, -1) : '';
    const dates =
      item.startsOn && end
        ? item.startsOn === end
          ? item.startsOn
          : `${item.startsOn} – ${end}`
        : '';
    return [scope, dates].filter(Boolean).join(' · ');
  }

  const hasBonuses = computed(
    () =>
      areas.value.some(area => area.groups.length) ||
      berries.value.length > 0 ||
      notes.value.length > 0 ||
      sections.value.length > 0
  );
</script>

<template>
  <div class="v6-section-stack activity-detail">
    <div v-if="!bonusesOnly" class="activity-detail-context">
      <p class="muted">{{ dateRange(event) }}</p>
      <div v-if="activityScopeLabels.length" class="activity-context-scope">
        <strong>{{ t('活动范围') }}</strong>
        <div class="activity-context-areas">
          <span v-for="scope in activityScopeLabels" :key="scope">{{ scope }}</span>
        </div>
      </div>
    </div>
    <SegmentedControl v-if="!bonusesOnly" v-model="tab" :options="tabs" />
    <div v-if="week && (tab === 'bonuses' || tab === 'ups')" class="activity-week-select">
      <button v-for="option in weeks" :key="option.id" type="button" :aria-pressed="weekId === option.id"
        :class="{ active: weekId === option.id }" @click="weekId = option.id">
        <strong>{{ t(option.label) }}</strong>
        <span>{{ option.startsOn.slice(5) }} – {{ offsetActivityDate(option.endsOn, -1).slice(5) }}</span>
      </button>
    </div>
    <div v-if="bonusesOnly || tab === 'bonuses'" class="v6-section-stack">
      <slot name="bonus-rules">
        <section
          v-for="(area, areaIndex) in orderedAreas"
          :key="'area-' + areaIndex"
          class="card stack"
        >
          <h3>{{ t('活动范围') }}</h3>
          <p class="muted">
            {{ area.area.length ? list(area.area.map(island)) : t('全部营地') }}
          </p>
          <div
            v-for="group in orderedGroups(area.groups)"
            :key="group.id"
            class="bonus-group"
          >
            <h4>{{ t(groupTitles[group.id]) }}</h4>
            <div
              v-for="(item, itemIndex) in group.items"
              :key="itemIndex"
              class="bonus-rule"
            >
              <p v-if="itemDetail(item)" class="muted bonus-scope">
                {{ itemDetail(item) }}
              </p>
              <div class="bonus-row">
                <span class="bonus-lead">
                  <IngredientIcon
                    v-if="ingredientVisual(item.ref)"
                    :id="ingredientVisual(item.ref)!.id"
                    :name="ingredientVisual(item.ref)!.name"
                    :image-file="ingredientVisual(item.ref)!.imageFile"
                    small
                  />
                  <span>{{ refText(item.ref) }}</span>
                </span>
                <strong v-if="partsText(item.parts)">{{ partsText(item.parts) }}</strong>
              </div>
            </div>
          </div>
        </section>
      </slot>
      <section v-if="berries.length" class="card stack">
        <h3>{{ t('喜好树果') }}</h3>
        <div v-for="(item, index) in berries" :key="index" class="bonus-rule">
          <div class="bonus-row">
            <span>{{ gameText(island(item.island)) }}</span>
            <span class="bonus-berries">
              <BerryIcon
                v-for="id in item.berries"
                :key="id"
                :name="berryName(id)"
              />
              <span v-if="item.scope?.length" class="muted">{{
                item.scope.map(refText).join('、')
              }}</span>
            </span>
          </div>
        </div>
      </section>
      <section v-if="notes.length" class="card stack">
        <p v-for="note in notes" :key="note">{{ t(note) }}</p>
      </section>
      <section v-for="section in sections" :key="section.title" class="card stack">
        <h4>{{ t(section.title) }}</h4>
        <p v-for="line in section.lines" :key="line">{{ t(line) }}</p>
      </section>
      <p v-if="!hasBonuses && !$slots['bonus-rules']" class="muted">
        {{ t('该活动暂无已收录的加成。') }}
      </p>
      <section v-if="announcedOn !== undefined" class="card stack">
        <h3>{{ t('活动公告来源') }}</h3>
        <p v-if="announcedOn" class="muted">
          {{ t('公告日期') }} {{ announcedOn }}
        </p>
        <p class="announcement-source">{{ event.source }}</p>
      </section>
      <EventCandySchedule v-if="!bonusesOnly && event.miniCandyBoost" :event-id="event.id" />
      <EventMissions v-if="!bonusesOnly" :event-id="event.id" />
    </div>
    <section v-else-if="tab === 'ups'" class="card stack">
        <div
          v-for="(group, index) in upsForWeek"
          :key="index"
          class="bonus-rule"
        >
          <div v-if="group.tier || group.label" class="bonus-row">
            <strong v-if="group.tier">{{ t(tierNames[group.tier]) }}</strong
            ><span v-if="group.label && group.label !== week?.label" class="muted">{{
              t(group.label)
            }}</span>
          </div>
          <p v-if="group.islands?.length" class="muted bonus-scope">
            {{ list(group.islands.map(island)) }}
          </p>
          <ActivityPokemonIcons :ids="group.pokemonIds" />
        </div>
    </section>
    <div v-else-if="tab === 'exchange'" class="v6-section-stack">
      <button v-if="canPlanExchange" type="button" class="btn" @click="openExchangePlan">{{ t('前往兑换规划') }}</button>
      <div v-for="shop in shops" :key="shop.key" class="stack">
        <p v-if="shop.exchange.opensAt && shop.exchange.closesAt" class="muted">
          {{ t('兑换开放时间') }} {{ shop.exchange.opensAt.slice(0, 16).replace('T', ' ') }} – {{ shop.exchange.closesAt.slice(0, 16).replace('T', ' ') }}
        </p>
        <EventExchangeOffers :shop="shop" />
      </div>
    </div>
    <EventBundlesPane v-else :event="event" />
  </div>
</template>

<style scoped>
  .activity-week-select { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; }
  .activity-week-select button { display:grid; gap:3px; min-width:0; padding:8px 4px; border-radius:var(--radius-control); background:var(--ink-2); border:1px solid var(--line); color:var(--muted); }
  .activity-week-select button.active { color:var(--sage); border-color:var(--sage); }
  .activity-week-select span { font-size:var(--font-12); font-variant-numeric:tabular-nums; }
  .activity-detail {
    align-self: start;
    min-width: 0;
    max-width: 100%;
  }
  .activity-detail-context { display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; }
  .activity-detail-context p { margin: 0; overflow-wrap: anywhere; }
  .activity-context-scope { display: flex; gap: 6px 12px; align-items: baseline; flex-wrap: wrap; }
  .activity-context-areas { display: flex; gap: 4px 12px; flex-wrap: wrap; min-width: 0; color: var(--muted); }
  .activity-context-areas span { min-width: 0; overflow-wrap: anywhere; }
  .announcement-source {
    overflow-wrap: anywhere;
  }
  .bonus-group h4 {
    margin: 10px 0 2px;
    font-size: var(--font-13);
  }
  .bonus-rule + .bonus-rule {
    border-top: 1px solid var(--line);
    padding-top: 8px;
  }
  .bonus-scope {
    font-size: var(--font-12);
    line-height: 1.55;
    margin-bottom: 4px;
  }
  .bonus-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 6px 12px;
    min-width: 0;
    flex-wrap: wrap;
    line-height: 1.5;
  }
  .bonus-lead,
  .bonus-berries {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    max-width: 100%;
    overflow-wrap: anywhere;
  }
  .bonus-berries {
    justify-content: flex-end;
    flex-wrap: wrap;
  }
  .bonus-row strong {
    min-width: 0;
    text-align: right;
    overflow-wrap: anywhere;
  }
</style>
