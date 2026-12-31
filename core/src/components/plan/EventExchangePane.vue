<script setup lang="ts">
import { inputTarget, isChecked, type CheckboxEvent, type FormInputEvent } from '../../ui/formInput'
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { calculateExchangePlan, emptyExchangePlan, exchangeBundleOpensAt, exchangeBundles, exchangePlanTime, exchangeQuantity, exchangeResearchDays, exchangeRewards, isExchangeOpen, isNoCommunityGift, type ExchangePlan, type ExchangeShop } from '../../calc/eventExchange'
import type { ExchangeReward } from '../../resources/activityExchange'
import type { EventBundleCatalog } from '../../calc/eventBundles'
import { itemById } from '../../calc/itemCatalog'
import { useExchangePlans } from '../../stores/exchangePlans'
import { catalogText, gameText, t } from '../../ui/i18n'
import EventExchangeOffers from '../data/EventExchangeOffers.vue'
import ToggleField from '../shared/ToggleField.vue'
import { confirmRemoval } from '#platform/confirm'
import { showPreviewFeatures } from '#platform/dataSource'

const props = defineProps<{ shops: ExchangeShop[]; now: number; catalog: EventBundleCatalog | null }>()
const store = useExchangePlans()
const route = useRoute()
const selected = ref('')
const section = ref<'income' | 'spending'>('income')
if (showPreviewFeatures) watch(() => props.shops.find(row => row.event.id === route.query.exchangeEvent)?.key, key => {
  if (key) selected.value = key
}, { immediate: true })
const shop = computed(() => showPreviewFeatures
  ? props.shops.find(row => row.key === selected.value) ?? props.shops[0]
  : props.shops[0])
const shopKey = computed({ get: () => shop.value?.key ?? '', set: key => { if (showPreviewFeatures) selected.value = key } })
const plan = computed(() => shop.value && store.plans[shop.value.key] || emptyExchangePlan())
const preview = computed(() => !!shop.value && !isExchangeOpen(shop.value, props.now))
const planTime = computed(() => shop.value ? exchangePlanTime(shop.value, props.now) : props.now)
const bundles = computed(() => shop.value ? exchangeBundles(shop.value, props.catalog, planTime.value) : [])
const rewards = computed(() => shop.value ? exchangeRewards(shop.value, planTime.value) : [])
const noCommunityGifts = computed(() => rewards.value.flatMap(group =>
  group.rewards.filter(isNoCommunityGift).map(reward => ({ ...reward, week: group.week, opensAt: group.opensAt }))))
const otherGroups = computed(() => rewards.value.map(group => ({
  ...group, rewards: group.rewards.filter(reward => !isNoCommunityGift(reward)),
})).filter(group => group.rewards.length))
const hasOtherGifts = computed(() => otherGroups.value.some(group => group.kind === 'gift'))
const days = computed(() => shop.value ? exchangeResearchDays(shop.value, planTime.value) : 0)
const totals = computed(() => shop.value ? calculateExchangePlan(shop.value, plan.value, props.catalog, planTime.value) : undefined)
onMounted(() => { void store.hydrate() })

