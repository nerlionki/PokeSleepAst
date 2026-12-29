<script setup lang="ts">
import { SPECIALTY_LABELS, SLEEP_TYPE_LABELS } from '../../../../core/src/calc/pokemonCategories';
import Dialog from '#platform/Dialog.vue'
import FilterOptionsScroll from '#platform/FilterOptionsScroll.vue'
import { gameText, t as translateUi } from '../../../../core/src/ui/i18n';
import ProgressDialog from '../../../../core/src/components/shared/ProgressDialog.vue';
import BoxOverview from '../../../../core/src/components/pokemon/BoxOverview.vue';
import { FILTER_CATALOG } from '../../../../core/src/calc/boxFilter';
import { toggleChoice } from '../../../../core/src/calc/multiChoice';
import { hasShiny } from '../../../../core/src/calc/raeImage';
import BerryIcon from '../../../../core/src/components/shared/BerryIcon.vue';
import IngredientIcon from '../../../../core/src/components/shared/IngredientIcon.vue';
import SpeciesSheet from '../../../../core/src/components/shared/SpeciesSheet.vue';
import PokemonPreview from '../../../../core/src/components/pokemon/PokemonPreview.vue';
import MainSkillIcon from '../../../../core/src/components/shared/MainSkillIcon.vue';
import SubskillIcon from '../../../../core/src/components/shared/SubskillIcon.vue';
import ShinyMark from '../../../../core/src/components/shared/ShinyMark.vue';
import MemberEditor from '../../../../core/src/components/team/MemberEditor.vue';
import OcrCompletionDialog from '../../../../core/src/components/pokemon/OcrCompletionDialog.vue';
import BoxTrainingPreview from '../../../../core/src/components/pokemon/BoxTrainingPreview.vue';
import BoxRecruitment from '../../../../core/src/components/pokemon/BoxRecruitment.vue';
import BoxIndividualDetail from '../../../../core/src/components/pokemon/BoxIndividualDetail.vue'
import BoxCompactTile from '../../../../core/src/components/pokemon/BoxCompactTile.vue'
import { computed, watch } from 'vue'
import { pokeCatalogById } from '../../../../core/src/calc/data'
import PokemonSpecialtyMark from '../../../../core/src/components/shared/PokemonSpecialtyMark.vue'
import { useContainerWidth } from '#platform/containerWidth'
import { v6CardColumns } from '../../../../core/src/ui/responsive'
import { useDataPaneLayout } from '../../../../core/src/composables/useDataPaneLayout'
import { useBoxPane } from '../../../../core/src/composables/useBoxPane'

const {
  ocrBusy,
  ocrProgress,
  overviewOpen,
  closeOverview,
  completeFromOverview,
  openOverview,
  picking,
  pickShots,
  query,
  clearFilters,
  TYPES,
  filterPanel,
  toggleFilter,
  advancedCount,
  sleepTypes,
  filtered,
  view, sort, shinyOnly, current, speciesCount, shinyCount, detailOpen, showDetail, closeDetail, rotateSort, compareIndividual,
  box,
  activeFilters,
  ocrMsg,
  recentImportUids,
  pendingOcr,
  boxPendingFields,
  editingPending,
  resumeCompletion,
  openEdit,
  removePokemon,
  pickSpecies,
  editing,
  confirmEditingField,
  save,
  completing,
  completionQueue,
  saveCompletion,
  pauseCompletion,
} = useBoxPane()
const { containerId, width, wide, layoutStyle } = useDataPaneLayout()
const { containerId: browseMainId, width: browseMainWidth, refresh: refreshBrowseWidth } = useContainerWidth()
const browseWidth = computed(() => browseMainWidth.value || (wide.value ? 0 : width.value))
const compactStyle = computed(() => ({ gridTemplateColumns: 'repeat(' + (browseWidth.value > 0 && browseWidth.value < 328 ? 2 : 3) + ',minmax(0,1fr))' }))
const detailColumns = computed(() => wide.value ? v6CardColumns(browseWidth.value, 300) : 1)
const detailGridStyle = computed(() => ({ gridTemplateColumns: 'repeat(' + detailColumns.value + ',minmax(0,1fr))' }))
watch([width, wide, view, overviewOpen], () => { void refreshBrowseWidth() }, { flush: 'post' })
</script>

