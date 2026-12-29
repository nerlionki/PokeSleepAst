<script setup lang="ts">
import { gameText, sleepStyleText, t as translateUi } from '../../ui/i18n'
import { computed, watch, shallowRef } from 'vue'
import { storeToRefs } from 'pinia'
import { useRouter } from 'vue-router'
import { catalogSkillForPokemon } from '../../calc/mainSkills'
import { ISLANDS, pokeCatalogById } from '../../calc/data'
import { INGREDIENT_CATALOG } from '../../calc/ingredientCatalog'
import { ingredientKey } from '../../calc/catalogIds'
import { catalogEvolutionStages, evolutionStages } from '../../calc/evolution'
import { homeText } from '../../calc/islandMeta'
import { useActivities } from '../../composables/useActivities'
import { INGREDIENT_GATES, berryCount, friendTiers, ingredientColumns } from '../../calc/ingredients'
import { mythicalSeed, SPECIALTY_FILTERS, specialtyLabel } from '../../calc/specialty'
import { useSettingsStore } from '../../stores/settings'
import { DISPLAY_ITEMS } from '../../calc/items'
import { SLEEPDEX_CATALOG } from '../../calc/sleepdexCatalog'
import BerryIcon from '../shared/BerryIcon.vue'
import MainSkillIcon from '../shared/MainSkillIcon.vue'
import IngredientIcon from '../shared/IngredientIcon.vue'
import FallbackImage from '../shared/FallbackImage.vue'
import PokeSprite from '../shared/PokeSprite.vue'
import PokemonSpecialtyMark from '../shared/PokemonSpecialtyMark.vue'

