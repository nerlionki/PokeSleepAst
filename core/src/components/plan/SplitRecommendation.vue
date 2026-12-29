<script setup lang="ts">
  import DrawSummary from './DrawSummary.vue';
  import { speciesName } from '../../calc/boxFilter';
  import { formatExpectation } from '../../ui/expectation';
  import { isRewardKind } from '../../calc/splitRewards';
  import SplitRewardComparison from './SplitRewardComparison.vue';
  import { formatSleepLength, gameText, t as translateUi } from '../../ui/i18n';

  import clientDefaults from '../../data/client-defaults.resource';
  import { cloneData } from '../../calc/dataClone';

  import { computed, ref } from 'vue';
  import type { SplitOptimum, SplitResult } from '../../calc/splitSleep';
  import { sleepMinutes } from '../../calc/sleep';
  const components_plan_SplitRecommendation_config_clientDefaults =
    clientDefaults.modules.components_plan_SplitRecommendation;

  const props = defineProps<{
    title: string;
    optimum: SplitOptimum;
    result: SplitResult;
    metricLabels: readonly string[];
    metricIndex?: number;
    compact?: boolean;
  }>();
  const showDetails = ref(false);
  const visible = ref(
    components_plan_SplitRecommendation_config_clientDefaults['visibleInitial']
  );
  const expanded = ref<Record<string, number>>(
    cloneData(
      components_plan_SplitRecommendation_config_clientDefaults[
        'expandedInitial'
      ]
    ) as unknown as Record<string, number>
  );
  const format = (value: number) =>
    value.toLocaleString('zh-CN', { maximumFractionDigits: 3 });
  const groups = computed(() => {
    const rows = new Map<string, number[]>();
    for (const index of props.optimum.indices) {
      const key = JSON.stringify(props.result.candidates[index]!.values);
      const list = rows.get(key) ?? [];
      list.push(index);
      rows.set(key, list);
    }
    return [...rows].map(([key, indices]) => ({
      key,
      indices,
      first: props.result.candidates[indices[0]!]!
    }));
  });
  function benefitValue(kind: string, raw: number) {
    if (kind === 'probability') return translateUi('{value}% / 天', { value: format(raw * 100) });
    const value = formatExpectation(raw);
    if (isRewardKind(kind)) return translateUi('期望 {value} / 天', { value });
    return kind === 'candy'
      ? translateUi('期望 {value} 颗 / 天', { value })
      : translateUi('期望 {value} 只 / 天', { value });
  }
  // Bind every figure to the same winning schedule, never to separate maxima.
  const focused = ref(0)
  const targets = computed(() => props.result.options.targets.flatMap((target, index) => {
    const candidate = groups.value[0]?.first
    if (!candidate || !target.pokeId || isRewardKind(target.kind)) return []
    const requested = props.metricIndex == null ? undefined : props.result.metrics[props.metricIndex]
    if (requested && requested.targetIndex !== index) return []
    const metric = props.result.metrics.findIndex(item => item.targetIndex === index)
    if (metric < 0) return []
    const value = (kind: string) => {
      const i = props.result.metrics.findIndex(item => item.targetIndex === index && item.kind === kind)
      return i < 0 ? undefined : candidate.values[i]
    }
    return [{
      index, pokeId: target.pokeId,
      name: target.kind === 'style' ? gameText(props.metricLabels[metric]) : gameText(speciesName(target.pokeId)),
      probability: value('probability'), count: value('count'), candy: value('candy')
    }]
  }))
  const currentTarget = computed(() => targets.value[focused.value] ?? targets.value[0])
  const powers = computed(() => groups.value[0]?.first.sleeps.map(sleep => format(sleep.power)) ?? [])
  const mainValue = computed(() => {
    const metric =
      props.metricIndex == null
        ? null
        : props.result.metrics[props.metricIndex];
    if (!metric) return format(props.optimum.value * 100) + ' ' + translateUi('分');
    return benefitValue(metric.kind, props.optimum.value);
  });
</script>

