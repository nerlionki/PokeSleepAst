<script setup lang="ts">
import { computed } from 'vue'
import { itemById, itemImage } from '../../calc/items'
import { textHit } from '../../calc/text'
import meta from '../../data/meta.resource'
import { gameText, t } from '../../ui/i18n'
import FallbackImage from '../shared/FallbackImage.vue'

const props = defineProps<{ q: string }>()
// Snapshots published before this catalog was added have no mileage data.
const catalog = meta.friendshipMiles
const exampleFriendshipPoints = 3
const exampleFriendshipCap = 5
const exampleBiscuitId = 10
const exampleBiscuitPoints = catalog?.biscuits.find(row => row.itemId === exampleBiscuitId)?.miles ?? 3
const exampleBiscuit = computed(() => itemDetails(exampleBiscuitId))
const hitHeartPositions = {
  big: ['1 / 1', '1 / 3', '2 / 2'],
  mega: ['1 / 1', '1 / 2', '1 / 3', '2 / 1', '2 / 2', '2 / 3', '3 / 1', '3 / 3'],
} as const

function itemDetails(id: number | null) {
  if (id === null) return { name: t('奖励钻石'), icon: '' }
  const item = itemById(id)
  return item ? { name: gameText(item.name), icon: itemImage(item) } : { name: '？', icon: '' }
}

interface MileageSection {
  id: string
  title: string
  rows?: { key: number; miles: number; name: string; icon: string }[]
  notes: string[]
  rules?: {
    label: string
    detail: string
    example?: { hit: keyof typeof hitHeartPositions; miles: number; description: string }
  }[]
}

const sections = computed<MileageSection[]>(() => {
  if (!catalog) return []
  const { standardLaps: laps, bonusReward: bonus, hitMultiplier: multiplier, reset } = catalog
  const exampleBigHitMiles = exampleBiscuitPoints * multiplier
  const exampleMegaHitMiles = exampleFriendshipCap + exampleBigHitMiles
  const lap = laps + 1
  const miles = catalog.rewards.at(-1)!.miles
  const reward = (row: (typeof catalog.rewards)[number]) => {
    const { name, icon } = itemDetails(row.itemId)
    return { key: row.miles, miles: row.miles, name: `${name} ×${row.quantity}`, icon }
  }
  return [
    {
      id: 'rewards',
      title: t('第 1–{laps} 轮 · 每轮 {miles} 哩程', { laps, miles }),
      rows: catalog.rewards.map(reward),
      notes: [t('第 {lap} 轮起，每累计 {miles} 哩程可获得 {reward}。', {
        lap, miles: bonus.miles, reward: reward(bonus).name,
      })],
    },
    {
      id: 'earning',
      title: t('1 点友情 = 1 哩程'),
      rows: catalog.biscuits.map(row => ({ key: row.itemId, miles: row.miles, ...itemDetails(row.itemId) })),
      notes: [],
      rules: [
        {
          label: t('触发漂亮成功'),
          detail: t('沙布蕾点数 ×{multiplier}', { multiplier }),
          example: {
            hit: 'big',
            miles: exampleBigHitMiles,
            description: t('按沙布蕾基础友情点数的 {multiplier} 倍累计哩程。例如，沙布蕾 +{points} 点时，累计 {points} × {multiplier} = {miles} 哩程。', {
              multiplier, points: exampleBiscuitPoints, miles: exampleBigHitMiles,
            }),
          },
        },
        {
          label: t('超级成功'),
          detail: t('沙布蕾点数 ×{multiplier} ＋ 宝可梦友情点数上限', { multiplier }),
          example: {
            hit: 'mega',
            miles: exampleMegaHitMiles,
            description: t('按宝可梦的友情点数上限加上沙布蕾基础友情点数的 {multiplier} 倍累计哩程。例如，友情点数上限为 {cap}、沙布蕾 +{points} 点时，累计 {cap} + {points} × {multiplier} = {miles} 哩程。', {
              multiplier, cap: exampleFriendshipCap, points: exampleBiscuitPoints, miles: exampleMegaHitMiles,
            }),
          },
        },
        { label: t('点数溢出'), detail: t('超出的点数全部计入') },
        { label: t('活动加点'), detail: t('新月日特别提升宝可梦的 +3 全计入，活动直接补满则按上限计') },
      ],
    },
    {
      id: 'reset',
      title: t('年度重置与继承'),
      notes: [
        t('每年 {month} 月第一个星期一 {time} 重置至第 1 轮。首次重置时间为 {date} {time}（当地时间）。', {
          month: reset.month, date: reset.firstDate, time: reset.time,
        }),
        t('重置时若仍在前 {laps} 轮，当轮进度与已领取的奖励会继承至第 1 轮。', { laps }),
        t('重置时若已到第 {lap} 轮，累积的奖励友好哩程会在再次到达第 {lap} 轮时继承。', { lap }),
      ],
    },
  ]
})