const props = defineProps<{ pokemonId: number; showTitle?: boolean }>()
const emit = defineEmits<{ pick: [id: number] }>()
const router = useRouter()
function showSkill(id: number) {
  void router.push({ path: '/data', query: { tab: 'skill', skill: String(id) } })
}
const { settings } = storeToRefs(useSettingsStore())
const activity = useActivities(settings, () => settings.value.island)
const showHomes = shallowRef(false)
const styles = computed(() => SLEEPDEX_CATALOG.filter(style => style.pokeId === props.pokemonId))
watch(() => props.pokemonId, () => { showHomes.value = false })
function intervalText(seconds?: number) {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) return '？'
  return translateUi('{minutes}分{seconds}秒', { minutes: Math.floor(seconds / 60), seconds: seconds % 60 })
}
  const detail = computed(() => pokeCatalogById(props.pokemonId));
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
  const rate = (value?: number) => typeof value === 'number' && Number.isFinite(value) ? `${(value * 100).toFixed(2)}%` : '？';
  const speciesItems = computed(() => DISPLAY_ITEMS.filter(item =>
    item.compatiblePokemonIds?.includes(props.pokemonId)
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

</script>
<template>
  <div v-if="detail" class="v6-section-stack dex-detail-content">
    <div class="dex-detail-heading">
      <PokeSprite :id="detail.id" :name="detail.name" :unknown-placeholder="incomplete" large />
      <div class="dex-heading-copy">
        <h3 v-if="showTitle">{{ gameText(detail.name) }}</h3>
        <p class="muted">#{{ detail.raePokedexId ?? detail.nationalDex ?? detail.id }}</p>
        <div class="row dex-heading-meta">
          <PokemonSpecialtyMark :specialty="detail.specialty" show-label />
          <span>{{ gameText(detail.berryType ?? '') || '？' }}</span>
          <span class="muted">{{ gameText(detail.sleepType ?? '') || '？' }}</span>
        </div>
      </div>
    </div>
    <section class="card v6-section-stack dex-metric-section">
      <h3>{{ translateUi('物种基础值') }}</h3>
      <div class="dex-rate-grid">
        <div><span>{{ translateUi('食材率') }}</span><strong>{{ rate(detail.ingredientRate) }}</strong></div>
        <div><span>{{ translateUi('技能概率') }}</span><strong>{{ rate(detail.skillRate) }}</strong></div>
      </div>
      <div class="dex-value-row"><span>{{ translateUi('帮忙间隔') }}</span><strong>{{ intervalText(detail.interval) }}</strong></div>
      <div class="dex-value-row"><span>{{ translateUi('持有上限') }}</span><strong>{{ detail.carry ?? '？' }}</strong></div>
      <div class="dex-value-row">
        <span>{{ translateUi('主技能') }}</span>
        <button v-if="detailSkill" type="button" class="btn ghost dex-skill-button" @click="showSkill(detailSkill.id)">
          <MainSkillIcon v-if="detailSkill.imageAvailable" :id="detailSkill.id" :name="detailSkill.name" decorative />
          <span>{{ gameText(detailSkill.name) }} ›</span>
        </button>
        <strong v-else>？</strong>
      </div>
      <div class="dex-value-row">
        <span>{{ translateUi('树果') }}</span>
        <span v-if="detailBerry" class="row dex-detail-berry">
          <BerryIcon :name="detailBerry" />
          <strong>{{ gameText(detailBerry) }} × {{ detailBerryCount ?? '？' }}</strong>
          <span v-if="favored(detailBerry)" class="chip">{{ translateUi('适正') }}</span>
        </span>
        <strong v-else>？</strong>
      </div>
    </section>
    <section class="card v6-section-stack">
      <h3>{{ translateUi('食材槽') }}</h3>
      <p v-if="incomplete && knownIngredient" class="row">
        <span>{{ translateUi('已知可收集的食材') }}</span>
        <IngredientIcon v-if="knownIngredient.imageId" :id="knownIngredient.imageId" :name="knownIngredient.name" :image-file="knownIngredient.imageFile" />
        {{ gameText(knownIngredient.name) }}
      </p>
      <div class="dex-ing-board">
        <section v-for="(col, i) in board" :key="i" class="dex-ing-row">
          <h3>Lv.{{ INGREDIENT_GATES[i] }}</h3>
          <div class="dex-ing-items">
            <span v-if="!col.length && !detail.ingredients?.length">？</span>
            <div v-for="cell in col" :key="cell.letter + '-' + cell.id" class="ing-token" :title="cell.name">
              <span v-if="cell.letter" class="ing-letter">{{ cell.letter }}</span>
              <IngredientIcon :id="cell.id" :name="cell.name" />
              <span class="ing-qty">×{{ cell.amount }}</span>
            </div>
          </div>
        </section>
      </div>
    </section>
    <section class="evo-chain card">
      <h3>{{ translateUi('进化') }}</h3>
      <div v-if="stages.length > 1" class="evo-stages dex-evolution-stages">
        <template v-for="(stage, i) in stages" :key="i">
          <span v-if="i" class="evo-arrow" aria-hidden="true">→</span>
          <div class="evo-stage">
            <button v-for="node in stage" :key="node.id" type="button" class="evo-node" :class="{ on: node.id === pokemonId }" :aria-pressed="node.id === pokemonId" @click="emit('pick', node.id)">
              <PokeSprite :id="node.id" :name="node.name" />
              <span class="evo-name">{{ gameText(node.name) }}</span>
              <em v-for="condition in node.conditions" :key="condition" class="evo-condition">{{ gameText(condition) }}</em>
            </button>
          </div>
        </template>
      </div>
      <p v-else class="muted">{{ !incomplete ? translateUi('不会进化') : '？' }}</p>
    </section>
    <div class="friend-block card">
      <p>{{ translateUi('友好度') }} <span class="rose">♥ {{ detail.friendship ?? '？' }}</span></p>
      <div v-if="medals.length" class="friend-tiers">
        <span v-for="tier in medals" :key="tier.level" class="friend-tier" :class="tier.tone">
          <b>{{ tier.level }}</b><em>{{ translateUi(tier.label) }}</em>
        </span>
      </div>
      <p v-else-if="detail.medalGroup === null" class="muted">{{ translateUi('没有友情徽章，捕捉不会锁定金色副技能。') }}</p>
    </div>
    <section class="card v6-section-stack dex-more-info">
      <h3>{{ translateUi('更多资料') }}</h3>
      <button type="button" class="btn ghost dex-more-row" :aria-expanded="showHomes" @click="showHomes = !showHomes">
        {{ translateUi('出现营地与睡姿') }}<span aria-hidden="true">{{ showHomes ? '⌃' : '›' }}</span>
      </button>
      <div v-if="showHomes" class="stack">
        <p class="muted">{{ translateUi('出现：') }}{{ homes }}</p>
        <div v-for="style in styles" :key="style.id" class="dex-value-row">
          <span>★{{ style.stars }}</span><span>{{ style.styleName ? sleepStyleText(style) : '？' }}</span>
        </div>
      </div>
      <div v-if="speciesItems.length" class="stack">
        <div v-for="item in speciesItems" :key="item.id" class="row">
          <FallbackImage v-if="item.icon" :src="item.icon" :alt="gameText(item.name)" style="width: calc(var(--font-16) * 2); height: calc(var(--font-16) * 2)" />
          <span>{{ gameText(item.name) }}</span>
        </div>
      </div>
      <p v-if="mythicalSeed(detail.id)" class="dex-value-row">{{ translateUi('捕捉后获得') }} <span class="chip">{{ mythicalSeed(detail.id) }}</span></p>
    </section>
  </div>
</template>
<style scoped>
.dex-detail-content { min-width: 0; padding-bottom: 2px; }
.dex-detail-heading { display: flex; align-items: center; gap: 12px; min-width: 0; }
.dex-heading-copy { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.dex-heading-copy h3, .dex-heading-copy p { margin: 0 0 4px; }
.dex-heading-meta { flex-wrap: wrap; gap: 4px 8px; }
.dex-metric-section, .dex-more-info { gap: 9px; }
.dex-detail-content h3 { margin: 0; }
.dex-rate-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 8px; }
.dex-rate-grid > div { display: grid; min-width: 0; gap: 4px; padding: 8px; border: 1px solid var(--line); border-radius: 10px; overflow-wrap: anywhere; }
.dex-rate-grid span { color: var(--muted); font-size: var(--font-12); }
.dex-rate-grid strong { font-size: var(--font-20); font-variant-numeric: tabular-nums; }
.dex-value-row { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 6px 10px; margin: 0; padding: 6px 0; border-top: 1px solid var(--line); }
.dex-value-row > strong { font-variant-numeric: tabular-nums; }
.dex-detail-berry { min-width: 0; flex-wrap: wrap; justify-content: flex-end; gap: 4px; }
.dex-skill-button { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-width: 0; max-width: 100%; min-height: 44px; padding: 5px 8px; line-height: 1.35; white-space: normal; }
.dex-skill-button span { min-width: 0; overflow-wrap: anywhere; }
.dex-ing-board { display: grid; gap: 0; }
.dex-ing-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px; padding: 8px 0; border-top: 1px solid var(--line); }
.dex-ing-row h3 { font-size: var(--font-12); font-variant-numeric: tabular-nums; }
.dex-ing-items { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 6px; min-width: 0; }
.dex-evolution-stages { min-width: 0; overflow-x: auto; justify-content: flex-start; }
.dex-more-row { width: 100%; min-height: 44px; display: flex; align-items: center; justify-content: space-between; text-align: left; }
</style>
