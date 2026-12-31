<script setup lang="ts">
import { featureComponent } from '#platform/resourcePage'
import { boxLabel } from '../../../../core/src/calc/boxFilter'
import Dialog from '#platform/Dialog.vue'
import { t as translateUi } from '../../../../core/src/ui/i18n';
import ProgressDialog from '../../generated/components/shared/ProgressDialog.vue';
import { hasShiny } from '../../../../core/src/calc/raeImage';
import SpeciesSheet from '../../generated/components/shared/SpeciesSheet.vue';
import PokemonPreview from '../../generated/components/pokemon/PokemonPreview.vue';
import ShinyMark from '../../generated/components/shared/ShinyMark.vue';
import MemberEditor from '../../generated/components/team/MemberEditor.vue';
import OcrCompletionDialog from '../../generated/components/pokemon/OcrCompletionDialog.vue';
import BoxRecruitment from '../../generated/components/pokemon/BoxRecruitment.vue';
import BoxIndividualDetail from '../../generated/components/pokemon/BoxIndividualDetail.vue'
import BoxToolbar from '../../generated/components/pokemon/BoxToolbar.vue'
import BoxCompactTile from '../../generated/components/pokemon/BoxCompactTile.vue'
import { computed, shallowRef, watch } from 'vue'
import { pokeCatalogById } from '../../../../core/src/calc/data'
import PokemonSpecialtyMark from '../../generated/components/shared/PokemonSpecialtyMark.vue'
import { useContainerWidth } from '#platform/containerWidth'
import { useBoxWindow } from '../../../../core/src/composables/useBoxWindow'
import { useDataPaneLayout } from '../../../../core/src/composables/useDataPaneLayout'
import { useBoxPane } from '../../../../core/src/composables/useBoxPane'
import WxInput from '../../components/WxInput.vue'

const BoxTrainingPreview = featureComponent(() => import(/* webpackChunkName: "feature-pokemon/BoxTrainingPreview" */ '../../generated/components/pokemon/BoxTrainingPreview.vue'))
const BoxOverview = featureComponent(() => import(/* webpackChunkName: "feature-pokemon/BoxOverview" */ '../../generated/components/pokemon/BoxOverview.vue'))