<template>
  <ProgressDialog
    :open="ocrBusy"
    :title="translateUi('正在导入 Box 截图')"
    :progress="ocrProgress.total ? ocrProgress.percent : null"
    :stage="ocrProgress.stage"
    :detail="
      ocrProgress.total
        ? translateUi('已处理 {done} / {total} 张', {
            done: ocrProgress.completed,
            total: ocrProgress.total
          })
        : ''
    "
    hint="导入完成后可切换页面，请保持当前页面。"
  />
  <BoxOverview
    v-if="overviewOpen"
    @back="closeOverview"
    @complete="completeFromOverview"
  />
  <div v-else :id="containerId" class="stack box-pane" :inert="ocrBusy">
    <div class="card box-summary">
      <h2>{{ translateUi('我的 Box') }}</h2>
      <p><b>{{ box.pokemon.length }} {{ translateUi('只') }}</b> · {{ speciesCount }} {{ translateUi('种') }} · {{ translateUi('异色') }} {{ shinyCount }} {{ translateUi('只') }}</p>
    </div>
    <div class="row">
      <button class="btn" type="button" @click="openOverview">
        {{ translateUi('Box 概览') }}
      </button>
      <button class="btn" type="button" @click="picking = true">
        {{ translateUi('新增宝可梦') }}
      </button>
      <button class="btn" type="button" :disabled="ocrBusy" @click="pickShots">
        {{ translateUi('导入') }}
      </button>
    </div>
    <BoxRecruitment :recent-import-uids="recentImportUids">
      <BoxTrainingPreview />
    </BoxRecruitment>
    <div class="row box-search">
      <input
        v-model="query.text"
        class="picker-search"
        :placeholder="translateUi('搜索昵称、中文、英文或图鉴编号')"
      />
      <button class="btn ghost" type="button" @click="clearFilters">
        {{ translateUi('重置') }}
      </button>
    </div>
    <div class="picker-filters">
      <button type="button" :class="{ on: !query.specialty.length }" @click="query.specialty = []">
        {{ translateUi('全部') }}
      </button>
      <button
        v-for="item in TYPES"
        :key="item"
        type="button"
        :class="{ on: query.specialty.includes(item) }"
        @click="toggleChoice(query.specialty, item, TYPES)"
      >
        {{ gameText(SPECIALTY_LABELS[item]) }}
      </button>
      <button
        type="button"
        :class="{ on: filterPanel === 'sleep' || query.sleepTypes.length > 0 }"
        :aria-expanded="filterPanel === 'sleep'"
        @click="toggleFilter('sleep')"
      >
        {{ translateUi('睡眠') }}
      </button>
      <button
        type="button"
        :class="{ on: filterPanel === 'berry' || query.berryType.length > 0 }"
        :aria-expanded="filterPanel === 'berry'"
        @click="toggleFilter('berry')"
      >
        {{ translateUi('树果') }}
      </button>
      <button
        type="button"
        :class="{ on: filterPanel === 'skill' || query.mainSkill.length > 0 }"
        :aria-expanded="filterPanel === 'skill'"
        @click="toggleFilter('skill')"
      >
        {{ translateUi('技能') }}
      </button>
      <button
        type="button"
        :class="{ on: filterPanel === 'advanced' || advancedCount > 0 }"
        aria-haspopup="dialog"
        @click="toggleFilter('advanced')"
      >
        {{ translateUi('更多筛选')
        }}{{ advancedCount ? ` ${advancedCount}` : '' }}
      </button>
    </div>
    <div v-if="filterPanel === 'sleep'" class="picker-opts">
      <button
        type="button"
        :class="{ on: !query.sleepTypes.length }"
        @click="query.sleepTypes = []"
      >
        {{ translateUi('全部') }}
      </button>
      <button
        v-for="item in sleepTypes"
        :key="item"
        type="button"
        :class="{ on: query.sleepTypes.includes(item) }"
        @click="toggleChoice(query.sleepTypes, item, sleepTypes)"
      >
        {{ gameText(SLEEP_TYPE_LABELS[item]) }}
      </button>
    </div>
    <div v-else-if="filterPanel === 'berry'" class="picker-opts">
      <button
        type="button"
        :class="{ on: !query.berryType.length }"
        @click="query.berryType = []"
      >
        {{ translateUi('全部') }}
      </button>
      <button
        v-for="item in FILTER_CATALOG.berries"
        :key="item.name"
        type="button"
        :class="{ on: query.berryType.includes(String(item.id)) }"
        @click="
          toggleChoice(
            query.berryType,
            String(item.id),
            FILTER_CATALOG.berries.map(item => String(item.id))
          )
        "
      >
        <BerryIcon :name="item.name" />{{ gameText(item.name) }}
      </button>
    </div>
    <FilterOptionsScroll v-else-if="filterPanel === 'skill'">
      <div class="picker-opts">
        <button
          type="button"
          :class="{ on: !query.mainSkill.length }"
          @click="query.mainSkill = []"
        >
          {{ translateUi('全部') }}
        </button>
        <button
          v-for="item in FILTER_CATALOG.skills"
          :key="item.id"
          type="button"
          :class="{ on: query.mainSkill.includes(String(item.id)) }"
          @click="toggleChoice(query.mainSkill, String(item.id), FILTER_CATALOG.skills.map(skill => String(skill.id)))"
        >
          <MainSkillIcon :id="item.id" decorative />{{ gameText(item.name) }}
        </button>
      </div>
    </FilterOptionsScroll>
    <Dialog
      v-if="filterPanel === 'advanced'"
      :title="translateUi('更多筛选')"
      @close="filterPanel = 'none'"
    >
      <h4>{{ translateUi('食材') }}</h4>
      <div class="row">
        <div class="seg">
          <button
            type="button"
            :class="{ on: query.ingredientLock === 'unlocked' }"
            @click="query.ingredientLock = 'unlocked'"
          >
            {{ translateUi('已解锁') }}
          </button>
          <button
            type="button"
            :class="{ on: query.ingredientLock === 'locked' }"
            @click="query.ingredientLock = 'locked'"
          >
            {{ translateUi('未解锁') }}
          </button>
        </div>
      </div>
      <div class="picker-opts">
        <button
          type="button"
          :class="{ on: !query.ingredients.length }"
          @click="query.ingredients = []"
        >
          {{ translateUi('全部') }}
        </button>
        <button
          v-for="item in FILTER_CATALOG.ingredients"
          :key="item.id"
          type="button"
          :class="{ on: query.ingredients.includes(String(item.id)) }"
          @click="
            toggleChoice(
              query.ingredients,
              String(item.id),
              FILTER_CATALOG.ingredients.map(item => String(item.id))
            )
          "
        >
          <IngredientIcon :id="item.id" :name="item.name" small />{{
            gameText(item.name)
          }}
        </button>
      </div>
      <h4>{{ translateUi('副技能') }}</h4>
      <div class="row">
        <div class="seg">
          <button
            type="button"
            :class="{ on: query.subskillCombine === 'and' }"
            @click="query.subskillCombine = 'and'"
          >
            {{ translateUi('并且') }}
          </button>
          <button
            type="button"
            :class="{ on: query.subskillCombine === 'or' }"
            @click="query.subskillCombine = 'or'"
          >
            {{ translateUi('或者') }}
          </button>
        </div>
        <div class="seg">
          <button
            type="button"
            :class="{ on: query.subskillLock === 'unlocked' }"
            @click="query.subskillLock = 'unlocked'"
          >
            {{ translateUi('已解锁') }}
          </button>
          <button
            type="button"
            :class="{ on: query.subskillLock === 'locked' }"
            @click="query.subskillLock = 'locked'"
          >
            {{ translateUi('未解锁') }}
          </button>
        </div>
      </div>
      <div class="picker-opts">
        <button
          type="button"
          :class="{ on: !query.subskills.length }"
          @click="query.subskills = []"
        >
          {{ translateUi('全部') }}
        </button>
        <button
          v-for="item in FILTER_CATALOG.subskills"
          :key="item.id"
          type="button"
          :class="{ on: query.subskills.includes(item.id) }"
          @click="
            toggleChoice(
              query.subskills,
              item.id,
              FILTER_CATALOG.subskills.map(item => item.id)
            )
          "
        >
          <SubskillIcon :id="item.id" decorative />{{ gameText(item.name) }}
        </button>
      </div>
    </Dialog>
    <p class="muted">
      {{ filtered.length }} / {{ box.pokemon.length }} {{ translateUi('只')
      }}{{
        activeFilters
          ? translateUi('· 已启用 {arg1} 项筛选', {
              arg1: String(activeFilters)
            })
          : ''
      }}
    </p>
    <p v-if="ocrMsg" class="amber">{{ translateUi(ocrMsg) }}</p>
    <div v-if="pendingOcr.length" class="card box-pending-card">
      <span class="muted"
        >{{ pendingOcr.length }} {{ translateUi('只宝可梦有待补全字段') }}</span
      >
      <button class="btn ghost" type="button" @click="resumeCompletion()">
        {{ translateUi('继续补全') }}
      </button>
    </div>

    <div v-if="!box.pokemon.length" class="card muted">
      {{ translateUi('还没有盒子成员') }}
    </div>
    <div v-else-if="!filtered.length" class="card stack">
      <p class="muted">{{ translateUi('暂无满足条件的宝可梦') }}</p>
      <button class="btn ghost" type="button" @click="clearFilters">
        {{ translateUi('清除筛选') }}
      </button>
    </div>
    <div class="box-browse" :class="{ 'v6-responsive-split': wide }" :style="layoutStyle">
      <div :id="browseMainId" class="v6-pane-main v6-section-stack box-browse-main">
        <div class="v6-toolbar box-browse-controls">
          <button class="btn ghost" type="button" @click="rotateSort">
            {{ translateUi(sort === 'recent' ? '默认' : '等级') }}{{ sort === 'level-desc' ? ' ↓' : sort === 'level-asc' ? ' ↑' : '' }}
          </button>
          <button class="btn ghost" type="button" :class="{ on: shinyOnly }" :aria-pressed="shinyOnly" @click="shinyOnly = !shinyOnly">
            {{ translateUi('异色') }}
          </button>
          <div class="seg box-view-switch" data-swipe-ignore>
            <button type="button" :class="{ on: view === 'list' }" :aria-pressed="view === 'list'" @click="view = 'list'">{{ translateUi('列表') }}</button>
            <button type="button" :class="{ on: view === 'detail' }" :aria-pressed="view === 'detail'" @click="view = 'detail'">{{ translateUi('详情') }}</button>
          </div>
        </div>
        <div v-if="view === 'list'" class="box-compact-grid" :style="compactStyle">
          <BoxCompactTile v-for="pokemon in filtered" :key="pokemon.uid" :pokemon="pokemon" :active="current?.uid === pokemon.uid && detailOpen" @pick="showDetail(pokemon.uid)" />
        </div>
        <div v-else class="box-detail-grid" :style="detailGridStyle">
          <section v-for="pokemon in filtered" :key="pokemon.uid" class="card box-detail-tile">
            <button type="button" class="box-detail-select" :class="{ on: detailOpen && current?.uid === pokemon.uid }" @click="showDetail(pokemon.uid)">
              <PokemonSpecialtyMark :specialty="pokeCatalogById(pokemon.pokeId)?.specialty" show-label />
              <PokemonPreview :pokemon="pokemon" />
            </button>
            <div class="v6-toolbar">
              <button v-if="boxPendingFields(pokemon).length" class="btn ghost" type="button" @click="resumeCompletion(pokemon)">{{ translateUi('补全') }}</button>
              <button class="btn ghost" type="button" @click="openEdit(pokemon)">{{ translateUi('编辑') }}</button>
              <button class="btn ghost" type="button" @click="removePokemon(pokemon.uid)">{{ translateUi('删除') }}</button>
            </div>
          </section>
        </div>
      </div>
      <section v-if="wide" class="card v6-pane-detail v6-section-stack box-current">
        <h3>{{ translateUi('当前个体') }}</h3>
        <BoxIndividualDetail v-if="current && detailOpen" :pokemon="current" @edit="current && (closeDetail(), openEdit(current))" @compare="current && compareIndividual(current.uid)" @complete="current && (closeDetail(), resumeCompletion(current))" @remove="current && removePokemon(current.uid)" />
        <p v-else class="muted">{{ translateUi('选择宝可梦查看详情') }}</p>
      </section>
    </div>
    <Dialog v-if="!wide && current && detailOpen && !editing && !completing" :title="translateUi('个体详情')" variant="drawer" @close="closeDetail">
      <BoxIndividualDetail :pokemon="current" @edit="current && (closeDetail(), openEdit(current))" @compare="current && compareIndividual(current.uid)" @complete="current && (closeDetail(), resumeCompletion(current))" @remove="current && removePokemon(current.uid)" />
    </Dialog>
    <SpeciesSheet v-if="picking" @close="picking = false" @pick="pickSpecies" />
    <Dialog v-if="editing" :title="translateUi(editing.uid ? '编辑个体' : '新建个体')" variant="drawer" @close="editing = null">
      <MemberEditor
        v-model="editing"
        :actions="false"
        :shiny="editing.shiny"
        @confirm="confirmEditingField"
        box-layout
      >
        <template #boxIdentity>
      <div class="field">
        <label>{{ translateUi('名称') }}</label
        ><input
          v-model="editing.name"
          :placeholder="translateUi('留空则显示宝可梦名')"
        />
      </div>
      <label v-if="hasShiny(editing.pokeId)" class="row"
        ><input v-model="editing.shiny" type="checkbox" />
        {{ translateUi('闪光') }}<ShinyMark v-if="editing.shiny"
      /></label>
      <label class="row"
        ><input v-model="editing.napping" type="checkbox" />
        {{ translateUi('寄放午睡岛') }}</label
      >
        </template>
      </MemberEditor>
      <p v-if="editingPending" class="amber">
        {{ translateUi('还有') }} {{ editingPending }}
        {{
          translateUi(
            '项待确认；请点选对应字段。未修改的识别占位值仍会保留待补全标记。'
          )
        }}
      </p>
      <template #footer>
        <button
          class="btn"
          type="button"
          :disabled="
            [151, 491].includes(editing.pokeId) &&
            editing.ingredientSlots[0] == null
          "
          @click="save"
        >
          {{ translateUi('保存') }}
        </button>
      </template>
    </Dialog>
    <OcrCompletionDialog
      v-if="completing && !editing"
      :key="completing.uid"
      :pokemon="completing"
      :remaining="completionQueue.length"
      @save="saveCompletion"
      @pause="pauseCompletion"
    />
  </div>
