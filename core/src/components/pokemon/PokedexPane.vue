<script setup lang="ts">
  import { gameText, t as translateUi } from '../../ui/i18n';

  import clientDefaults from '../../data/client-defaults.resource';
  import { activeSnapshot, resourceLoadSource } from '../../resources/runtime';

  import { computed, ref, shallowRef, watch } from 'vue';
  import { useRouter } from 'vue-router';
  import { catalogSkillForPokemon, skillByPokedexName, type MainSkillCatalogEntry } from '../../calc/mainSkills';
  import { storeToRefs } from 'pinia';
  import { BERRIES, ISLANDS, POKEDEX, POKEDEX_CATALOG, pokeCatalogById } from '../../calc/data';
  import { INGREDIENT_CATALOG } from '../../calc/ingredientCatalog';
  import { ingredientKey } from '../../calc/catalogIds';
  import {
    selectionList,
    toggleChoice,
    matchesChoice
  } from '../../calc/multiChoice';
  import { PokemonSpecialty, SPECIALTY_IDS, SPECIALTY_LABELS, SLEEP_TYPE_LABELS, sleepTypeId, specialtyId } from '../../calc/pokemonCategories';
  import { pokeHit } from '../../calc/pokeSearch';
  import { compareDex } from '../../calc/pokedexOrder';
  import { catalogEvolutionStages, evolutionStages } from '../../calc/evolution';
  import { homeText } from '../../calc/islandMeta';
  import { useActivities } from '../../composables/useActivities';
  import {
    INGREDIENT_GATES,
    berryCount,
    friendTiers,
    ingredientColumns
  } from '../../calc/ingredients';
  import {
    mythicalSeed,
    SPECIALTY_FILTERS,
    specialtyHit,
    specialtyLabel
  } from '../../calc/specialty';
  import { useSettingsStore } from '../../stores/settings';
  import BerryIcon from '../shared/BerryIcon.vue';
  import MainSkillIcon from '../shared/MainSkillIcon.vue';
  import VirtualPokedex from './VirtualPokedex.vue';
  import HomeListAd from '#platform/HomeListAd.vue';
  import DrawerSheet from '../shared/DrawerSheet.vue';
  import IngredientIcon from '../shared/IngredientIcon.vue';
  import { DISPLAY_ITEMS } from '../../calc/items';
  import FallbackImage from '../shared/FallbackImage.vue';
  import PokeSprite from '../shared/PokeSprite.vue';
  const components_pokemon_PokedexPane_config_clientDefaults =
    clientDefaults.modules.components_pokemon_PokedexPane;

  const router = useRouter();
  function showSkill(id: number) {
    void router.push({
      path: '/data',
      query: { tab: 'skill', skill: String(id) }
    });
  }
  const q = shallowRef(
    components_pokemon_PokedexPane_config_clientDefaults['qInitial']
  );
  const spec = ref(
    selectionList(
      components_pokemon_PokedexPane_config_clientDefaults['specInitial']
    ).map(specialtyId).filter(id => id !== undefined)
  );
  type FilterPanel = 'none' | 'sleep' | 'berry' | 'skill' | 'ingredient';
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
  const showSkillFilter = computed(() => spec.value.includes(PokemonSpecialty.Skill));
  watch(showSkillFilter, shown => {
    if (shown) return;
    skill.value = [];
    if (panel.value === 'skill') panel.value = 'none';
  }, { immediate: true, flush: 'sync' });
  const selected = shallowRef<number | null>(
    components_pokemon_PokedexPane_config_clientDefaults[
      'selectedInitial'
    ] as unknown as number | null
  );
  const { settings } = storeToRefs(useSettingsStore());
  const activity = useActivities(settings, () => settings.value.island);

  const sleepTypes = computed(() => [
    ...new Set(POKEDEX.map(p => sleepTypeId(p.sleepType)).filter(id => id !== undefined))
  ]);
  const skillsByPokemon = new Map(POKEDEX_CATALOG.map(p => [p.id, catalogSkillForPokemon(p)]));
  const matchesSpecialty = (p: (typeof POKEDEX_CATALOG)[number]) =>
    !spec.value.length || spec.value.some(value => specialtyHit(p.specialty ?? '', value));
  const skills = computed(() => {
    const options = new Map<number, MainSkillCatalogEntry>();
    for (const pokemon of POKEDEX_CATALOG) {
      if (!matchesSpecialty(pokemon)) continue;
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
      if (showSkillFilter.value && skill.value.length && (skillId === undefined || !skill.value.includes(skillId))) return false;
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
  const detail = computed(() => selected.value == null ? undefined : pokeCatalogById(selected.value));
  const detailSkill = computed(() => detail.value && catalogSkillForPokemon(detail.value));
  const incomplete = computed(() => detail.value?.status === 'partial' || !detail.value?.ingredients?.length);
  const detailBerry = computed(() => detail.value?.berry);
  const detailBerryCount = computed(() => {
    const specialty = detail.value?.specialty;
    return specialty && SPECIALTY_FILTERS.some(option => option === specialtyLabel(specialty))
      ? berryCount(specialty)
      : undefined;
  });
  const knownIngredient = computed(() => {
    const reference = detail.value?.canGatherIngredientKey;
    const key = reference && ingredientKey(`announced:${reference}`);
    return INGREDIENT_CATALOG.find(row => row.key === key);
  });
  const board = computed(() => ingredientColumns(detail.value?.ingredients ?? []));
  const rate = (value?: number) => typeof value === 'number' && Number.isFinite(value) ? `${(value * 100).toFixed(1)}%` : '？';
  const speciesItems = computed(() => DISPLAY_ITEMS.filter(item =>
    selected.value !== null && item.compatiblePokemonIds?.includes(selected.value)
  ));
  const medals = computed(() => friendTiers(detail.value?.medalGroup));
  const stages = computed(() => {
    const known = detail.value ? evolutionStages(detail.value.id) : [];
    return known.length <= 1 && detail.value?.evolution ? catalogEvolutionStages(detail.value) : known;
  });
  const homes = computed(() => {
    const poke = detail.value;
    if (incomplete.value && detail.value?.islands?.length) {
      return detail.value.islands.map(id => gameText(ISLANDS.find(row => row.id === id)?.name ?? id)).join('、');
    }
    if (incomplete.value) return '？';
    if (!poke) return translateUi('资料未列');
    return homeText(poke.id, activity.context.value);
  });
  const favored = (name: string) => settings.value.berries.includes(name);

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
  <div class="stack dex-pane">
    <div class="row dex-fixed pokemon-search">
      <input
        v-model="q"
        class="picker-search"
        :placeholder="translateUi('搜索中文、英文或图鉴编号')"
      /><button class="btn ghost" type="button" @click="resetFilters">
        {{ translateUi('重置') }}
      </button>
    </div>
    <div class="picker-filters dex-fixed">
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
        {{ gameText(SPECIALTY_LABELS[s]) }}
      </button>
      <button
        type="button"
        :class="{ on: panel === 'sleep' || sleep.length > 0 }"
        @click="toggle('sleep')"
      >
        {{ translateUi('睡眠') }}
      </button>
      <button
        type="button"
        :class="{ on: panel === 'berry' || berry.length > 0 }"
        @click="toggle('berry')"
      >
        {{ translateUi('树果') }}
      </button>
      <button
        v-if="showSkillFilter"
        type="button"
        :class="{ on: panel === 'skill' || skill.length > 0 }"
        @click="toggle('skill')"
      >
        {{ translateUi('主技能') }}
      </button>
      <button type="button" :class="{ on: panel === 'ingredient' || ingredients.length }"
        :aria-expanded="panel === 'ingredient'" @click="toggle('ingredient')">
        {{ translateUi('食材') }}
      </button>
    </div>
    <div v-if="panel === 'sleep'" class="picker-opts dex-fixed">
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
    <div v-else-if="panel === 'skill' && showSkillFilter" class="picker-opts dex-fixed">
      <button type="button" :class="{ on: !skill.length }" @click="skill = []">
        {{ translateUi('全部') }}
      </button>
      <button
        v-for="s in skills"
        :key="s.id"
        type="button"
        :class="{ on: skill.includes(s.id) }"
        @click="toggleChoice(skill, s.id, skillOptions)"
      >
        <MainSkillIcon :id="s.id" decorative />{{ gameText(s.name) }}
      </button>
    </div>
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
    <VirtualPokedex v-if="list.length" :items="list" :scroll-reset-key="scrollResetKey" @pick="selected = $event" />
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
    <DrawerSheet
      v-if="detail"
      :title="gameText(detail.name)"
      @close="selected = null"
    >
      <div class="row">
        <PokeSprite
          :id="detail.id"
          :name="detail.name"
          :unknown-placeholder="incomplete"
          large
        />
        <div>
          <p class="muted">
            #{{ detail.raePokedexId ?? detail.nationalDex ?? detail.id }} · {{ detail?.specialty ? gameText(specialtyLabel(detail.specialty)) : '？' }} ·
            {{ gameText(detail.sleepType) || '？' }}
          </p>
          <span v-if="detailBerry && favored(detailBerry)" class="chip"
            ><BerryIcon :name="detailBerry" small />{{ translateUi('适正') }}
            {{ gameText(detailBerry) }}</span
          >
          <span v-else-if="detailBerry" class="chip"
            ><BerryIcon :name="detailBerry" small />{{
              gameText(detailBerry)
            }}</span
          >
        </div>
      </div>
      <p>
        {{ translateUi('间隔') }} {{ detail?.interval ?? '？'
        }}{{ translateUi('s · 持有') }} {{ detail.carry ?? '？' }}
        {{ translateUi('· 食材') }} {{ rate(detail?.ingredientRate)
        }}{{ translateUi('% · 技能').replace(/^%/, '') }}
        {{ rate(detail?.skillRate) }}
      </p>
      <button
        type="button"
        class="btn ghost dex-skill-button"
        v-if="detailSkill"
        @click="showSkill(detailSkill.id)"
      >
        <MainSkillIcon v-if="detailSkill.imageAvailable" :id="detailSkill.id" :name="detailSkill.name" decorative />
        <span>{{ gameText(detailSkill.name) }} ›</span>
      </button>
      <p v-else>{{ translateUi('主技能') }} ？</p>
      <div v-if="detailBerry" class="berry-drop">
        <BerryIcon :name="detailBerry" large />
        <strong>{{ gameText(detailBerry) }} × {{ detailBerryCount ?? '？' }}</strong>
      </div>
      <p v-else>{{ translateUi('树果') }} ？</p>
      <p v-if="incomplete && knownIngredient" class="row">
        <span>{{ translateUi('已知可收集的食材') }}</span>
        <IngredientIcon v-if="knownIngredient.imageId" :id="knownIngredient.imageId" :name="knownIngredient.name" :image-file="knownIngredient.imageFile" />
        {{ gameText(knownIngredient.name) }}
      </p>
      <div class="ing-board">
        <section v-for="(col, i) in board" :key="i" class="ing-col">
          <h3>LV {{ INGREDIENT_GATES[i] }}</h3>
          <div class="ing-col-items">
            <span v-if="!col.length && !detail?.ingredients?.length" class="ing-token">？</span>
            <div
              v-for="cell in col"
              :key="`${cell.letter}-${cell.id}`"
              class="ing-token"
              :title="cell.name"
            >
              <span v-if="cell.letter" class="ing-letter">{{
                cell.letter
              }}</span>
              <IngredientIcon :id="cell.id" :name="cell.name" />
              <span class="ing-qty">{{ cell.amount }}</span>
            </div>
          </div>
        </section>
      </div>
      <div v-if="speciesItems.length" class="stack">
        <div v-for="item in speciesItems" :key="item.id" class="row">
          <FallbackImage v-if="item.icon" :src="item.icon" :alt="gameText(item.name)" style="width: calc(var(--font-16) * 2); height: calc(var(--font-16) * 2)" />
          <span>{{ gameText(item.name) }}</span>
        </div>
      </div>
      <section class="evo-chain">
        <h3>{{ translateUi('进化') }}</h3>
        <div v-if="stages.length > 1" class="evo-stages">
          <template v-for="(stage, i) in stages" :key="i">
            <span v-if="i" class="evo-arrow" aria-hidden="true">→</span>
            <div class="evo-stage">
              <button
                v-for="node in stage"
                :key="node.id"
                type="button"
                class="evo-node"
                :class="{ on: node.id === selected }"
                @click="selected = node.id"
              >
                <PokeSprite :id="node.id" :name="node.name" />
                <span class="evo-name">{{ gameText(node.name) }}</span>
                <em v-for="text in node.conditions" :key="text" class="evo-condition">{{
                  gameText(text)
                }}</em>
              </button>
            </div>
          </template>
        </div>
        <p v-else class="muted">{{ !incomplete ? translateUi('不会进化') : '？' }}</p>
      </section>
      <div class="friend-block">
        <p>
          {{ translateUi('友好度') }}
          <span class="rose">♥ {{ detail.friendship ?? '？' }}</span>
        </p>
        <div v-if="medals.length" class="friend-tiers">
          <span
            v-for="tier in medals"
            :key="tier.level"
            class="friend-tier"
            :class="tier.tone"
          >
            <b>{{ tier.level }}</b>
            <em>{{ translateUi(tier.label) }}</em>
          </span>
        </div>
        <p v-else-if="detail?.medalGroup === null" class="muted">
          {{ translateUi('没有友情徽章，捕捉不会锁定金色副技能。') }}
        </p>
      </div>
      <p class="muted">{{ translateUi('出现：') }}{{ homes }}</p>
      <p v-if="detail && mythicalSeed(detail.id)">
        {{ translateUi('捕捉后获得') }}
        <span class="chip">{{ mythicalSeed(detail.id) }}</span>
      </p>
    </DrawerSheet>
  </div>
</template>

<style scoped>
  .dex-skill-button {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    width: 100%;
    min-height: 44px;
    padding: 8px 12px;
    line-height: 1.35;
    white-space: normal;
  }
  .dex-skill-button > span {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .dex-pane {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    overflow-x: hidden;
    overflow-y: auto;
  }
  .dex-fixed {
    flex-shrink: 0;
  }
  .dex-pane > .picker-opts {
    max-height: 25vh;
    overflow-y: auto;
  }
  .pokemon-search {
    flex-wrap: nowrap;
  }
  .pokemon-search > .picker-search {
    flex: 1;
    min-width: 0;
    width: 0;
  }
  .pokemon-search > button {
    flex-shrink: 0;
  }
</style>
