<script setup lang="ts">
import { t as translateUi, gameText, language } from '../../ui/i18n'
import { computed } from 'vue'
import { BERRIES } from '../../calc/data'
import { berryEnergySnaps, berryEnergyTable } from '../../calc/berry'
import { fixedBerryProducers, productionRibbonHours } from '../../calc/precomputedProduction'
import { POKEMON_LEVEL_MAX } from '../../calc/xp'
import BerryIcon from '../shared/BerryIcon.vue'
import PokeSprite from '../shared/PokeSprite.vue'
const props = defineProps<{ current: (typeof BERRIES)[number]; tab: 'energy' | 'production'; showTitle?: boolean }>()
const emit = defineEmits<{ 'update:tab': [tab: 'energy' | 'production'] }>()
const producers = computed(() => fixedBerryProducers(props.current.name))
  const amount = (value: number) => value.toFixed(2);
  const conditions: Record<string, string> = {
    full: '全时满包',
    normal: '一般',
    unlimited: '无持有上限'
  };
  function rankingTitle(
    name: string,
    condition: string | undefined,
    mode: string | undefined
  ) {
    const label = translateUi(condition ?? conditions[mode ?? ''] ?? '一般');
    const title = gameText(name);
    return language.value === 'en'
      ? `${title} (${label})`
      : `${title}（${label}）`;
  }
</script>

<template>
  <div class="stack">
    <h3 v-if="showTitle">{{ gameText(current.name) }}</h3>
        <div class="row">
          <BerryIcon :name="current.name" large />
          <div>
            <strong>{{ gameText(current.type) }}</strong>
            <p class="muted">
              {{
                tab === 'energy'
                  ? translateUi('1–{arg1} 级树果能量', {
                      arg1: String(POKEMON_LEVEL_MAX)
                    })
                  : translateUi('每日树果总产量')
              }}
            </p>
          </div>
        </div>
        <div
          class="berry-detail-tabs"
          role="tablist"
          :aria-label="translateUi('树果详情')"
        >
          <button
            type="button"
            role="tab"
            :aria-selected="tab === 'energy'"
            :class="{ on: tab === 'energy' }"
            @click="emit('update:tab', 'energy')"
          >
            {{ translateUi('树果能量') }}
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="tab === 'production'"
            :class="{ on: tab === 'production' }"
            @click="emit('update:tab', 'production')"
          >
            {{ translateUi('产量 Top 5') }}
          </button>
        </div>
        <template v-if="tab === 'energy'">
          <p class="berry-snaps">
            <span v-for="s in berryEnergySnaps(current.name)" :key="s.level"
              >Lv{{ s.level }} {{ s.energy }}</span
            >
          </p>
          <div class="energy-table">
            <div
              v-for="row in berryEnergyTable(current.name)"
              :key="row.level"
              class="energy-row"
            >
              <span>Lv{{ row.level }}</span>
              <strong>{{ row.energy }}</strong>
            </div>
          </div>
        </template>
        <div v-else class="berry-production">
          <div
            v-for="(p, index) in producers"
            :key="`${p.id}-${p.mode}`"
            class="berry-producer"
          >
            <span class="berry-producer-rank">{{ index + 1 }}</span>
            <PokeSprite
              :id="p.id"
              :name="p.name"
              :ribbon-hours="productionRibbonHours(p.id, p.mode)"
            />
            <div class="berry-producer-info">
              <strong>{{ rankingTitle(p.name, p.condition, p.mode) }}</strong>
            </div>
            <div class="berry-producer-output">
              <strong
                >{{ amount(p.total)
                }}<span> {{ translateUi('颗/日') }}</span></strong
              >
              <span
                v-if="p.skill != null && p.skill > 0"
                class="berry-skill-yield"
                >{{ translateUi('其中技能') }} {{ amount(p.skill) }}
                {{ translateUi('颗/日') }}</span
              >
            </div>
          </div>
          <p v-if="!producers.length" class="muted">
            {{ translateUi('暂无产出这种树果的宝可梦。') }}
          </p>
        </div>
      </div>
</template>
<style scoped>
  .berry-detail-tabs {
    display: flex;
    border-bottom: 1px solid var(--line);
  }
  .berry-detail-tabs button {
    flex: 1;
    border: 0;
    border-bottom: 2px solid transparent;
    background: transparent;
    color: var(--muted);
    padding: 12px 8px;
    font: inherit;
  }
  .berry-detail-tabs button.on {
    border-bottom-color: var(--sage);
    color: var(--sage);
  }
  .berry-detail-tabs button:focus-visible {
    outline: 2px solid var(--sage);
    outline-offset: -2px;
  }
  .berry-producer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
    padding: 14px 0;
    border-bottom: 1px solid var(--line);
  }
  .berry-producer-rank {
    width: 16px;
    flex-shrink: 0;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .berry-producer-info {
    display: flex;
    flex: 1 1 88px;
    min-width: 0;
    overflow-wrap: anywhere;
    flex-direction: column;
    gap: 4px;
  }
  .berry-producer-output {
    min-width: 0;
    max-width: 100%;
    overflow-wrap: anywhere;
    display: flex;
    flex-direction: column;
    gap: 4px;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  .berry-producer-output strong {
    color: var(--sage);
    white-space: normal;
  }
  .berry-producer-output strong > span {
    font-size: var(--font-11);
    font-weight: 400;
  }
  .berry-skill-yield {
    font-size: var(--font-11);
    color: var(--muted);
  }
  @media (max-width: 360px) {
    .berry-producer {
      flex-wrap: wrap;
    }
    .berry-producer-output {
      margin-left: 26px;
      flex-basis: calc(100% - 26px);
      flex-direction: row;
      justify-content: space-between;
      align-items: baseline;
    }
  }
</style>