const visibleSections = computed(() => {
  const query = props.q.trim()
  if (!query || textHit(t('友好哩程'), query) || textHit('友好哩程 友好里程', query)) return sections.value
  return sections.value.filter(section => textHit([
    section.title,
    section.id === 'earning' ? t('哩程的累积方式') : '',
    ...section.notes,
    ...(section.rules?.map(rule => `${rule.label} ${rule.detail} ${rule.example?.description ?? ''}`) ?? []),
    ...(section.rows?.map(row => `${row.name} ${t('{miles} 哩程', { miles: row.miles })}`) ?? []),
  ].join(' '), query))
})
</script>

<template>
  <div class="v6-section-stack mileage-pane">
    <p v-if="!catalog" class="muted">{{ t('当前资料版本暂无友好哩程资料。') }}</p>
    <p v-else-if="!visibleSections.length" class="muted">{{ t('没有匹配的友好哩程资料。') }}</p>
    <section v-for="section in visibleSections" :key="section.id" class="card stack mileage-section">
      <h3>{{ section.title }}</h3>
      <div v-if="section.id === 'earning'" class="mileage-biscuits">
        <div v-for="row in section.rows" :key="row.key" class="mileage-biscuit">
          <FallbackImage :src="row.icon" :alt="row.name" class="mileage-icon" />
          <strong :aria-label="t('+{miles} 哩程', { miles: row.miles })">+{{ row.miles }}</strong>
        </div>
      </div>
      <div v-else-if="section.rows" class="mileage-list">
        <div v-for="row in section.rows" :key="row.key" class="mileage-row">
          <span>{{ t('{miles} 哩程', { miles: row.miles }) }}</span>
          <div class="mileage-item">
            <FallbackImage v-if="row.icon" :src="row.icon" alt="" class="mileage-icon">
              <template #fallback><span class="mileage-icon" aria-hidden="true" /></template>
            </FallbackImage>
            <strong>{{ row.name }}</strong>
          </div>
        </div>
      </div>
      <div v-if="section.rules" class="mileage-rules">
        <div v-for="rule in section.rules" :key="rule.label" class="mileage-rule" :class="{ 'mileage-rule-with-example': rule.example }">
          <div class="mileage-rule-title">
            <strong>{{ rule.label }}</strong>
            <div v-if="rule.example" class="mileage-hit-icon" :class="{ 'mileage-hit-icon-mega': rule.example.hit === 'mega' }" aria-hidden="true">
              <div
                v-for="position in hitHeartPositions[rule.example.hit]"
                :key="position"
                class="mileage-hit-heart"
                :class="{ 'mileage-hit-heart-center': rule.example.hit === 'mega' && position === '2 / 2' }"
                :style="{ gridArea: position }"
              ></div>
            </div>
          </div>
          <span class="mileage-rule-detail">{{ rule.detail }}</span>
          <div v-if="rule.example" class="mileage-example" role="img" :aria-label="rule.example.description">
            <div class="mileage-example-friendship">
              <span class="mileage-example-ratio">{{ exampleFriendshipPoints }}/{{ exampleFriendshipCap }}</span>
              <div class="mileage-example-meter">
                <span v-for="point in exampleFriendshipCap" :key="point" class="mileage-example-segment" :class="{ filled: point <= exampleFriendshipPoints }"></span>
              </div>
            </div>
            <span class="mileage-example-plus">+</span>
            <div class="mileage-example-biscuit">
              <FallbackImage :src="exampleBiscuit.icon" :alt="exampleBiscuit.name" class="mileage-example-icon">
                <template #fallback><span class="mileage-example-biscuit-name">{{ exampleBiscuit.name }}</span></template>
              </FallbackImage>
              <strong>+{{ exampleBiscuitPoints }}</strong>
            </div>
            <div class="mileage-example-outcome">
              <span class="mileage-example-arrow"></span>
              <strong class="mileage-example-result">{{ t('+{miles} 哩程', { miles: rule.example.miles }) }}</strong>
            </div>
          </div>
        </div>
      </div>
      <p v-for="note in section.notes" :key="note">{{ note }}</p>
    </section>
  </div>
</template>

