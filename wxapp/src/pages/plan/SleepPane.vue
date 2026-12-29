<script setup lang="ts">
import { ref } from 'vue'
import ToggleField from '../../generated/components/shared/ToggleField.vue'
const moreResearch = ref(false)
import { computed } from 'vue'
import { formatSleepLength, gameText, t as translateUi } from '../../../../core/src/ui/i18n'
import { INPUT_RANGES } from '../../../../core/src/calc/inputRanges'
import { EFFICIENCY_SLEEP_TYPES } from '../../../../core/src/calc/babyEfficiency'
import { ISLANDS } from '../../../../core/src/calc/data'
import { energyLost, EVENT_BONUSES, RANK_ORDER, rankStrength, sleepMinutes } from '../../../../core/src/calc/sleep'
import { useSleepPlanner } from '../../../../core/src/composables/useSleepPlanner'
import PlanCampTicket from '../../generated/components/plan/PlanCampTicket.vue'
import ProgressDialog from '../../generated/components/shared/ProgressDialog.vue'
import PokeSprite from '../../generated/components/shared/PokeSprite.vue'
import ShinyMark from '../../generated/components/shared/ShinyMark.vue'
import RangeSlider from '#platform/RangeSlider.vue'
import WxInput from '../../components/WxInput.vue'
import WxSelect from '../../components/WxSelect.vue'

const INPUT_LIMITS = INPUT_RANGES.SleepPane
const {
  busy,
  sameMult,
  eventMult,
  overviewWhole,
  manualWhole,
  overviewScore,
  shown,
  dp,
  overviewSplitHelps,
  overview,
  nextCatch,
  island,
  plan,
  pickedRank,
  researchSession,
  researchedBefore,
  specialEncountered,
  whole,
  firstResearchExtras,
  campTicketMode,
  focusIncense,
  luckIncense,
  incenseSession,
  otherTypes,
  rank,
  nextRank,
  calculate,
  sampled,
  shinyRate,
  seenTotal,
  seenShiny,
  expectedCount,
  simulationError,
  notice,
  BATCH,
  average,
  perSleep,
  resultTab,
  candies,
  campTicket,
  board,
  percent,
  progress,
  cancel,
} = useSleepPlanner()

const islandOptions = computed(() => ISLANDS.map(({ id, name }) => ({ value: id, label: gameText(name) })))
const rankOptions = computed(() => RANK_ORDER.map(value => ({ value, label: value + ' · ' + rankStrength(island.value, value).toLocaleString('zh-CN') })))
const sleepTypeOptions = computed(() => EFFICIENCY_SLEEP_TYPES.map(value => ({ value, label: gameText(value) })))
const researchOptions = computed(() => [
  { value: 0, label: translateUi('第一次（拆觉时包括第二次）') },
  { value: 1, label: translateUi('仅第二次') },
])
const incenseOptions = computed(() => [
  { value: 0, label: translateUi('第一觉') },
  { value: 1, label: translateUi('第二觉') },
])
const precisionOptions = computed(() => [
  { value: 'low', label: translateUi('低 · 快速搜索') },
  { value: 'medium', label: translateUi('中 · 细化搜索') },
  { value: 'high', label: translateUi('高 · 密集搜索') },
])
</script>

