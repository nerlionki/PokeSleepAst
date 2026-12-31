<script setup lang="ts">
  import { gameText, t as translateUi } from '../../ui/i18n';

  import clientDefaults from '../../data/client-defaults.resource';
  import { activeSnapshot, resourceLoadSource } from '../../resources/runtime';

  import { computed, ref, shallowRef, watch } from 'vue';
  import { catalogSkillForPokemon, skillByPokedexName, type MainSkillCatalogEntry } from '../../calc/mainSkills';
  import { BERRIES, POKEDEX, POKEDEX_CATALOG, pokeCatalogById } from '../../calc/data';
  import { INGREDIENT_CATALOG } from '../../calc/ingredientCatalog';
  import { ingredientKey } from '../../calc/catalogIds';
  import {
    selectionList,
    toggleChoice,
    matchesChoice
  } from '../../calc/multiChoice';
  import { SPECIALTY_IDS, SPECIALTY_LABELS, SLEEP_TYPE_LABELS, sleepTypeId, specialtyId } from '../../calc/pokemonCategories';
  import { pokeHit } from '../../calc/pokeSearch';
  import { compareDex } from '../../calc/pokedexOrder';
  import { specialtyHit } from '../../calc/specialty';
  import FilterOptionsScroll from '#platform/FilterOptionsScroll.vue';
  import BerryIcon from '../shared/BerryIcon.vue';
  import MainSkillIcon from '../shared/MainSkillIcon.vue';
  import VirtualPokedex from './VirtualPokedex.vue';
  import HomeListAd from '#platform/HomeListAd.vue';
  import DrawerSheet from '../shared/DrawerSheet.vue';
  import IngredientIcon from '../shared/IngredientIcon.vue';
  import PokedexDetails from './PokedexDetails.vue';
  import PokemonSpecialtyMark from '../shared/PokemonSpecialtyMark.vue';
  import DialogScroll from '#platform/DialogScroll.vue';
  import { useDataPaneLayout } from '../../composables/useDataPaneLayout';
  const { containerId, width, wide, layoutStyle } = useDataPaneLayout();
  const components_pokemon_PokedexPane_config_clientDefaults =
    clientDefaults.modules.components_pokemon_PokedexPane;

  const q = shallowRef(
    components_pokemon_PokedexPane_config_clientDefaults['qInitial']
  );
  const spec = ref(
    selectionList(
      components_pokemon_PokedexPane_config_clientDefaults['specInitial']
    ).map(specialtyId).filter(id => id !== undefined)
  );
  type FilterPanel = 'none' | 'spec' | 'sleep' | 'berry' | 'skill' | 'ingredient';
  const panel = shallowRef<FilterPanel>(
    components_pokemon_PokedexPane_config_clientDefaults[
      'panelInitial'
    ] as FilterPanel
  );
  const sleep = ref(
    selectionList(
      components_pokemon_PokedexPane_config_clientDefaults['sleepInitial']
    ).map(sleepTypeId).filter(id => id !== undefined)
  );
  const berry = ref(
    selectionList(
      components_pokemon_PokedexPane_config_clientDefaults['berryInitial']
    )
  );
  const skill = ref(selectionList(
    components_pokemon_PokedexPane_config_clientDefaults['skillInitial']
  ).flatMap(name => {
    const id = skillByPokedexName(name)?.id;
    return id === undefined ? [] : [id];
  }));
  const ingredients = ref<string[]>([]);
  const ingredientFilters = INGREDIENT_CATALOG.flatMap(item => {
    // Legacy announcements use their stable resource image ID until a catalog ID exists.
    const id = item.id == null ? (item.imageId > 0 ? `announced:${item.imageId}` : undefined) : String(item.id);
    return id === undefined ? [] : [{ ...item, filterId: id }];
  });
  const ingredientOptions = ingredientFilters.map(item => item.filterId);
  const ingredientFilterIds = new Map(ingredientFilters.map(item => [item.key, item.filterId]));
  const selected = shallowRef<number | null>(
    components_pokemon_PokedexPane_config_clientDefaults[
      'selectedInitial'
    ] as unknown as number | null
  );

  const sleepTypes = computed(() => [
    ...new Set(POKEDEX.map(p => sleepTypeId(p.sleepType)).filter(id => id !== undefined))
  ]);
  const skillsByPokemon = new Map(POKEDEX_CATALOG.map(p => [p.id, catalogSkillForPokemon(p)]));
  const matchesSpecialty = (p: (typeof POKEDEX_CATALOG)[number]) =>
    !spec.value.length || spec.value.some(value => specialtyHit(p.specialty ?? '', value));
  const skills = computed(() => {
    const options = new Map<number, MainSkillCatalogEntry>();
    for (const pokemon of POKEDEX_CATALOG) {
      const entry = skillsByPokemon.get(pokemon.id);
      if (entry) options.set(entry.id, entry);
    }
    return [...options.values()];
  });
  const skillOptions = computed(() => skills.value.map(entry => entry.id));

  const searchMatches = computed(() => POKEDEX_CATALOG.filter(p =>
    pokeHit(p, q.value, `${gameText(p.name)} ${p.nationalDex ?? ''} ${p.raePokedexId ?? ''}`)
  ));
  const list = computed(() =>
    searchMatches.value.filter(p => {
      if (!matchesSpecialty(p)) return false;
      if (!matchesChoice(sleep.value, sleepTypeId(p.sleepType))) return false;
      if (!matchesChoice(berry.value, p.berryId == null ? undefined : String(p.berryId))) return false;
      const skillId = skillsByPokemon.get(p.id)?.id;
      if (skill.value.length && (skillId === undefined || !skill.value.includes(skillId))) return false;
      if (ingredients.value.length && !p.ingredients?.some(item => ingredients.value.includes(String(item.id)))) {
        const key = p.canGatherIngredientKey && ingredientKey(`announced:${p.canGatherIngredientKey}`);
        const id = key && ingredientFilterIds.get(key);
        if (!id || !ingredients.value.includes(id)) return false;
      }
      return true;
    }).map(p => ({ ...p, unknownPlaceholder: p.status === 'partial' || !p.ingredients?.length })).sort(compareDex)
  );
  const hiddenByFilters = computed(() => !list.value.length && searchMatches.value.length > 0);
  const missingSpecialty = computed(() =>
    hiddenByFilters.value && spec.value.length > 0 && searchMatches.value.every(p => !p.specialty)
  );
  const dexResourceLabel = computed(() => {
    const version = activeSnapshot()?.manifest.version;
    if (!version) return translateUi('随包资料');
    const source = resourceLoadSource();
    if (source === 'remote') return translateUi('网络资料 · 版本 {arg1}', { arg1: version });
    if (source === 'cache') return translateUi('缓存资料 · 版本 {arg1}', { arg1: version });
    return translateUi('资料版本 {arg1}', { arg1: version });
  });
  const scrollResetKey = computed(() =>
    JSON.stringify([q.value, spec.value, sleep.value, berry.value, skill.value, ingredients.value])
  );
  const previewId = computed(() => selected.value ?? (wide.value ? list.value[0]?.id : undefined));
  const detail = computed(() => previewId.value == null ? undefined : pokeCatalogById(previewId.value));
  watch(scrollResetKey, () => { if (wide.value) selected.value = null; });

  function toggle(which: typeof panel.value) {
    panel.value = panel.value === which ? 'none' : which;
  }
  function clearFilters() {
    spec.value = [];
    sleep.value = [];
    berry.value = [];
    skill.value = [];
    ingredients.value = [];
    panel.value = 'none';
  }
  function resetFilters() {
    q.value = '';
    clearFilters();
  }