const {
  ocrBusy,
  ocrProgress,
  overviewOpen,
  closeOverview,
  completeFromOverview,
  openOverview,
  picking,
  pickShots,
  browser, filtered, view, current, detailOpen, showDetail, closeDetail, compareIndividual,
  box,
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
const actionsOpen = shallowRef(false)
const windowId = browseMainId + '-window'
const resetKey = computed(() => JSON.stringify([browser.filters, browser.sort, browser.favoritesOnly, overviewOpen.value]))
const { revision, rowStyle, scrollStyle, rows, before, after, scroll, collapsed } =
  useBoxWindow(filtered, view, browseWidth, resetKey, windowId)
watch([width, wide, view, overviewOpen, () => filtered.value.length > 0], () => { void refreshBrowseWidth() }, { flush: 'post' })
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
  <view v-else :id="containerId" class="stack box-pane" :inert="ocrBusy">
    <BoxToolbar :browser="browser" :collapsed="collapsed" :importing="ocrBusy" @add="picking = true" @import-shots="pickShots" @more="actionsOpen = !actionsOpen" />
    <BoxRecruitment :recent-import-uids="recentImportUids" :collapse-actions="!actionsOpen">
      <button class="btn ghost" type="button" @click="openOverview">{{ translateUi('Box 概览') }}</button>
      <BoxTrainingPreview v-if="actionsOpen" />
    </BoxRecruitment>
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
    <div v-else-if="browser.favoritesOnly && !browser.collection.length" class="card stack">
      <p class="muted">{{ translateUi('暂无收藏。在 Box 中点「多选」，勾选宝可梦后点「收藏」。') }}</p>
      <button class="btn ghost" type="button" @click="browser.favoritesOnly = false">{{ translateUi('返回 Box') }}</button>
    </div>
    <div v-else-if="!filtered.length" class="card stack">
      <p class="muted">{{ translateUi(browser.favoritesOnly ? '收藏中没有符合条件的宝可梦' : '暂无满足条件的宝可梦') }}</p>
      <button v-if="browser.active || browser.filters.text" class="btn ghost" type="button" @click="browser.clear()">
        {{ translateUi('清除筛选') }}
      </button>
    </div>
    <div v-if="filtered.length" class="box-browse" :class="{ 'v6-responsive-split': wide }" :style="layoutStyle">
      <div :id="browseMainId" class="v6-pane-main v6-section-stack box-browse-main">
        <scroll-view :id="windowId" :key="revision" class="box-window" :scroll-y="true" :style="scrollStyle" @scroll="scroll">
          <div :style="{ height: before }" aria-hidden="true"></div>
          <div v-for="row in rows" :key="row.index" class="box-window-row">
            <div v-if="view !== 'detail'" class="box-compact-grid" :style="rowStyle">
              <BoxCompactTile v-for="pokemon in row.members" :key="pokemon.uid" :pokemon="pokemon" :list="view === 'list'" :favorite="browser.favorites.has(pokemon.uid)" :multi="browser.multi" :active="browser.multi ? browser.checked.has(pokemon.uid) : current?.uid === pokemon.uid && detailOpen" @pick="showDetail(pokemon.uid)" />
            </div>
            <div v-else class="box-detail-grid" :style="rowStyle">
              <section v-for="pokemon in row.members" :key="pokemon.uid" class="card box-detail-tile">
                <button type="button" class="box-detail-select" :class="{ on: browser.multi ? browser.checked.has(pokemon.uid) : detailOpen && current?.uid === pokemon.uid }" @click="showDetail(pokemon.uid)">
                  <PokemonSpecialtyMark :specialty="pokeCatalogById(pokemon.pokeId)?.specialty" show-label />
                  <PokemonPreview :pokemon="pokemon" />
                </button>
                <div v-if="!browser.multi" class="v6-toolbar">
                  <button v-if="boxPendingFields(pokemon).length" class="btn ghost" type="button" @click="resumeCompletion(pokemon)">{{ translateUi('补全') }}</button>
                  <button class="btn ghost" type="button" @click="openEdit(pokemon)">{{ translateUi('编辑') }}</button>
                  <button class="btn ghost" type="button" @click="removePokemon(pokemon.uid)">{{ translateUi('删除') }}</button>
                </div>
              </section>
            </div>
          </div>
          <div :style="{ height: after }" aria-hidden="true"></div>
        </scroll-view>
      </div>
      <section v-if="wide && browser.multi" class="card v6-pane-detail v6-section-stack box-current">
        <h3>{{ translateUi('已选中') }} · {{ browser.selected.length }}</h3>
        <div class="checked-list" :style="scrollStyle">
          <button v-for="p in browser.selected" :key="p.uid" type="button" class="data-row" @click="browser.toggle(p.uid)">
            {{ boxLabel(p) }} · Lv.{{ p.level }} · {{ translateUi('移除') }}
          </button>
        </div>
      </section>
      <section v-else-if="wide" class="card v6-pane-detail v6-section-stack box-current">
        <h3>{{ translateUi('当前个体') }}</h3>
        <scroll-view :key="current?.uid || 'empty'" class="box-window" :scroll-y="true" :style="scrollStyle">
          <BoxIndividualDetail v-if="current && detailOpen" :pokemon="current" @edit="current && (closeDetail(), openEdit(current))" @compare="current && compareIndividual(current.uid)" @complete="current && (closeDetail(), resumeCompletion(current))" @remove="current && removePokemon(current.uid)" />
          <p v-else class="muted">{{ translateUi('选择宝可梦查看详情') }}</p>
        </scroll-view>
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
        ><WxInput
          v-model="editing.name"
          :placeholder="translateUi('留空则显示宝可梦名')" />
      </div>
      <label v-if="hasShiny(editing.pokeId)" class="row"
        ><WxInput v-model="editing.shiny" type="checkbox" />
        {{ translateUi('闪光') }}<ShinyMark v-if="editing.shiny"
      /></label>
      <label class="row"
        ><WxInput v-model="editing.napping" type="checkbox" />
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
  </view>
</template>

<style>
  .box-window { width: 100%; min-width: 0;  }
  .box-window-row { padding-bottom: 10px; box-sizing: border-box; }
  .box-pane { gap: 8px; }
  .box-pane, .box-browse, .box-compact-grid, .box-detail-grid { width: 100%; max-width: 100%; min-width: 0; box-sizing: border-box; }
  .box-browse-main { min-width: 0; width: 100%; max-width: 100%; box-sizing: border-box; }
  .box-compact-grid { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 8px; min-width: 0; }
  .box-pending-card { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; text-align: left; gap: 10px; width: 100%; box-sizing: border-box; }
  .box-pending-card .muted { min-width: 0; max-width: 100%; overflow-wrap: anywhere; }
  .box-pending-card .btn { flex: 0 0 auto; max-width: 100%; }
  .box-detail-grid { display: grid; grid-template-columns: minmax(0,1fr); gap: 14px; align-items: stretch; }
  .box-detail-tile { width: 100%; max-width: 100%; min-width: 0; box-sizing: border-box; display: flex; gap: 8px; flex-direction: column; }
  .box-detail-select { border: 1px solid transparent; border-radius: 8px; padding: 4px; min-width: 0; color: var(--text); text-align: left; background: transparent; width: 100%; }
  .box-detail-select.on { border-color: var(--sage); }
  .box-current { align-self: start; min-width: 0; }
  .checked-list { overflow-y: auto; }
  .box-current h3 { margin: 0; }
  .box-editor-fields { min-width: 0; }
</style>