<template>
  <view class="v6-section-stack form-pane v6-layout-wide sleep-v6-pane" :aria-busy="busy">
    <section class="v6-section-stack sleep-v6-section card">
      <h3>{{ translateUi('特殊加成') }}</h3>
    <div class="lv-row sleep-v6-event-options">
      <button
        v-for="bonus in EVENT_BONUSES"
        :key="bonus.mult"
        type="button"
        :disabled="busy"
        :class="{ on: sameMult(bonus.mult) }"
        @click="eventMult = bonus.mult"
      >
        {{ translateUi(bonus.label) }}
      </button>
    </div>
    </section>
    <div class="v6-responsive-split">
      <div class="v6-pane-main v6-section-stack">
        <article class="card v6-section-stack sleep-v6-section">
          <h3>{{ translateUi('每日满睡眠') }} · {{ overviewScore }}{{ translateUi('分') }}</h3>
          <p class="sleep-v6-overview-stat">{{ translateUi('可捕捉') }} {{ shown }} {{ translateUi('只') }}</p>
          <p class="muted">{{ formatSleepLength(sleepMinutes(overviewScore)) }} · {{ Math.round(dp).toLocaleString('zh-CN') }} {{ translateUi('睡意之力') }} · {{ translateUi('掉') }} {{ energyLost(overviewScore) }} {{ translateUi('点活力') }}</p>
      <div v-if="!overviewWhole && overviewSplitHelps" class="sleep-v6-slots">
        <p>{{ translateUi('第一觉') }} · {{ overview.best.a }} {{ translateUi('分') }}<span>{{ formatSleepLength(sleepMinutes(overview.best.a)) }} · {{ overview.best.first }} {{ translateUi('只') }}</span></p>
        <p>{{ translateUi('第二觉') }} · {{ overview.best.b }} {{ translateUi('分') }}<span>{{ formatSleepLength(sleepMinutes(overview.best.b)) }} · {{ overview.best.second }} {{ translateUi('只') }}</span></p>
      </div>
      <p v-else-if="!overviewWhole" class="muted">
        {{ translateUi('这个岛屿每日 100 分下拆分不会多抓，按一觉睡满计算。') }}
      </p>
      <p v-else-if="overviewSplitHelps" class="muted">
        {{ translateUi('拆成两觉可以多抓') }}
        {{ overview.best.total - overview.single }}
        {{ translateUi('只，点「不拆分」切换为拆分查看拆法。') }}
      </p>
      <p class="muted">
        {{ translateUi('顶部按每日 100 分推荐；下方模拟使用所选睡眠分数。') }}
      </p>
      <p v-if="nextCatch">
        {{ translateUi('距离抓') }}{{ nextCatch.count
        }}{{ translateUi('只还需') }}
        {{ nextCatch.need.toLocaleString('zh-CN') }} {{ translateUi('能量') }}
      </p>
      <p v-else class="muted">{{ translateUi('这个睡意之力已经到 8 只。') }}</p>

          <div class="sleep-brief sleep-v6-split-select">
            <button type="button" :disabled="busy" :class="{ on: !overviewWhole }" :aria-pressed="!overviewWhole" @click="manualWhole = false">{{ translateUi('拆分') }}</button>
            <button type="button" :disabled="busy" :class="{ on: overviewWhole }" :aria-pressed="overviewWhole" @click="manualWhole = true">{{ translateUi('不拆分') }}</button>
          </div>
        </article>
        <section class="card v6-section-stack sleep-v6-section">
          <h3>{{ translateUi('本次模拟') }}</h3>
    <div class="field">
      <label>{{ translateUi('岛屿') }}</label>
      <WxSelect :disabled="busy" v-model="island" :options="islandOptions" />
    </div>
    <div
      class="field"
      data-swipe-ignore
      @touchstart.stop
      @touchend.stop
      @touchcancel.stop
    >
      <label
        >{{ translateUi('睡眠分数') }} {{ plan.sleepScore }} ·
        {{ formatSleepLength(sleepMinutes(plan.sleepScore)) }}</label
      >
      <RangeSlider
        :disabled="busy"
        v-model="plan.sleepScore"
        :min="INPUT_LIMITS.plan_sleepScore.min"
        :max="INPUT_LIMITS.plan_sleepScore.max"
      />
    </div>
    <div class="field">
      <label>{{ translateUi('评级（选择后填入该岛这一档的最低能量）') }}</label>
      <WxSelect :disabled="busy" v-model="pickedRank" :options="rankOptions" />
    </div>
    <div class="field">
      <label>{{ translateUi('入睡卡比兽能量') }}</label>
      <WxInput
        :disabled="busy"
        v-model.number="plan.snorlaxStrength"
        type="number"
        :min="INPUT_LIMITS.plan_snorlaxStrength.min"
      />
    </div>
        </section>
      </div>
      <section class="v6-pane-detail card v6-section-stack sleep-v6-section">
        <h3>{{ translateUi('研究设置') }}</h3>
    <div class="field">
      <label>{{ translateUi('本日研究次数') }}</label
      ><WxSelect :disabled="busy" v-model.number="researchSession" :options="researchOptions" />
    </div>
    <div class="field">
      <label>{{ translateUi('本日此前已研究只数') }}</label
      ><WxInput
        :disabled="busy"
        v-model.number="researchedBefore"
        type="number"
        :min="INPUT_LIMITS.researchedBefore.min"
        :max="INPUT_LIMITS.researchedBefore.max"
      />
    </div>
    <ToggleField v-model="specialEncountered" label="本日实际遇到特殊UP宝可梦" :disabled="busy" />
    <div v-if="!whole" class="field">
      <label>{{
        translateUi('第一觉薰香额外遭遇只数（不含露营券、特殊UP）')
      }}</label
      ><WxInput
        :disabled="busy"
        v-model.number="firstResearchExtras"
        type="number"
        :min="INPUT_LIMITS.firstResearchExtras.min"
        :max="INPUT_LIMITS.firstResearchExtras.max"
      />
    </div>
    <p class="muted">
      {{
        translateUi(
          '每日第11只起糖果为1，研究EXP与梦之碎片减半；实际遇到特殊UP时从第12只起减额。按抽选顺序结算，不减少捕捉数量。额外遭遇只计入累计只数，不模拟其奖励。'
        )
      }}
    </p>
    <button type="button" class="btn ghost sleep-v6-details-button" :aria-expanded="moreResearch" @click="moreResearch = !moreResearch">{{ translateUi('睡眠类型、露营券与薰香') }} {{ moreResearch ? '⌃' : '›' }}</button>
    <section v-show="moreResearch" class="v6-section-stack">
    <div class="field">
      <label>{{ translateUi('睡眠类型') }}</label>
      <WxSelect :disabled="busy" v-model="plan.sleepType" :options="sleepTypeOptions" />
    </div>
    <PlanCampTicket v-model="campTicketMode" :disabled="busy" />
    <ToggleField v-model="focusIncense" label="专注薰香（研究 EXP ×2）" :disabled="busy" />
    <ToggleField v-model="luckIncense" label="幸运薰香（研究梦碎 ×2）" :disabled="busy" />
    <label v-if="!whole && (focusIncense || luckIncense)" class="field">
      <span>{{ translateUi('薰香使用时段') }}</span>
      <WxSelect v-model.number="incenseSession" :disabled="busy" :options="incenseOptions" />
    </label>
    <ToggleField v-model="otherTypes" label="活动期间遇到一些其他类型宝可梦" :disabled="busy" />
    <p class="muted">
      {{ gameText(ISLANDS.find(i => i.id === island)?.name)
      }}{{ translateUi('评级') }} {{ rank
      }}<template v-if="nextRank"
        >{{ translateUi('，再') }} {{ nextRank.need.toLocaleString('zh-CN') }}
        {{ translateUi('能量升到') }} {{ nextRank.rank }}</template
      >{{
        translateUi(
          '。 露营券加 1 只。分数按满睡眠 8 小时 30 分 = 100 分换算。'
        )
      }}
    </p>
    </section>
    <div class="v6-section-stack">
      <div class="field">
        <label for="sleep-precision">{{ translateUi('计算精度') }}</label>
        <WxSelect id="sleep-precision" v-model="plan.sleepPrecision" :disabled="busy" :options="precisionOptions" />
      </div>
      <div class="row">
        <button
          class="btn sage"
          type="button"
          :disabled="busy"
          @click="calculate"
        >
          {{ busy ? translateUi('正在模拟…') : translateUi(sampled ? '计算 4000 次' : '计算睡姿') }}
        </button>
      </div>
      <p v-if="!seenTotal" class="muted">{{ translateUi('每只独立抽选闪光 · 全体适用模拟概率') }} {{ (shinyRate * 100).toFixed(2) }}%</p>
      <p v-if="simulationError" class="amber" role="alert">
        {{ simulationError }}
      </p>
      <p v-if="notice" class="muted" role="status">{{ translateUi(notice) }}</p>
      <p v-if="sampled && !seenTotal && !busy" class="muted">{{ translateUi('点一次单独模拟 4000 次当前方案。再点会换一批结果，不会和上一次加在一起。') }}</p>
      </div>
      </section>
    </div>
    <article v-if="seenTotal" class="card v6-section-stack sleep-v6-reward">
      <h3>{{ translateUi(whole ? '整觉' : '拆分方案') }}<template v-if="sampled"> · {{ BATCH.toLocaleString('zh-CN') }} {{ translateUi('次') }}</template></h3>
      <strong class="sleep-v6-overview-stat">{{ translateUi(sampled ? '共遇到' : '期望') }} {{ sampled ? seenTotal.toLocaleString('zh-CN') : expectedCount(seenTotal) }} {{ translateUi('只') }}</strong>
      <p class="muted">
        {{ translateUi('每只独立抽选闪光 · 全体适用模拟概率') }}
        {{ (shinyRate * 100).toFixed(2) }}%<template v-if="seenTotal">
          · {{ translateUi(sampled ? '抽到闪光' : '闪光') }}
          {{ sampled ? seenShiny.toLocaleString('zh-CN') : expectedCount(seenShiny) }}
          {{ translateUi('只') }}</template
        >
      </p>
      <p v-if="sampled" class="muted">{{ translateUi('点一次单独模拟 4000 次当前方案。再点会换一批结果，不会和上一次加在一起。') }}</p>
      <div v-if="seenTotal" class="sleep-reward-summary">
        <p>
          <span>{{ translateUi('每次方案平均研究 EXP') }}</span
          ><strong>{{ average(perSleep.researchExp) }}</strong>
        </p>
        <p>
          <span>{{ translateUi('每次方案平均梦之碎片') }}</span
          ><strong>{{ average(perSleep.shards) }}</strong>
        </p>
      </div>
      <div
        v-if="seenTotal"
        class="seg"
        role="tablist"
        :aria-label="translateUi('模拟结果')"
      >
        <button
          type="button"
          role="tab"
          :aria-selected="resultTab === 'encounters'"
          :class="{ on: resultTab === 'encounters' }"
          @click="resultTab = 'encounters'"
        >
          {{ translateUi('遭遇') }}
        </button>
        <button
          type="button"
          role="tab"
          :aria-selected="resultTab === 'candies'"
          :class="{ on: resultTab === 'candies' }"
          @click="resultTab = 'candies'"
        >
          {{ translateUi('糖果') }}
        </button>
      </div>
      <div
        v-if="resultTab === 'candies' && candies.length"
        class="sleep-candy-summary v6-card-grid"
      >
        <h3 style="flex-basis:100%">{{ translateUi('每次方案平均糖果（同一进化链合并）') }}</h3>
        <div
          v-for="candy in candies"
          :key="candy.pokeId"
          class="sleep-candy-line"
        >
          <PokeSprite :id="candy.pokeId" :name="candy.name" />
          <span>{{ gameText(candy.name) }}</span
          ><strong>{{ average(candy.average) }} {{ translateUi('颗') }}</strong>
        </div>
      </div>
      <p
        v-if="seenTotal && campTicket && researchSession === 0"
        class="muted"
      >
        {{ translateUi('已计入露营券额外抽选及奖励。') }}
      </p>
      <div
        v-if="resultTab === 'encounters' && board.length"
        class="expect-list v6-card-grid"
      >
        <h3 style="flex-basis:100%">{{ translateUi('遭遇明细') }}</h3>
        <div
          v-for="item in board"
          :key="`${item.pokeId}-${item.shiny}`"
          class="expect-line"
        >
          <PokeSprite :id="item.pokeId" :name="item.name" :shiny="item.shiny" />
          <div class="sleep-v6-row-name">
            <strong>{{ gameText(item.name) }}<ShinyMark v-if="item.shiny" /></strong>
            <span class="muted">{{ translateUi(sampled ? '占本批遭遇' : '占比') }} {{ item.percent.toFixed(2) }}%</span>
          </div>
          <b>{{ sampled ? item.count.toLocaleString('zh-CN') : expectedCount(item.count) }} {{ translateUi('只') }}</b>
        </div>
      </div>
    </article>
    <ProgressDialog
      :open="busy"
      :title="translateUi('正在模拟睡姿')"
      :progress="percent"
      :notice="notice"
      hint="模拟期间参数已锁定"
      :detail="
        sampled ? translateUi('已模拟 {done} / {total} 次', {
          done: progress.completed.toLocaleString('zh-CN'),
          total: progress.total.toLocaleString('zh-CN')
        }) : ''
      "
      cancellable
      cancel-text="取消模拟"
      @cancel="cancel"
    />
  </view>