</template>

<style scoped>
  .box-summary { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 6px 10px; }
  .box-summary h2 { margin: 0; min-width: 0; }
  .box-summary p { margin: 0; }
  .box-pane, .box-browse, .box-compact-grid, .box-detail-grid { width: 100%; max-width: 100%; min-width: 0; box-sizing: border-box; }
  .box-browse-main { min-width: 0; width: 100%; max-width: 100%; box-sizing: border-box; }
  .box-browse-controls { align-items: center; }
  .box-browse-controls .btn, .box-view-switch button { min-height: 44px; }
  .box-compact-grid { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 8px; min-width: 0; }
  .box-pending-card { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; text-align: center; gap: 10px; width: 100%; box-sizing: border-box; }
  .box-pending-card .muted { min-width: 0; max-width: 100%; overflow-wrap: anywhere; }
  .box-pending-card .btn { flex: 0 0 auto; max-width: 100%; }
  .box-detail-grid { display: grid; grid-template-columns: minmax(0,1fr); gap: 14px; align-items: stretch; }
  .box-detail-tile { width: 100%; max-width: 100%; min-width: 0; box-sizing: border-box; display: flex; gap: 8px; flex-direction: column; }
  .box-detail-select { border: 1px solid transparent; border-radius: 8px; padding: 4px; min-width: 0; color: var(--text); text-align: left; background: transparent; width: 100%; }
  .box-detail-select.on { border-color: var(--sage); }
  .box-current { align-self: start; min-width: 0; }
  .box-current h3 { margin: 0; }
  .box-editor-fields { min-width: 0; }

  .box-search {
    flex-wrap: nowrap;
  }
  .box-search > .picker-search {
    flex: 1;
    min-width: 0;
    width: 0;
  }
  .box-search > button {
    flex-shrink: 0;
  }
</style>
