<script setup lang="ts">
import { computed, shallowRef, toRefs } from 'vue'
import Dialog from '#platform/Dialog.vue'
import HorizontalStrip from '#platform/HorizontalStrip.vue'
import { gameText, t } from '../../ui/i18n'
import { SPECIALTY_IDS, SPECIALTY_LABELS } from '../../calc/pokemonCategories'
import { boxViews, boxSorts, type BoxBrowser, type BoxFilters } from '../../composables/useBoxBrowser'
import { toggleChoice } from '../../calc/multiChoice'
import PokemonSpecialtyMark from '../shared/PokemonSpecialtyMark.vue'
import BoxFilterSheet from './BoxFilterSheet.vue'
const props = defineProps<{ browser: BoxBrowser; collapsed: boolean }>()
const emit = defineEmits<{ add: []; more: [] }>()
const { filters, view, sort, favoritesOnly, multi, checked } = toRefs(props.browser)
const sheet = shallowRef<'filters' | 'sort'>()
const viewLabel = { grid: '宫格', list: '列表', detail: '详情' }
const sortLabel = computed(() => ({
  'level-desc': t('等级') + ' ↓', 'level-asc': t('等级') + ' ↑',
  recent: t('默认'), id: t('编号'), name: t('名称')
}))
function apply(value: BoxFilters) {
  filters.value = value
  sheet.value = undefined
}
</script>
<template>
  <div class="box-head">
    <div v-if="!collapsed" class="box-night">
      <div class="night-title">
        <strong>{{ favoritesOnly ? t('我的收藏') : t('我的 Box') }}</strong>
        <button type="button" class="heart-action box-tool-button" :aria-label="favoritesOnly ? t('返回 Box') : t('我的收藏')" :disabled="!browser.ready" @click="favoritesOnly = !favoritesOnly">
          <span v-if="favoritesOnly">←</span><span v-else class="glyph heart"></span>
        </button>
        <div class="night-tools">
          <button class="box-tool-button" type="button" :aria-label="t('新增宝可梦')" @click="emit('add')">＋</button>
          <button class="box-tool-button" type="button" :aria-label="t('更多操作')" @click="emit('more')">•••</button>
        </div>
      </div>
      <div class="night-stats">
        <span><b>{{ browser.collection.length }}</b> {{ t('只') }}</span>
        <span><b>{{ browser.speciesCount }}</b> {{ t('种') }}</span>
        <span><strong>✧</strong> {{ t('异色') }} <b>{{ browser.shinyCount }}</b> {{ t('只') }}</span>
      </div>
    </div>
    <div class="box-tools">
      <div class="search-box">
        <span class="glyph search"></span>
        <input class="box-query" v-model="filters.text" :placeholder="t('搜索名称、昵称、编号')" :aria-label="t('搜索昵称、中文、英文或图鉴编号')" />
      </div>
      <button type="button" class="filter-button box-tool-button" :class="{ chosen: browser.active }" :aria-label="t('筛选')" @click="sheet = 'filters'"><span class="glyph filter"></span></button>
      <div class="box-modes">
        <button class="box-tool-button" v-for="mode in boxViews" :key="mode" type="button" :class="{ chosen: view === mode }" :aria-label="t(viewLabel[mode])" :aria-pressed="view === mode" @click="view = mode"><span class="glyph" :class="mode"></span></button>
      </div>
    </div>
    <HorizontalStrip>
      <div class="box-pills">
        <button class="box-tool-button" type="button" :class="{ selected: !browser.active }" @click="browser.clear()">{{ t('全部') }}</button>
        <button class="box-tool-button" v-for="id in SPECIALTY_IDS" :key="id" type="button" :class="{ selected: filters.specialty.includes(id) }" @click="toggleChoice(filters.specialty, id, SPECIALTY_IDS)">
          <PokemonSpecialtyMark :specialty="id" />{{ gameText(SPECIALTY_LABELS[id]) }}
        </button>
        <button class="box-tool-button" type="button" :class="{ selected: filters.shiny }" @click="filters.shiny = !filters.shiny">{{ t('异色') }}</button>
      </div>
    </HorizontalStrip>
    <div class="box-order">
      <span role="status" :aria-label="browser.filtered.length + ' / ' + browser.collection.length + ' ' + t('只')">
        {{ browser.active ? browser.filtered.length + ' / ' + browser.collection.length + ' ' + t('只') : t('共 {count} 只', { count: String(browser.filtered.length) }) }}
      </span>
      <button class="box-tool-button" type="button" :aria-label="t('排序')" @click="sheet = 'sort'"><span class="glyph sort"></span>{{ sortLabel[sort] }} ﹀</button>
      <button class="box-tool-button" type="button" :class="{ choosing: multi }" @click="browser.toggleMulti()"><span class="glyph multi"></span>{{ t(multi ? '取消' : '多选') }}</button>
    </div>
    <div v-if="multi" class="batch-row">
      <b>{{ checked.size }} {{ t('只') }}</b>
      <button class="btn ghost" type="button" :disabled="!browser.ready || browser.saving || !checked.size" @click="browser.saveFavorites(true)">{{ t('收藏') }}</button>
      <button class="btn ghost" type="button" :disabled="!browser.ready || browser.saving || !checked.size" @click="browser.saveFavorites(false)">{{ t('取消收藏') }}</button>
      <button class="btn sage" type="button" :disabled="!browser.canCompare || browser.saving" @click="browser.compare()">{{ t('对比') }}</button>
      <span v-if="checked.size && !browser.canCompare" class="muted">{{ t('资料暂不完整，无法计算') }}</span>
    </div>
    <p v-if="browser.failed" class="amber">{{ t('本机收藏暂不可用') }}</p>
    <BoxFilterSheet v-if="sheet === 'filters'" :browser="browser" @close="sheet = undefined" @apply="apply" />
    <Dialog v-if="sheet === 'sort'" :title="t('排序')" @close="sheet = undefined">
      <button v-for="option in boxSorts" :key="option" class="data-row" type="button" @click="sort = option; sheet = undefined">{{ sortLabel[option] }} {{ sort === option ? '✓' : '' }}</button>
    </Dialog>
  </div>
