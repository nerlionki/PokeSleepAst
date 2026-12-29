<script setup lang="ts">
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
  }>();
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
  const mainValue = computed(() => {
    const metric =
      props.metricIndex == null
        ? null
        : props.result.metrics[props.metricIndex];
    const value = !metric || metric.kind === 'probability'
      ? format(props.optimum.value * 100)
      : formatExpectation(props.optimum.value);
    if (metric && isRewardKind(metric.kind)) return translateUi('期望 {value} / 天', { value });
    if (!metric) return translateUi('{value} 分 · 综合评分', { value });
    if (metric.kind === 'probability')
      return translateUi('{value}% / 天', { value });
    return metric.kind === 'count'
      ? translateUi('期望 {value} 只 / 天', { value })
      : translateUi('期望 {value} 颗 / 天', { value });
  });
</script>

<template>
  <section class="card v6-section-stack split-result">
    <div class="v6-section-stack result-heading">
      <h3>{{ translateUi(title) }}</h3>
      <strong v-if="optimum.indices.length" class="sage result-value">{{
        mainValue
      }}</strong>
    </div>
    <p v-if="!optimum.indices.length" class="muted">
      {{
        translateUi(
          '本次搜索未找到有正收益的方案，请检查目标解锁条件，或增加模拟次数后重试。'
        )
      }}
    </p>
    <template v-else>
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
            <span>{{
              result.candidates[index]!.sleeps.length === 1
                ? translateUi('整觉')
                : translateUi('第 {arg1} 觉', { arg1: String(sleepIndex + 1) })
            }}</span>
            <strong
              >{{ sleep.score }} {{ translateUi('分 ·') }}
              {{ formatSleepLength(sleepMinutes(sleep.score)) }}</strong
            >
            <span>{{ gameText(sleep.sleepType) }}</span>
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
            <span>{{ translateUi(metricLabels[index] ?? metric.label) }}</span>
            <strong
              >{{
                metric.kind === 'probability'
                  ? translateUi('概率')
                  : translateUi('期望')
              }}
              {{
                metric.kind === 'probability'
                  ? format(group.first.values[index]! * 100)
                  : formatExpectation(group.first.values[index]!)
              }}
              {{
                metric.kind === 'probability'
                  ? '%'
                  : metric.kind === 'count'
                    ? translateUi('只')
                    : metric.kind === 'candy' ? translateUi('颗') : ''
              }}</strong
            >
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
  .result-heading {
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
  }
  .result-value { font-size: var(--font-24, 24px); line-height: 1.25; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
  .outcome {
    border-top: 1px solid var(--line);
    padding-top: 16px;
  }
  .schedule {
    gap: 8px;
  }
  .sleep-row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 12px;
    align-items: baseline;
  }
  .sleep-row small {
    flex-basis: 100%;
  }
  .benefits { display: flex; flex-wrap: wrap; gap: 12px; }
  .benefits > .benefit { flex: 1 1 180px; min-width: 0; max-width: 100%; }
  .benefit {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .benefit strong {
    font-variant-numeric: tabular-nums;
  }
</style>