function currency(row: ExchangeShop) {
  return gameText(itemById(row.exchange.currencyItemId)?.name ?? String(row.exchange.currencyItemId))
}
function activityName(row: ExchangeShop) {
  return catalogText('活动标题', row.event.id, row.event.name)
}
function timestamp(value: string | undefined) {
  return value?.slice(0, 16).replace('T', ' ') ?? ''
}
function edit(change: (next: ExchangePlan) => void) {
  if (shop.value && store.ready) store.update(shop.value.key, change)
}
function field(name: 'owned' | 'researchDays' | 'researchPerDay' | 'communityPerDay', event: FormInputEvent, limit?: number) {
  const input = inputTarget(event)
  const value = exchangeQuantity(Number(input.value), limit)
  edit(next => { next[name] = value })
}
function toggleMinor(checked: boolean) {
  edit(next => { next.isMinor = checked })
}
function quantity(kind: 'offers' | 'bundles', id: string, value: number) {
  edit(next => { next[kind][id] = value })
}
function setBundle(id: string, limit: number, event: FormInputEvent) {
  const input = inputTarget(event)
  const value = exchangeQuantity(Number(input.value), limit)
  quantity('bundles', id, value)
}
function maxOffers() {
  const offers = shop.value?.exchange.offers ?? []
  edit(next => {
    for (const offer of offers) if (offer.id) next.offers[offer.id] = offer.limit
  })
}
function maxBundles() {
  edit(next => {
    for (const { bundle } of bundles.value) next.bundles[bundle.id] = bundle.purchaseLimit
  })
}
function updateGlobal(key: 'unlocked' | 'forecast' | 'claimed', event: FormInputEvent) {
  const amount = exchangeQuantity(Number(inputTarget(event).value))
  edit(next => { next.globalRewards = { ...next.globalRewards, [key]: amount } })
}
const globalFields = [
  { key: 'unlocked', label: '已解锁未领取' }, { key: 'forecast', label: '预测新增' }, { key: 'claimed', label: '已领取（已计入库存）' },
] as const
function toggleReward(reward: ExchangeReward, event: CheckboxEvent) {
  setRewards([reward], isChecked(event))
}
function setRewards(rewards: readonly ExchangeReward[], checked: boolean) {
  edit(next => {
    for (const reward of rewards) next.rewards[reward.id] = checked
  })
}
async function reset() {
  const key = shop.value?.key
  if (key && await confirmRemoval('确认重置此活动兑换计划？')) store.reset(key)
}
</script>