</template>
<style scoped>
.box-head { display:flex; flex-direction:column; gap:9px; min-width:0; width:100%; }
.box-night { position:relative; padding:18px 16px; min-height:120px; box-sizing:border-box; border-radius:17px; border:1px solid #324962; background:linear-gradient(90deg,#142940 0%,rgba(19,40,62,.80) 38%,rgba(19,40,62,.1) 85%),url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAzNjAgMTIwIiBwcmVzZXJ2ZUFzcGVjdFJhdGlvPSJub25lIj48ZGVmcz48cmFkaWFsR3JhZGllbnQgaWQ9ImciPjxzdG9wIHN0b3AtY29sb3I9IiM4OGI3ZDEiLz48c3RvcCBvZmZzZXQ9IjEiIHN0b3AtY29sb3I9IiMxNTMyNTUiLz48L3JhZGlhbEdyYWRpZW50PjxsaW5lYXJHcmFkaWVudCBpZD0idyIgeDI9IjAiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjNTI5MWE2Ii8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjMTUyZjUwIi8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHBhdGggZmlsbD0iIzE1MzI1NSIgZD0iTTAgMGgzNjB2MTIwSDB6Ii8+PGNpcmNsZSBjeD0iMjg0IiBjeT0iMzQiIHI9IjcyIiBmaWxsPSJ1cmwoI2cpIi8+PHBhdGggZmlsbD0iI2ZmZWFiYSIgZD0iTTI4NyAyMGExNCAxNCAwIDEgMCA5IDIxQTEzIDEzIDAgMCAxIDI4NyAyMCIvPjxwYXRoIGZpbGw9IiNmZmYiIG9wYWNpdHk9Ii42OCIgZD0iTTAgMzFoLjh2LjhoLS44ek0yNjUgMTZoLjh2LjhoLS44ek0xMzUgMTJoLjh2LjhoLS44ek0zNTEgMzFoLjh2LjhoLS44ek0xOTEgMTVoLjh2LjhoLS44ek0zOSA0OWguOHYuOGgtLjh6TTMyNCAyN2guOHYuOGgtLjh6TTg4IDE1aC44di44aC0uOHpNNjggMTloLjh2LjhoLS44ek0zNyA0OGguOHYuOGgtLjh6TTE5MiA1MWguOHYuOGgtLjh6TTI2NSA1aC44di44aC0uOHpNMTk0IDhoLjh2LjhoLS44ek0zMTEgMjhoLjh2LjhoLS44ek0xNzAgMjdoLjh2LjhoLS44ek04NCAxaC44di44aC0uOHpNOCA2MGguOHYuOGgtLjh6TTMzMCA0N2guOHYuOGgtLjh6TTIwNSA0NmguOHYuOGgtLjh6TTIyNCAyMWguOHYuOGgtLjh6TTEzNSAxNmguOHYuOGgtLjh6TTEyNyAzOGguOHYuOGgtLjh6TTEzMSAzaC44di44aC0uOHpNMTkwIDloLjh2LjhoLS44ek0xNjMgMjBoLjh2LjhoLS44ek02OSA0aC44di44aC0uOHpNMzU1IDMzaC44di44aC0uOHpNMzIgNjBoLjh2LjhoLS44ek0xNTYgNDJoLjh2LjhoLS44ek02NyAzM2guOHYuOGgtLjh6TTM1OCAxMWguOHYuOGgtLjh6TTI0NiAyNGguOHYuOGgtLjh6TTE1OCA0NWguOHYuOGgtLjh6TTY0IDQ5aC44di44aC0uOHpNMjkwIDZoLjh2LjhoLS44ek0xMSA4aC44di44aC0uOHpNMjI5IDIzaC44di44aC0uOHpNOTAgMzBoLjh2LjhoLS44ek0xODggNmguOHYuOGgtLjh6TTM1NCAyMWguOHYuOGgtLjh6TTI3NyAxNmguOHYuOGgtLjh6TTI0MCA1NWguOHYuOGgtLjh6TTE2OCAyNmguOHYuOGgtLjh6TTMzMiAyOGguOHYuOGgtLjh6TTM1MiAxOWguOHYuOGgtLjh6TTI4NiA1MmguOHYuOGgtLjh6TTI2NyAzM2guOHYuOGgtLjh6TTI5OCAzMmguOHYuOGgtLjh6TTExMSAyMWguOHYuOGgtLjh6TTExMiAyN2guOHYuOGgtLjh6TTIwNCAzOWguOHYuOGgtLjh6TTIzIDI5aC44di44aC0uOHpNMTY0IDFoLjh2LjhoLS44ek0yNTIgMjNoLjh2LjhoLS44ek0xNjEgNTZoLjh2LjhoLS44ek00NSAyNmguOHYuOGgtLjh6TTEwNSAyNWguOHYuOGgtLjh6TTg4IDIyaC44di44aC0uOHpNMjU2IDU2aC44di44aC0uOHpNNiAyOWguOHYuOGgtLjh6TTI5NiAzMmguOHYuOGgtLjh6TTMxNiAxMGwxIDMgMiAxLTIgMS0xIDMtMS0zLTItMSAyLTF6TTMzMiAzNmwxIDIgMiAxLTIgMS0xIDItMS0yLTItMSAyLTF6Ii8+PHBhdGggZmlsbD0iIzQzNjg4YSIgZD0iTTEyNSA4MCAxOTYgNDYgMjIyIDY0IDI1NiA1MSAyODcgNjMgMzI5IDQwIDM2MCA2NVYxMDBIMTI1WiIvPjxwYXRoIGZpbGw9IiMyYzUwNzEiIGQ9Ik0xMDAgNzMgMTc2IDU4IDIwMSA2NSAyMTggNTIgMjc1IDc5IDMyNyA1MSAzNjAgNjRWOTlIMTAwWiIvPjxwYXRoIGZpbGw9IiMxZDQwNWUiIGQ9Ik0wIDY2IDE2NiA1MiAyNDEgNzIgMjczIDg4IDMyMCA3OSAzNjAgNTZWOTRIMFoiLz48cGF0aCBmaWxsPSJ1cmwoI3cpIiBkPSJNMCA4OEgzNjBWMTIwSDBaIi8+PHBhdGggc3Ryb2tlPSIjYjhlN2VmIiBvcGFjaXR5PSIuNDUiIHN0cm9rZS13aWR0aD0iLjYiIGQ9Ik0yNjcgOTFoMTFtNCAwaDltLTIzIDRoMjBtLTE1IDRoMTFtLTE3IDRoOW03IDBoMTBtLTMwIDRoMjRtLTE0IDRoMTNtLTE2IDNoNyIvPjxwYXRoIGZpbGw9IiMxMDI4M2UiIGQ9Ik0wIDY5UTE4OCA2NiAyNzIgMTIwSDBNMzYwIDkxUTMyNCA5NSAyOTkgMTIwSDM2ME0xMzcgODNsNSAtMjIgNSAzNnpNMTM4IDgzbDUgLTMwIDUgMzZ6TTE3NCA4OWw1IC0xNiA1IDM2ek0yMDIgOTdsNSAtMjEgNSAzNnpNMTU1IDg1bDUgLTIyIDUgMzZ6TTE2MyA4Nmw1IC0yNiA1IDM2ek0xNDggODRsNSAtMjAgNSAzNnpNMjU2IDEyMGw1IC0xOCA1IDM2ek0yMTEgMTAwbDUgLTI0IDUgMzZ6TTIyNyAxMDZsNSAtMTcgNSAzNnpNMTY5IDg4bDUgLTE4IDUgMzZ6TTE2MSA4Nmw1IC0xNyA1IDM2ek0yNTEgMTE4bDUgLTI5IDUgMzZ6TTIwMSA5Nmw1IC0yNCA1IDM2ek0xODcgOTJsNSAtMjEgNSAzNnpNMTYwIDg2bDUgLTIyIDUgMzZ6TTE3NiA4OWw1IC0yMyA1IDM2ek0xNjQgODdsNSAtMjEgNSAzNnpNMTM1IDgzbDUgLTI5IDUgMzZ6TTE3NiA4OWw1IC0xNCA1IDM2ek0xNjggODdsNSAtMjUgNSAzNnpNMTQ2IDg0bDUgLTMxIDUgMzZ6TTI0NSAxMTVsNSAtMzMgNSAzNnpNMjI5IDEwN2w1IC0xOSA1IDM2ek0xOTAgOTNsNSAtMTggNSAzNnpNMjM5IDExMmw1IC0zMCA1IDM2ek0yNTUgMTIwbDUgLTIxIDUgMzZ6TTIwNiA5OGw1IC0yNyA1IDM2ek0yNDIgMTEzbDUgLTE2IDUgMzZ6TTIxMyAxMDBsNSAtMzQgNSAzNnpNMjU0IDExOWw1IC0xNyA1IDM2ek0xNzEgODhsNSAtMTUgNSAzNnpNMTk0IDk0bDUgLTE3IDUgMzZ6TTE4OSA5M2w1IC0xNyA1IDM2ek0yMjkgMTA3bDUgLTE5IDUgMzZ6TTE1MCA4NGw1IC0yMSA1IDM2ek0yMjIgMTA0bDUgLTIyIDUgMzZ6TTI1MSAxMThsNSAtMjYgNSAzNnoiLz48L3N2Zz4=") center/100% 100% no-repeat; color:white; display:flex; flex-direction:column; justify-content:center; gap:10px; margin-bottom:4px; }
.night-title,.night-tools,.night-stats,.box-tools,.box-modes,.box-pills,.box-order,.batch-row,.search-box { display:flex; align-items:center; gap:6px; min-width:0; }
.box-head button.box-tool-button { background:none; padding:0; border:0; color:inherit; display:inline-flex; align-items:center; justify-content:center; margin:0; gap:4px; }
.night-title strong { font-size:var(--font-24,24px); font-weight:800; }
.night-title .heart-action { width:38px; height:38px; border:1px solid #53687e!important; border-radius:50%; }
.night-title .night-tools { position:absolute; bottom:6px; right:7px; border-radius:18px; background:rgba(8,16,24,.38); gap:0; }
.night-tools button { width:35px; height:35px; font-size:var(--font-14); }
.night-stats { flex-wrap:wrap; gap:7px; font-size:var(--font-12); padding-right:62px; }
.night-stats span + span { border-left:1px solid #415973; padding-left:10px; }
.night-stats b { font-size:var(--font-20,20px); }
@media(max-width: 370px) {
  .night-stats { gap:4px; }
  .night-stats b { font-size:var(--font-16); }
  .night-stats span + span { padding-left:4px; }
}
.night-stats strong { color:#ffdc87; }
.box-tools .search-box,.box-tools .filter-button,.box-modes { height:44px; background:var(--ink-2)!important; border:1px solid var(--line)!important; border-radius:12px; box-sizing:border-box; }
.search-box { padding:0 9px; flex:1; }
.box-tools .search-box .box-query { background:transparent; border:none; width:0; min-width:0; flex:1; padding:0; font-size:var(--font-13); }
.box-tools .filter-button { width:42px; flex:none; }
.box-modes { padding:3px; gap:0; }
.box-modes button { width:33px; height:36px; border-radius:8px; }
.box-tools .chosen { background:rgba(127,206,192,.15)!important; }
.chosen .glyph { filter:brightness(1.04) sepia(.4) saturate(1.8) hue-rotate(115deg); }
.box-head .box-pills { display:grid; grid-auto-flow:column; grid-auto-columns:1fr; width:max-content; min-width:100%; white-space:nowrap; gap:4px; }
.box-head .box-pills button { gap:2px; border-radius:30px; color:var(--muted)!important; font-size:var(--font-12); flex:none; padding:0 4px!important; height:37px; border:1px solid var(--line)!important; }
.box-pills button.selected { color:var(--ink)!important; background:var(--sage)!important; border-color:var(--sage)!important; font-weight:bold; }
.box-order { justify-content:flex-end; gap:16px; font-size:var(--font-13); min-height:36px; flex-wrap:wrap; }
.box-order > span { margin-right:auto; color:var(--muted); }
.box-order button { min-height:36px; }
.box-order button:last-child { color:var(--muted)!important; }
.box-order button.choosing { color:var(--sage)!important; }
.batch-row { flex-wrap:wrap; justify-content:space-between; font-size:var(--font-13); }
.batch-row .btn { padding:6px 10px; font-size:inherit; }
.glyph { display:inline-block; flex:none; width:18px; height:18px; background:center/contain no-repeat; }
.glyph.search { background-image:url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCI+PHBhdGggZD0iTTE3IDEwYTcgNyAwIDEgMS0xNCAwYTcgNyAwIDEgMSAxNCAwTTE1IDE1bDYgNiIgc3Ryb2tlPSIjOWJhZWJlIiBmaWxsPSJub25lIiBzdHJva2Utd2lkdGg9IjEuOCIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIiBzdHJva2UtbGluZWpvaW49InJvdW5kIi8+PC9zdmc+"); }
.glyph.filter { background-image:url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCI+PHBhdGggZD0iTTMgNGgxOGwtNyA4djZsLTQgM3YtOXoiIHN0cm9rZT0iI2VmZjZmZiIgZmlsbD0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIxLjgiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIvPjwvc3ZnPg=="); }
.glyph.grid { background-image:url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCI+PHBhdGggZD0iTTMgM2g3djdIM3pNMTQgM2g3djdoLTd6TTMgMTRoN3Y3SDN6TTE0IDE0aDd2N2gtN3oiIHN0cm9rZT0iIzliYWViZSIgZmlsbD0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIxLjgiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIvPjwvc3ZnPg=="); }
.glyph.list { background-image:url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCI+PHBhdGggZD0iTTMgNWgxbTUgMGgxMk0zIDEyaDFtNSAwaDEyTTMgMTloMW01IDBoMTIiIHN0cm9rZT0iIzliYWViZSIgZmlsbD0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIxLjgiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIvPjwvc3ZnPg=="); }
.glyph.detail { background-image:url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCI+PHBhdGggZD0iTTMgM2gxOHY3SDN6TTMgMTRoMTh2N0gzek03IDZ2MW0wIDEwdjEiIHN0cm9rZT0iIzliYWViZSIgZmlsbD0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIxLjgiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIvPjwvc3ZnPg=="); }
.glyph.heart { background-image:url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCI+PHBhdGggZD0iTTEyIDIxIDQgMTNDLTMgNiA2LTIgMTIgNiAxOC0yIDI3IDYgMjAgMTNaIiBzdHJva2U9IiNlZmY2ZmYiIGZpbGw9Im5vbmUiIHN0cm9rZS13aWR0aD0iMS44IiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiLz48L3N2Zz4="); }
.glyph.multi { background-image:url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCI+PHBhdGggZD0iTTIwIDEydjhINFY0aDEyTTkgMTBsNCA0IDgtMTAiIHN0cm9rZT0iIzliYWViZSIgZmlsbD0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIxLjgiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIvPjwvc3ZnPg=="); }
.glyph.sort { background-image:url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCI+PHBhdGggZD0iTTMgNmg5TTMgMTJoNk0zIDE4aDNNMTcgNHYxNmwtNC00bTQgNCA0LTQiIHN0cm9rZT0iIzliYWViZSIgZmlsbD0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIxLjgiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIvPjwvc3ZnPg=="); }
</style>