<template>
  <section class="card v6-section-stack split-result" :class="{ 'split-result-compact': compact }">
    <div class="result-heading" :class="{ 'result-heading-compact': compact }">
      <h3>{{ translateUi(title) }}</h3>
      <strong v-if="optimum.indices.length" class="sage result-value">{{
        mainValue
      }}</strong>
      <span v-if="optimum.indices.length && metricIndex == null" class="muted">
        {{ translateUi('综合评分') }} · {{ translateUi(groups[0]?.first.sleeps.length === 1 ? '整觉 100 分' : '两觉合计 100 分') }}
      </span>
    </div>
    <button v-if="compact && optimum.indices.length" type="button" class="btn ghost split-detail-button"
      :aria-expanded="showDetails" @click="showDetails = !showDetails">
      {{ translateUi(showDetails ? '收起' : '详情') }} {{ showDetails ? '⌃' : '›' }}
    </button>
    <p v-if="!optimum.indices.length" class="muted">
      {{
        translateUi(
          '本次搜索未找到有正收益的方案，请检查目标解锁条件，或增加模拟次数后重试。'
        )
      }}
    </p>
    <template v-else-if="!compact || showDetails">
      <template v-if="currentTarget">
        <div v-if="targets.length > 1" class="picker-filters">
          <button v-for="(target, index) in targets" :key="target.index" type="button" :class="{ on: focused === index }" @click="focused = index">{{ target.name }} · {{ translateUi(target.probability != null ? '概率' : target.count != null ? '只数' : '糖果') }}</button>
        </div>
        <span v-if="optimum.indices.length > 1" class="muted">{{ translateUi('下方展示首个并列方案') }}</span>
        <DrawSummary :powers="powers" :camp="result.options.campTicket"
          :poke-id="currentTarget.pokeId" :target="currentTarget.name"
          :probability="currentTarget.probability" :count="currentTarget.count" :candy="currentTarget.candy" />
      </template>
      <SplitRewardComparison
        v-if="metricIndex != null && isRewardKind(result.metrics[metricIndex]!.kind)"
        :result="result" :metric-index="metricIndex" />
      <p class="muted">
        {{ optimum.indices.length }}
        {{ translateUi('个模拟并列方案 · 按相同收益合并展示') }}
      </p>
      <article
        v-for="group in groups.slice(0, visible)"
        :key="group.key"
        class="outcome stack"
      >
        <div
          v-for="index in group.indices.slice(0, expanded[group.key] ?? 1)"
          :key="index"
          class="schedule stack"
        >
          <strong>{{
            result.candidates[index]!.sleeps.length === 1
              ? translateUi('整觉 100 分')
              : translateUi('两觉合计 100 分')
          }}</strong>
          <div
            v-for="(sleep, sleepIndex) in result.candidates[index]!.sleeps"
            :key="sleepIndex"
            class="sleep-row"
          >
            <div class="sleep-row-info">
              <span>{{ result.candidates[index]!.sleeps.length === 1
                ? translateUi('整觉')
                : translateUi('第 {arg1} 觉', { arg1: String(sleepIndex + 1) }) }}</span>
              <span class="muted">{{ gameText(sleep.sleepType) }}</span>
            </div>
            <strong class="split-row-value">{{ sleep.score }} {{ translateUi('分 ·') }}
              {{ formatSleepLength(sleepMinutes(sleep.score)) }}</strong>
            <small class="muted"
              >{{ translateUi('睡意之力') }} {{ format(sleep.power) }} ·
              {{ sleep.encounters }} {{ translateUi('只普通研究')
              }}{{
                result.options.campTicket && sleepIndex === 0
                  ? ' ' + translateUi('+ 露营券 1 只')
                  : ''
              }}</small
            >
          </div>
        </div>
        <button
          v-if="group.indices.length > (expanded[group.key] ?? 1)"
          class="btn ghost"
          type="button"
          @click="expanded[group.key] = (expanded[group.key] ?? 1) + 20"
        >
          {{ translateUi('展开其余并列分配（剩余') }}
          {{ group.indices.length - (expanded[group.key] ?? 1) }}）
        </button>
        <div class="benefits">
          <div
            v-for="(metric, index) in result.metrics"
            :key="index"
            class="benefit"
          >
            <span class="benefit-label">{{ translateUi(metricLabels[index] ?? metric.label) }}</span>
            <strong class="split-row-value">{{ benefitValue(metric.kind, group.first.values[index]!) }}</strong>
            <small class="muted"
              >{{
                result.maxima[index]! > 0
                  ? translateUi('相对最优 {arg1}%', {
                      arg1: String(
                        format(
                          (group.first.values[index]! / result.maxima[index]!) *
                            100
                        )
                      )
                    })
                  : translateUi('未解锁或本次模拟收益为 0')
              }}
              {{ translateUi('· 权重') }} {{ metric.weight }}</small
            >
          </div>
        </div>
      </article>
      <button
        v-if="groups.length > visible"
        class="btn ghost"
        type="button"
        @click="visible += 5"
      >
        {{ translateUi('显示更多收益组合（剩余') }}
        {{ groups.length - visible }}）
      </button>
    </template>
  </section>
</template>

<style scoped>
  .result-heading { display:flex; flex-direction:column; gap:6px; }
  .result-heading-compact { flex-direction:row; align-items:center; justify-content:space-between; flex-wrap:wrap; }
  .result-heading-compact h3 { flex:1 1 0; min-width:0; font-size:var(--font-14,14px); overflow-wrap:anywhere; }
  .result-heading-compact .result-value { flex:0 1 auto; max-width:55%; margin-left:auto; text-align:right; font-size:var(--font-14,14px); }
  .split-result-compact { gap:8px; }
  .split-detail-button { align-self:flex-end; min-height:36px; }
  .result-value { font-size: var(--font-24, 24px); line-height: 1.25; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
  .outcome {
    border-top: 1px solid var(--line);
    padding-top: 16px;
  }
  .schedule {
    gap: 8px;
  }
  .sleep-row, .benefit {
    display:flex;
    flex-wrap:wrap;
    align-items:center;
    justify-content:space-between;
    gap:4px 8px;
    padding:8px 0;
    border-bottom:1px solid var(--line);
    min-width:0;
    overflow-wrap:anywhere;
  }
  .sleep-row-info { display:flex; flex-direction:column; flex:1 1 0; min-width:0; gap:4px; }
  .benefit-label { flex:1 1 0; min-width:0; }
  .sleep-row small, .benefit small { flex:0 0 100%; }
  .benefits { display:flex; flex-direction:column; gap:0; min-width:0; }
  .split-row-value { text-align:right; font-variant-numeric:tabular-nums; flex:0 1 auto; max-width:60%; min-width:0; margin-left:auto; }
  .benefit .split-row-value { max-width:55%; }
</style>