<template>
  <section v-if="shop && totals" class="v6-section-stack form-pane v6-layout-wide exchange-plan">
    <label v-if="showPreviewFeatures && shops.length > 1" class="field">
      <span>{{ t('选择兑换活动') }}</span>
      <select v-model="shopKey">
        <option v-for="row in shops" :key="row.key" :value="row.key">{{ activityName(row) }} · {{ currency(row) }}</option>
      </select>
    </label>
    <h3 v-else>{{ activityName(shop) }} · {{ currency(shop) }}</h3>
    <p v-if="preview" class="muted">{{ t('兑换预览按活动首日计算。') }}</p>
    <p v-if="shop.exchange.closesAt" class="muted">{{ t('兑换截止 {time}', { time: timestamp(shop.exchange.closesAt) }) }}</p>
    <p v-if="store.storageError" role="status">{{ t('兑换计划未能读取或保存') }}</p>
    <div v-if="store.ready" class="v6-section-stack">
      <div class="exchange-amount-row"><span>{{ t('预计剩余') }}</span><strong :class="{ amber: totals.remaining < 0 }">{{ totals.remaining }}</strong></div>
      <div class="seg">
        <button type="button" :class="{ on: section === 'income' }" :aria-pressed="section === 'income'"
          @click="section = 'income'">{{ t('收入') }}</button>
        <button type="button" :class="{ on: section === 'spending' }" :aria-pressed="section === 'spending'"
          @click="section = 'spending'">{{ t('支出') }}</button>
      </div>

      <div v-if="section === 'income'" class="v6-section-stack">
        <section class="card stack">
          <h3>{{ t('收入设置') }}</h3>
          <div class="exchange-amount-row">
            <label for="exchange-owned">{{ t('当前持有') }}</label>
            <div class="exchange-number-field"><input id="exchange-owned" :value="exchangeQuantity(plan.owned)" type="number" min="0" step="1" @input="field('owned', $event)"></div>
          </div>
          <template v-if="days">
            <div class="exchange-amount-row">
              <label for="exchange-research-days">{{ t('计划研究天数') }}</label>
              <div class="exchange-number-field"><input id="exchange-research-days" :value="exchangeQuantity(plan.researchDays, days)" type="number" min="0" :max="days" step="1" @input="field('researchDays', $event, days)"></div>
            </div>
            <div class="exchange-amount-row">
              <label for="exchange-sleep-per-day">{{ t('每日睡眠收入') }}</label>
              <div class="exchange-number-field"><input id="exchange-sleep-per-day" :value="plan.researchPerDay" type="number" min="0" step="1" @input="field('researchPerDay', $event)"></div>
            </div>
          </template>
          <ToggleField v-if="days || noCommunityGifts.length" label="是否未成年" :model-value="plan.isMinor === true" @update:model-value="toggleMinor" />
          <div v-if="!plan.isMinor && days" class="exchange-amount-row">
            <label for="exchange-community-per-day">{{ t('每日社群收入') }}</label>
            <div class="exchange-number-field"><input id="exchange-community-per-day" :value="plan.communityPerDay ?? 0" type="number" min="0" step="1" @input="field('communityPerDay', $event)"></div>
          </div>
          <div v-if="plan.isMinor && noCommunityGifts.length" class="stack exchange-entry">
            <div class="exchange-amount-row">
              <strong>{{ t('限定赠礼') }}</strong>
              <strong>+{{ totals.giftIncome }}</strong>
            </div>
            <div v-for="gift in noCommunityGifts" :key="gift.id" class="exchange-amount-row">
              <label class="exchange-reward-label">
                <input type="checkbox" :checked="!!plan.rewards[gift.id]" @change="toggleReward(gift, $event)">
                <span>{{ t('第 {week} 周赠礼', { week: gift.week }) }}
                  <span v-if="planTime < Date.parse(gift.opensAt)" class="muted">{{ t('{time} 开放', { time: timestamp(gift.opensAt) }) }}</span>
                </span>
              </label>
              <strong>+{{ gift.quantity }}</strong>
            </div>
          </div>
          <div class="exchange-amount-row"><span>{{ t('礼包收入') }}</span><strong>+{{ totals.bundleIncome }}</strong></div>
          <div v-if="otherGroups.length" class="exchange-amount-row"><span>{{ t(hasOtherGifts ? '任务与赠礼' : '任务奖励') }}</span><strong>+{{ totals.rewardIncome - totals.giftIncome }}</strong></div>
          <div class="exchange-amount-row"><span>{{ t('睡眠研究收入') }}</span><strong>+{{ totals.research }}</strong></div>
          <div v-if="!plan.isMinor" class="exchange-amount-row"><span>{{ t('社群研究收入') }}</span><strong>+{{ totals.communityResearch }}</strong></div>
        </section>

        <section v-if="shop.exchange.globalRewardSource" class="card stack">
          <h3>{{ t('全服奖励（手动记录）') }} · {{ currency(shop) }}</h3>
          <div v-for="field in globalFields" :key="field.key" class="exchange-amount-row">
            <label :for="'exchange-global-' + field.key">{{ t(field.label) }}</label>
            <div class="exchange-number-field">
              <input :id="'exchange-global-' + field.key" type="number" min="0" step="1"
                :value="plan.globalRewards?.[field.key] ?? 0" @input="updateGlobal(field.key, $event)">
            </div>
          </div>
        </section>

        <section v-if="bundles.length" class="card stack">
          <div class="exchange-toolbar">
            <h3>{{ t('活动礼包') }}</h3>
            <button type="button" class="btn ghost" @click="maxBundles">{{ t('全部 MAX') }}</button>
          </div>
          <p>{{ currency(shop) }} +{{ totals.bundleIncome }} · {{ t('钻石花费') }} {{ totals.diamonds }}</p>
          <div v-for="{ bundle, quantity: amount } in bundles" :key="bundle.id" class="exchange-amount-row exchange-entry">
            <div class="stack">
              <strong>{{ catalogText('活动礼包', bundle.id, bundle.name) }}</strong>
              <span class="muted">{{ t(bundle.price.unit) }} × {{ bundle.price.amount }} · {{ currency(shop) }} +{{ amount }} · {{ t('限购 {count} 次', { count: bundle.purchaseLimit }) }}</span>
              <span v-if="bundle.saleStartsAt && planTime < exchangeBundleOpensAt(bundle)" class="muted">{{ t('{time} 开放', { time: timestamp(bundle.saleStartsAt) }) }}</span>
            </div>
            <div class="row exchange-count-controls">
              <div class="exchange-number-field"><input type="number" min="0" :max="bundle.purchaseLimit" step="1"
                :aria-label="t('{item}的计划购买数量', { item: catalogText('活动礼包', bundle.id, bundle.name) })"
                :value="exchangeQuantity(plan.bundles[bundle.id], bundle.purchaseLimit)" @input="setBundle(bundle.id, bundle.purchaseLimit, $event)"></div>
              <button class="btn ghost" type="button" @click="quantity('bundles', bundle.id, bundle.purchaseLimit)">MAX</button>
            </div>
          </div>
        </section>

        <section v-if="otherGroups.length" class="card stack">
          <h3>{{ t(hasOtherGifts ? '任务与赠礼' : '任务奖励') }} · +{{ totals.rewardIncome - totals.giftIncome }}</h3>
          <div v-for="group in otherGroups" :key="group.id" class="stack exchange-entry">
            <div class="exchange-toolbar">
              <strong>{{ t(group.kind === 'mission' ? '第 {week} 周任务' : '第 {week} 周赠礼', { week: group.week }) }}</strong>
              <div class="row">
                <button type="button" class="btn ghost" @click="setRewards(group.rewards, true)">{{ t('全选') }}</button>
                <button type="button" class="btn ghost" @click="setRewards(group.rewards, false)">{{ t('取消全选') }}</button>
              </div>
            </div>
            <span v-if="planTime < Date.parse(group.opensAt)" class="muted">{{ t('{time} 开放', { time: timestamp(group.opensAt) }) }}</span>
            <div v-for="reward in group.rewards" :key="reward.id" class="exchange-amount-row">
              <div class="exchange-reward-label">
                <input type="checkbox" :aria-label="t(reward.label)" :checked="!!plan.rewards[reward.id]" @change="toggleReward(reward, $event)">
                <span>{{ t(reward.label) }}</span>
              </div>
              <strong>+{{ reward.quantity }}</strong>
            </div>
          </div>
        </section>
      </div>
      <EventExchangeOffers v-else :shop="shop" :quantities="plan.offers" :now="planTime"
        @set="(id, value) => quantity('offers', id, value)" @max="maxOffers" />
      <div class="exchange-summary">
        <div class="card stack v6-pane-main" aria-live="polite">
          <h3>{{ t('收入与兑换') }}</h3>
          <div class="exchange-amount-row"><span>{{ t('预计收入') }}</span><strong>{{ totals.income }}</strong></div>
          <div class="exchange-amount-row"><span>{{ t('兑换花费') }}</span><strong>{{ totals.spent }}</strong></div>
          <div class="exchange-amount-row"><span>{{ t('预计剩余') }}</span><strong :class="{ amber: totals.remaining < 0 }">{{ totals.remaining }}</strong></div>
        </div>
        <div class="card stack v6-pane-detail">
          <h3>{{ t('收入明细') }}</h3>
          <div class="exchange-amount-row"><span>{{ t('可确定领取') }}</span><strong>{{ totals.breakdown.available }}</strong></div>
          <div class="exchange-amount-row"><span>{{ t('条件奖励') }}</span><strong>{{ totals.breakdown.conditional }}</strong></div>
          <div class="exchange-amount-row"><span>{{ t('预测新增') }}</span><strong>{{ totals.breakdown.projected }}</strong></div>
          <div class="exchange-amount-row"><span>{{ t('礼包收入') }}</span><strong>{{ totals.breakdown.paid }}</strong></div>
          <div class="exchange-amount-row"><span>{{ t('仅计库存与确定收入的缺口') }}</span><strong>{{ totals.breakdown.confirmedDeficit }}</strong></div>
        </div>
      </div>
      <button type="button" class="btn ghost" @click="reset">{{ t('重置兑换计划') }}</button>
    </div>
  </section>
  <p v-else class="card muted">{{ t('暂无兑换活动资料。') }}</p>
</template>

<style scoped>
.exchange-plan .seg button { min-height:44px; }
.exchange-toolbar { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: .5rem; }
.exchange-entry { padding-top: .65rem; border-top: 1px solid var(--line); }
.exchange-entry .stack { gap: .2rem; }
.exchange-amount-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: .5rem; overflow-wrap: anywhere; }
.exchange-reward-label { display: flex; align-items: center; gap: .5rem; }
.exchange-reward-label input { flex-shrink: 0; }
.exchange-count-controls { flex-wrap: nowrap; }
.exchange-summary { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; align-items:stretch; }
.exchange-summary .card { min-width:0; padding:10px; overflow-wrap:anywhere; }
.exchange-summary .exchange-amount-row { gap:4px; font-size:var(--font-13); }
</style>
