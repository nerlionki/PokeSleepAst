<script setup lang="ts">
import RangeSlider from '#platform/RangeSlider.vue'
import { gameText, t as translateUi } from '../../ui/i18n'
import { INPUT_RANGES } from '../../calc/inputRanges'
import { AREA_BONUS_MAX, AREA_BONUS_MAX_PERCENT } from '../../calc/areaBonus'
import { ISLANDS, type PokeRow } from '../../calc/data'
import { formatDp, islandBands, islandUnlock, islandBerrySelection, RANDOM_BERRY_DESCRIPTION, RANDOM_BERRY_COUNT } from '../../calc/islandMeta'
import { useSettingsStore } from '../../stores/settings'
import type { IslandId } from '../../types'
import BerryIcon from '../shared/BerryIcon.vue'
import PokeSprite from '../shared/PokeSprite.vue'

const INPUT_LIMITS = INPUT_RANGES.IslandPane
defineProps<{
  i: (typeof ISLANDS)[number]
  view: 'band' | 'spread'
  groups: [string, PokeRow[]][]
  folded: Set<string>
  showTitle?: boolean
}>()
const emit = defineEmits<{ 'update:view': [view: 'band' | 'spread']; 'toggle-sleep': [sleep: string] }>()
const store = useSettingsStore()
</script>

<template>
  <div class="stack">
    <h3 v-if="showTitle">{{ gameText(i.name) }}</h3>
        <label
          class="field"
          data-swipe-ignore
          @touchstart.stop
          @touchend.stop
          @touchcancel.stop
        >
          <span
            >{{ translateUi('营地加成') }}
            {{ Math.round(store.islandBonus(i.id as IslandId) * 100)
            }}{{ translateUi('%（上限') }} {{ AREA_BONUS_MAX_PERCENT }}%）{{
              store.settings.island === i.id
                ? ' ' + translateUi('· 当前营地')
                : ''
            }}</span
          >
          <RangeSlider
            :min="INPUT_LIMITS.store_islandBonus_i_id_as_IslandId.min"
            :max="AREA_BONUS_MAX"
            :step="INPUT_LIMITS.store_islandBonus_i_id_as_IslandId.step"
            :model-value="store.islandBonus(i.id as IslandId)"
            @change="
              store.setIslandBonus(
                i.id as IslandId,
                $event
              )
            "
          />
        </label>
        <p class="muted berry-inline">
          {{ translateUi(islandUnlock(i.id as IslandId)) }} ·
          {{ translateUi(islandBerrySelection(i.id)?.label ?? '喜好') }}
          <template v-if="i.berries.length">
            <span v-for="b in i.berries" :key="b" class="berry-name"
              ><BerryIcon :name="b" small />{{ gameText(b) }}</span
            >
          </template>
          <template v-else
            ><BerryIcon
              v-for="n in RANDOM_BERRY_COUNT"
              :key="`random-${n}`"
              name="随机喜好树果"
              random
              small
            />{{ translateUi(RANDOM_BERRY_DESCRIPTION) }}</template
          >
        </p>
        <p v-if="islandBerrySelection(i.id)?.detail" class="muted">
          {{ translateUi(islandBerrySelection(i.id)?.detail) }}
        </p>
        <div class="seg">
          <button
            type="button"
            :class="{ on: view === 'band' }"
            @click="emit('update:view', 'band')"
          >
            {{ translateUi('只数') }}
          </button>
          <button
            type="button"
            :class="{ on: view === 'spread' }"
            @click="emit('update:view', 'spread')"
          >
            {{ translateUi('分布') }}
          </button>
        </div>
        <div>
          <template v-if="view === 'band'">
            <p v-for="b in islandBands(i.id as IslandId)" :key="b.count">
              {{ b.count }} {{ translateUi('只 · 卡比兽能量') }}
              {{ formatDp(b.min)
              }}{{
                b.max == null
                  ? ' ' + translateUi('及以上')
                  : ` – ${formatDp(b.max)}`
              }}
            </p>
          </template>
          <template v-else>
            <section
              v-for="[sleep, list] in groups"
              :key="sleep"
              class="sleep-group"
            >
              <h3>
                <button
                  type="button"
                  class="sleep-group-head"
                  :aria-expanded="!folded.has(sleep)"
                  @click="emit('toggle-sleep', sleep)"
                >
                  <span>{{ gameText(sleep) }} · {{ list.length }}</span>
                  <span class="data-row-chev">{{
                    folded.has(sleep) ? '›' : '⌃'
                  }}</span>
                </button>
              </h3>
              <div v-if="!folded.has(sleep)" class="poke-wall poke-wall-auto">
                <div v-for="p in list" :key="p.id" class="poke-wall-cell">
                  <PokeSprite :id="p.id" :name="p.name" />
                  <span>{{ gameText(p.name) }}</span>
                </div>
              </div>
            </section>
          </template>
        </div>
      </div>
</template>