</script>

<template>
  <div :id="containerId" class="v6-responsive-split dex-pane" :class="{ 'dex-is-wide': wide }" :style="layoutStyle">
    <div class="v6-pane-main dex-list">
    <div class="row dex-fixed pokemon-search">
      <input v-model="q" class="picker-search" :aria-label="translateUi('搜索中文、英文或图鉴编号')" :placeholder="translateUi('搜索中文、英文或图鉴编号')" />
    </div>
    <div class="picker-filters dex-fixed dex-extra-filters">
      <button type="button" :class="{ on: panel === 'spec' || spec.length }"
        :aria-expanded="panel === 'spec'" @click="toggle('spec')">
        <span>{{ translateUi('专长') }}</span><b v-if="spec.length" class="choice-count">{{ spec.length }}</b>
        <span class="v6-filter-chevron" :class="{ expanded: panel === 'spec' }" aria-hidden="true" />
      </button>
      <button
        type="button"
        :class="{ on: panel === 'sleep' || sleep.length > 0 }"
        :aria-expanded="panel === 'sleep'"
        @click="toggle('sleep')"
      >
        <span>{{ translateUi('睡眠') }}</span><span class="v6-filter-chevron" :class="{ expanded: panel === 'sleep' }" aria-hidden="true" />
      </button>
      <button
        type="button"
        :class="{ on: panel === 'berry' || berry.length > 0 }"
        :aria-expanded="panel === 'berry'"
        @click="toggle('berry')"
      >
        <span>{{ translateUi('树果') }}</span><span class="v6-filter-chevron" :class="{ expanded: panel === 'berry' }" aria-hidden="true" />
      </button>
      <button
        type="button"
        :class="{ on: panel === 'skill' || skill.length > 0 }"
        :aria-expanded="panel === 'skill'"
        @click="toggle('skill')"
      >
        <span>{{ translateUi('主技能') }}</span><span class="v6-filter-chevron" :class="{ expanded: panel === 'skill' }" aria-hidden="true" />
      </button>
      <button type="button" :class="{ on: panel === 'ingredient' || ingredients.length }"
        :aria-expanded="panel === 'ingredient'" @click="toggle('ingredient')">
        <span>{{ translateUi('食材') }}</span><span class="v6-filter-chevron" :class="{ expanded: panel === 'ingredient' }" aria-hidden="true" />
      </button>
      <button type="button" class="ghost" @click="resetFilters">{{ translateUi('重置') }}</button>
    </div>
    <div v-if="panel === 'spec'" class="picker-opts dex-fixed dex-specialty-filters">
      <button type="button" :class="{ on: !spec.length }" @click="spec = []">
        {{ translateUi('全部') }}
      </button>
      <button
        v-for="s in SPECIALTY_IDS"
        :key="s"
        type="button"
        :class="{ on: spec.includes(s) }"
        @click="toggleChoice(spec, s, SPECIALTY_IDS)"
      >
        <PokemonSpecialtyMark :specialty="s" :selected="spec.includes(s)" />{{ gameText(SPECIALTY_LABELS[s]) }}
      </button>
    </div>
    <div v-else-if="panel === 'sleep'" class="picker-opts dex-fixed">
      <button type="button" :class="{ on: !sleep.length }" @click="sleep = []">
        {{ translateUi('全部') }}
      </button>
      <button
        v-for="s in sleepTypes"
        :key="s"
        type="button"
        :class="{ on: sleep.includes(s) }"
        @click="toggleChoice(sleep, s, sleepTypes)"
      >
        {{ gameText(SLEEP_TYPE_LABELS[s]) }}
      </button>
    </div>
    <div v-else-if="panel === 'berry'" class="picker-opts dex-fixed">
      <button type="button" :class="{ on: !berry.length }" @click="berry = []">
        {{ translateUi('全部') }}
      </button>
      <button
        v-for="b in BERRIES"
        :key="b.id"
        type="button"
        :class="{
          on: berry.includes(String(b.id))
        }"
        @click="
          toggleChoice(
            berry,
            String(b.id),
            BERRIES.map(item => String(item.id))
          )
        "
      >
        <BerryIcon :name="b.name" />{{ gameText(b.name) }}
      </button>
    </div>
    <FilterOptionsScroll v-else-if="panel === 'skill'">
      <div class="picker-opts dex-skill-options">
        <button type="button" :aria-pressed="!skill.length" :class="{ on: !skill.length }" @click="skill = []">
          {{ translateUi('全部') }}
        </button>
        <button
          v-for="s in skills"
          :key="s.id"
          type="button"
          class="dex-skill-option"
          :aria-pressed="skill.includes(s.id)"
          :class="{ on: skill.includes(s.id) }"
          @click="toggleChoice(skill, s.id, skillOptions)"
        >
          <span class="dex-skill-icon"><MainSkillIcon :id="s.id" decorative /></span>
          <span class="option-label">{{ gameText(s.name) }}</span>
        </button>
      </div>
    </FilterOptionsScroll>
    <div v-else-if="panel === 'ingredient'" class="picker-opts dex-fixed">
      <button type="button" :class="{ on: !ingredients.length }" @click="ingredients = []">
        {{ translateUi('全部') }}
      </button>
      <button v-for="item in ingredientFilters" :key="item.filterId" type="button"
        :class="{ on: ingredients.includes(item.filterId) }" :aria-pressed="ingredients.includes(item.filterId)"
        @click="toggleChoice(ingredients, item.filterId, ingredientOptions)">
        <IngredientIcon :id="item.imageId" :name="item.name" :image-file="item.imageFile" small />{{ gameText(item.name) }}
      </button>
    </div>
    <p class="muted dex-fixed">{{ list.length }} {{ translateUi('只') }}</p>
    <VirtualPokedex v-if="list.length" :items="list" :scroll-reset-key="scrollResetKey" :selected-id="previewId" :layout-key="width + (wide ? 1 : 0)" @pick="selected = $event" />
    <div v-else class="stack dex-fixed">
      <p class="muted" role="status">
        {{ hiddenByFilters
          ? translateUi('没有找到符合当前筛选的宝可梦。有 {arg1} 个搜索结果被筛选隐藏。', { arg1: searchMatches.length })
          : translateUi('当前资料中没有匹配的宝可梦。') }}
      </p>
      <p v-if="missingSpecialty" class="muted">{{ translateUi('匹配条目的专长尚未收录，无法通过专长筛选。') }}</p>
      <div v-if="hiddenByFilters" class="row">
        <button type="button" class="btn ghost" @click="clearFilters">{{ translateUi('清除筛选') }}</button>
      </div>
      <p v-else class="muted">{{ dexResourceLabel }}</p>
    </div>
    <HomeListAd />
    </div>
    <div v-if="wide && detail" class="v6-pane-detail dex-side">
      <DialogScroll :key="detail.id">
        <PokedexDetails :pokemon-id="detail.id" show-title @pick="selected = $event" />
      </DialogScroll>
    </div>
    <DrawerSheet v-if="!wide && selected != null && detail" :title="gameText(detail.name)" @close="selected = null">
      <PokedexDetails :pokemon-id="detail.id" @pick="selected = $event" />
    </DrawerSheet>
  </div>