<style scoped>
.mileage-pane, .mileage-section, .mileage-list { min-width: 0; max-width: 100%; overflow-wrap: anywhere; }
.mileage-section h3,
.mileage-section p {
  margin: 0;
}
.mileage-section p {
  line-height: 1.55;
}
.mileage-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
  align-items: center;
  gap: 8px 12px;
  min-width: 0;
  padding: 8px 0;
  min-height: 38px;
  font-variant-numeric: tabular-nums;
}
.mileage-row + .mileage-row {
  border-top: 1px solid var(--line);
}
.mileage-item {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  overflow-wrap: anywhere;
}
.mileage-item strong { min-width: 0; overflow-wrap: anywhere; }
.mileage-icon {
  flex: 0 0 26px;
  width: 26px;
  height: 26px;
  object-fit: contain;
}
.mileage-biscuits {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-start;
  gap: 8px;
}
.mileage-biscuit {
  display: flex;
  flex: 1 1 132px;
  min-width: 0;
  align-items: center;
  justify-content: center;
  gap: 6px;
  overflow-wrap: anywhere;
}
.mileage-biscuit strong {
  font-variant-numeric: tabular-nums;
}
.mileage-rules {
  --mileage-friendship-filled: #fa697a;
  --mileage-friendship-unfilled: #d9d9d7;
  --mileage-hit-heart: #f57490;
  display: grid;
  gap: 4px;
  padding: 8px 10px;
  border: 1px solid var(--line);
  border-radius: 8px;
}
.mileage-rule {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  column-gap: 8px;
  row-gap: 2px;
}
.mileage-rule-detail {
  flex: 1 1 8rem;
  min-width: 0;
  overflow-wrap: anywhere;
  line-height: 1.4;
}
.mileage-rule-title {
  display: flex;
  align-items: center;
  gap: 8px;
}
.mileage-hit-icon {
  display: inline-grid;
  flex: none;
  grid-template-columns: repeat(3, 1fr);
  grid-template-rows: repeat(2, 1fr);
  place-items: center;
  width: 27px;
  height: 19px;
  color: var(--mileage-hit-heart);
}
.mileage-hit-icon-mega {
  grid-template-rows: repeat(3, 1fr);
  width: 34px;
  height: 29px;
}
.mileage-hit-heart {
  position: relative;
  width: 6px;
  height: 6px;
  background: currentColor;
  transform: translateY(1px) rotate(-45deg);
}
.mileage-hit-heart::before,
.mileage-hit-heart::after {
  position: absolute;
  width: 100%;
  height: 100%;
  border-radius: 50%;
  background: currentColor;
  content: '';
}
.mileage-hit-heart::before {
  top: -50%;
  left: 0;
}
.mileage-hit-heart::after {
  top: 0;
  left: 50%;
}
.mileage-hit-icon-mega .mileage-hit-heart {
  width: 4px;
  height: 4px;
}
.mileage-hit-icon-mega .mileage-hit-heart-center {
  width: 11px;
  height: 11px;
}
.mileage-rule-with-example {
  display: grid;
  gap: 4px;
  padding: 6px 0 10px;
  border-bottom: 1px solid var(--line);
}
.mileage-example {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  width: 100%;
  max-width: 360px;
  min-height: 48px;
  padding: 6px 8px;
  box-sizing: border-box;
  border-radius: 8px;
  background: var(--ink);
  font-variant-numeric: tabular-nums;
}
.mileage-example-friendship {
  display: grid;
  flex: 1 1 64px;
  min-width: 28px;
  gap: 4px;
}
.mileage-example-ratio {
  font-size: 0.8125em;
  font-weight: 700;
  line-height: 1;
}
.mileage-example-meter {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 2px;
}
.mileage-example-segment {
  height: 5px;
  border-radius: 2px;
  background: var(--mileage-friendship-unfilled);
}
.mileage-example-segment.filled {
  background: var(--mileage-friendship-filled);
}
.mileage-example-plus,
.mileage-example-arrow {
  color: var(--sage);
}
.mileage-example-plus {
  font-size: 1.125em;
  font-weight: 700;
}
.mileage-example-biscuit {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 0.875em;
}
.mileage-example-icon {
  width: 32px;
  height: 32px;
  object-fit: contain;
}
.mileage-example-biscuit-name {
  max-width: 54px;
  overflow-wrap: anywhere;
  line-height: 1.2;
}
.mileage-example-outcome { display: flex; flex: 0 1 auto; min-width: 0; align-items: center; gap: 6px; }
.mileage-example-arrow {
  position: relative;
  width: 16px;
  flex: none;
  border-top: 2px solid currentColor;
}
.mileage-example-arrow::after {
  position: absolute;
  top: -4px;
  right: 0;
  width: 5px;
  height: 5px;
  border-top: 2px solid currentColor;
  border-right: 2px solid currentColor;
  transform: rotate(45deg);
  content: '';
}
.mileage-example-result {
  color: var(--rose);
  min-width: 0;
  overflow-wrap: anywhere;
}
</style>
