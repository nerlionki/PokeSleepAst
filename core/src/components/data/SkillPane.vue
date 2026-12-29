<script setup lang="ts">
import DialogScroll from '#platform/DialogScroll.vue'
  import { t as translateUi, gameText } from '../../ui/i18n';
  import clientDefaults from '../../data/client-defaults.resource';

  import { computed, ref, shallowRef } from 'vue';
  import { useRoute, useRouter } from 'vue-router';
  import { POKEDEX_CATALOG, SUBSKILLS } from '../../calc/data';
  import {
    MAIN_SKILL_CATALOG,
    SKILL_GROUPS,
    catalogSkillForPokemon,
    type MainSkillCatalogEntry
  } from '../../calc/mainSkills';
  import { MEW_OWNER_SKILL_ID } from '../../calc/mew';
  import { RARITY_LABEL, SUBSKILL_NOTES } from '../../calc/skills';
  import { textHit } from '../../calc/text';
  import DataRow from '../shared/DataRow.vue';
  import DrawerSheet from '../shared/DrawerSheet.vue';
  import PokeSprite from '../shared/PokeSprite.vue';
  import MainSkillIcon from '../shared/MainSkillIcon.vue';
  import SubskillIcon from '../shared/SubskillIcon.vue';
  import SkillLevels from './SkillLevels.vue';
  import MewSkillRates from './MewSkillRates.vue';
  import SkillSummary from './SkillSummary.vue';
  import { useDataPaneLayout } from '../../composables/useDataPaneLayout';
  import { orderedPaneColumns } from '../../ui/dataPaneLayout';
  const { containerId, wide, layoutStyle } = useDataPaneLayout();
  const components_data_SkillPane_config_clientDefaults =
    clientDefaults.modules.components_data_SkillPane;

  const props = defineProps<{ q: string }>();
  const part = shallowRef<'main' | 'sub'>(
    components_data_SkillPane_config_clientDefaults[
      'partInitial'
    ] as unknown as 'main' | 'sub'
  );
  const open = shallowRef(
    components_data_SkillPane_config_clientDefaults['openInitial']
  );
  const route = useRoute();
  const router = useRouter();
  const detailId = computed<number | null>({
    get: () =>
      MAIN_SKILL_CATALOG.some(skill => skill.id === Number(route.query.skill))
        ? Number(route.query.skill)
        : null,
    set: value => {
      const query = { ...route.query };
      if (value == null) delete query.skill;
      else query.skill = String(value);
      void (value == null ? router.replace({ query }) : router.push({ query }));
    }
  });

  function matches(skill: MainSkillCatalogEntry) {
    return textHit(
      [
        skill.name,
        gameText(skill.name),
        skill.group,
        skill.summary,
        skill.detail,
        ...skill.aliases
      ].join(' '),
      props.q
    );
  }

  const groups = computed(() =>
    SKILL_GROUPS.map(name => ({
      name,
      skills: MAIN_SKILL_CATALOG.filter(
        skill => skill.group === name && matches(skill)
      )
    })).filter(group => group.skills.length)
  );

  const shown = computed(() =>
    groups.value.reduce((sum, group) => sum + group.skills.length, 0)
  );
  const subs = computed(() =>
    SUBSKILLS.filter(item =>
      textHit(`${item.name} ${gameText(item.name)} ${SUBSKILL_NOTES[item.id] ?? ''} ${gameText(SUBSKILL_NOTES[item.id] ?? '')}`, props.q)
    )
  );
  const detail = computed(
    () => MAIN_SKILL_CATALOG.find(skill => skill.id === detailId.value) ?? null
  );
  const holders = computed(() => {
    if (!detail.value) return [];
    return POKEDEX_CATALOG.filter(poke => catalogSkillForPokemon(poke)?.id === detail.value?.id);
  });

  const preview = computed(() => {
    const skills = groups.value.flatMap(group => group.skills)
    return skills.find(skill => skill.id === open.value) ?? skills[0]
  });
  const openSubs = ref(new Set<string>());
  const subColumns = computed(() => orderedPaneColumns(subs.value, wide.value));
  function toggleSub(id: string) {
    if (openSubs.value.has(id)) openSubs.value.delete(id);
    else openSubs.value.add(id);
  }
  function toggle(id: number) {
    open.value = !wide.value && open.value === id ? 0 : id;
  }
</script>