</template>
<style scoped>
.dex-pane { flex: 1; min-height: 0; display: flex; flex-direction: column; flex-wrap: nowrap; align-items: stretch; overflow: hidden; }
.dex-pane.dex-is-wide { flex-direction: row; }
.dex-pane > .dex-list { display: flex; flex-direction: column; flex: 1 1 auto; gap: 8px; min-height: 0; overflow-x: hidden; overflow-y: auto; }
.dex-pane.dex-is-wide > .dex-list { flex: 3 1 var(--v6-main-min-width, 340px); }
.dex-pane > .dex-side { flex: 2 1 var(--v6-detail-min-width, 260px); min-height: 0; min-width: 0; display: flex; flex-direction: column; overflow: hidden; }
.dex-fixed { flex-shrink: 0; }
.dex-list > .picker-opts { max-height: 25vh; overflow-y: auto; }
.dex-list .picker-opts { grid-auto-rows: minmax(44px, auto); align-content: start; }
.dex-list .dex-skill-options { grid-template-columns: repeat(auto-fit, minmax(min(100%, 146px), 1fr)); }
.dex-list .dex-skill-options button { min-height: 44px; height: auto; padding: 6px 8px; border-radius: 12px; font-size: var(--font-13); line-height: 1.35; }
.dex-list .dex-skill-options button.dex-skill-option { justify-content: flex-start; }
.dex-skill-icon { display: flex; flex: none; width: 22px; }
.dex-extra-filters { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
.dex-extra-filters button { padding-inline: 4px; gap: 5px; }
.dex-specialty-filters button, .dex-extra-filters button { min-height: 44px; }
.pokemon-search { flex-wrap: nowrap; }
.pokemon-search > .picker-search { flex: 1; min-width: 0; width: 0; }
.v6-filter-chevron { display: block; box-sizing: border-box; flex: none; width: 7px; height: 7px; border-right: 1.5px solid currentColor; border-bottom: 1.5px solid currentColor; transform: translateY(-2px) rotate(45deg); }
.v6-filter-chevron.expanded { transform: translateY(2px) rotate(225deg); }
</style>