</template>

<style>

.sleep-v6-pane { min-width: 0; }
.sleep-v6-pane h3, .sleep-v6-pane p { margin: 0; }
.sleep-v6-section { padding: 12px; }
.sleep-v6-event-options { display:flex; flex-wrap:wrap; gap:6px; min-width:0; }
.sleep-v6-event-options button { flex:1 1 76px; min-width:0; min-height:44px; white-space:normal; overflow-wrap:anywhere; }
.sleep-v6-overview-stat { font-size:var(--font-26, 26px); font-weight:700; color:var(--sage); }
.sleep-v6-slots { display:grid; gap:4px; }
.sleep-v6-split-select { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:4px; }
.sleep-v6-split-select button { min-height:44px; min-width:0; white-space:normal; }
.sleep-v6-reward { width:100%; min-width:0; }
.sleep-v6-reward .expect-list, .sleep-v6-reward .sleep-candy-summary { --v6-card-min-width: 300px; }
.sleep-v6-reward .expect-line { grid-template-columns:36px minmax(0,1fr) auto; gap:8px; padding:8px 0; border-bottom:1px solid var(--line); }
.sleep-v6-row-name { min-width:0; display:grid; gap:4px; overflow-wrap:anywhere; }
.sleep-v6-row-name .muted { font-size:var(--font-12); }
.sleep-v6-reward .sleep-candy-line { padding:8px 0; border-bottom:1px solid var(--line); }
.sleep-v6-reward b, .sleep-v6-reward strong { font-variant-numeric:tabular-nums; }
.sleep-v6-setting-toggle { display:flex; align-items:center; justify-content:space-between; min-height:44px; flex-wrap:nowrap; gap:8px; }
.sleep-v6-setting-toggle > span { min-width:0; overflow-wrap:anywhere; }
.sleep-v6-details-button { width:100%; min-height:44px; text-align:left; white-space:normal; }

.sleep-v6-reward .expect-list.v6-card-grid,.sleep-v6-reward .sleep-candy-summary.v6-card-grid { display:flex; }
</style>

<style>
.sleep-v6-slots p { display:flex; flex-wrap:wrap; align-items:baseline; justify-content:space-between; gap:4px 8px; padding:6px 0; border-bottom:1px solid var(--line); }
</style>