<template>
  <div :id="containerId" :style="layoutStyle" class="stack">
    <div class="seg">
      <button
        type="button"
        :class="{ on: part === 'main' }"
        @click="part = 'main'"
      >
        {{ translateUi('主技能') }}
      </button>
      <button
        type="button"
        :class="{ on: part === 'sub' }"
        @click="part = 'sub'"
      >
        {{ translateUi('副技能') }}
      </button>
    </div>

    <div v-if="part === 'main'" class="v6-responsive-split">
      <div class="v6-pane-main stack">
      <p class="muted">{{ shown }} {{ translateUi('个主技能') }}</p>
      <section v-for="group in groups" :key="group.name" class="stack">
        <h3 class="skill-group">{{ translateUi(group.name) }}</h3>
        <article v-for="skill in group.skills" :key="skill.id" class="acc">
          <DataRow
            :title="skill.name"
            :subtitle="
              skill.maxLevel == null ? '' : translateUi('最高 Lv.{arg1}', { arg1: String(skill.maxLevel) })
            "
            :aria-pressed="wide ? preview?.id === skill.id : open === skill.id"
            :class="{ 'data-pane-selected': wide && preview?.id === skill.id }"
            @click="toggle(skill.id)"
          >
            <template #lead>
              <MainSkillIcon :id="skill.id" :name="skill.name" decorative />
            </template>
            <template #trail>
              <span class="data-row-chev">{{
                !wide && open === skill.id ? '⌃' : '›'
              }}</span>
            </template>
          </DataRow>
          <SkillSummary v-if="!wide && open === skill.id" class="acc-body plain" :skill="skill" @detail="detailId = $event" />
        </article>
      </section>
      </div>
      <div v-if="wide && preview" class="v6-pane-detail card catalog-preview">
        <DialogScroll :key="preview.id">
          <SkillSummary :skill="preview" show-title @detail="detailId = $event" />
        </DialogScroll>
      </div>
    </div>

    <div v-else class="sub-list v6-sub-columns">
      <div v-for="(column, index) in subColumns" :key="index" class="v6-sub-column">
        <article v-for="item in column" :key="item.id" class="sub-line">
          <button type="button" class="v6-sub-toggle" :aria-expanded="openSubs.has(item.id)" @click="toggleSub(item.id)">
            <span class="sub-name">
              <SubskillIcon :id="item.id" decorative /><strong>{{ gameText(item.name) }}</strong>
            </span>
            <span class="chip" :class="`rarity-${item.rarity}`">{{ translateUi(RARITY_LABEL[item.rarity as keyof typeof RARITY_LABEL]) }}</span>
            <span class="data-row-chev">{{ openSubs.has(item.id) ? '⌃' : '›' }}</span>
          </button>
          <p v-if="openSubs.has(item.id)">{{ gameText(SUBSKILL_NOTES[item.id] ?? '') }}</p>
        </article>
      </div>
      <p v-if="!subs.length" class="muted">{{ translateUi('没有匹配的副技能。') }}</p>
    </div>

    <DrawerSheet
      v-if="detail"
      :title="gameText(detail.name)"
      @close="detailId = null"
    >
      <p>{{ gameText(detail.detail ?? detail.summary) }}</p>
      <SkillLevels
        v-if="detail.levels.length"
        :columns="detail.columns"
        :levels="detail.levels"
      />
      <template v-for="table in detail.extra ?? []" :key="table.title">
        <h3>{{ translateUi(table.title) }}</h3>
        <SkillLevels :columns="table.columns" :levels="table.levels" />
      </template>
      <MewSkillRates v-if="detail.id === MEW_OWNER_SKILL_ID" />
      <h3>{{ translateUi('会这个技能的宝可梦') }}</h3>
      <p v-if="!holders.length" class="muted">
        {{ translateUi('图鉴里没有对应名字。') }}
      </p>
      <div v-else class="poke-wall poke-wall-auto">
        <div v-for="poke in holders" :key="poke.id" class="poke-wall-cell">
          <PokeSprite :id="poke.id" :name="poke.name" />
          <span>{{ gameText(poke.name) }}</span>
        </div>
      </div>
    </DrawerSheet>
  </div>
</template>

<style scoped>
.data-pane-selected { color: var(--amber); background: rgba(var(--amber-rgb), .08); }
.v6-sub-columns { display: flex; flex-wrap: wrap; gap: 14px; align-items: flex-start; }
.v6-sub-column { flex: 1 1 260px; min-width: 0; max-width: 100%; }
.v6-sub-toggle { display: flex; align-items: center; gap: 6px; width: 100%; min-width: 0; min-height: 44px; background: transparent; color: var(--text); text-align: left; border: 0; padding: 0; }
.v6-sub-toggle .sub-name { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.v6-sub-toggle .data-row-chev { flex: none; }
.v6-sub-toggle .chip { max-width: 30%; overflow-wrap: anywhere; }
</style>
