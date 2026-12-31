<script setup lang="ts">
  import {
    gameText,
    individualName,
    sleepStyleText,
    t as translateUi
  } from '../../ui/i18n';

  import { confirmRemoval } from '#platform/confirm';
  import PlanningTargetDialog from './PlanningTargetDialog.vue';
  import { computed, inject, ref, shallowRef } from 'vue';
  import { storeToRefs } from 'pinia';
  import { usePlanStore } from '../../stores/plans';
  import { useSettingsStore } from '../../stores/settings';
  import { useEncounterActivity } from '../../composables/useEncounterAvailability'
import { useActivities } from '../../composables/useActivities';
  import {
    newEncounterGoal,
    type EncounterGoal
  } from '../../calc/encounterPlan';
  import {
    CATCH_MODES,
    recommendThree,
    type CatchPurpose
  } from '../../calc/catch';
  import { resolvedSleepdex, raeSleepStyleId, resolveSleepStyleRef } from '../../calc/sleep';
  import { researchSleepStyles } from '../../calc/activities';
  import { POKEDEX, SLEEP_STYLES } from '../../calc/data';
  import { BABY_POKEMON_NAMES } from '../../calc/babyEfficiency';
  import EncounterTargetPane from './EncounterTargetPane.vue';
  import { useDataPaneLayout } from '../../composables/useDataPaneLayout';

  const { plan } = storeToRefs(usePlanStore());
  const { settings } = storeToRefs(useSettingsStore());
  const activity = useActivities(settings, () => settings.value.island);
  const research = useEncounterActivity(activity.context)
  const goals = computed(() => plan.value.encounterGoals);
  const selectedId = shallowRef('');
  const mobileEditor = shallowRef(false);
  const tabScroll = inject<{ enter: () => void; back: () => void }>('tabScroll');
  function openGoal(id: string) {
    selectedId.value = id;
    mobileEditor.value = true;
    if (!wide.value) tabScroll?.enter();
  }
  function backToGoals() {
    mobileEditor.value = false;
    tabScroll?.back();
  }
  const { containerId, wide, layoutStyle } = useDataPaneLayout();
  const selected = computed(() =>
    goals.value.find(goal => goal.id === selectedId.value)
  );
  const busy = shallowRef(false);
  const draft = ref<EncounterGoal | null>(null);
  const draftReady = shallowRef(false);
  const addLabels = { catch: '添加捕捉', candy: '添加刷糖', sleep: '添加睡姿' } as const;
  const recommendationMode = shallowRef('all');
  const recommendations = shallowRef<ReturnType<typeof recommendThree> | null>(
    null
  );
  const stamp = shallowRef('');
  const styles = computed(() =>
    researchSleepStyles(SLEEP_STYLES, research.value)
  );
  const purposeNames: Record<CatchPurpose, string> = {
    catch: '捕捉',
    candy: '刷糖',
    sleep: '睡姿'
  };
  const catchGoals = computed(() =>
    goals.value.map(goal => {
      const id = resolveSleepStyleRef(goal.options.completionTarget);
      const style = id == null ? undefined : styles.value.find(style => style.pokeId === goal.options.pokeId && raeSleepStyleId(style) === id);
      return {
        id: goal.id,
        pokeId: goal.options.pokeId,
        purpose: goal.purpose,
        stars: style ? [style.stars] : [],
        sleepStyleId: style ? id : undefined
      };
    })
  );
  const fingerprint = computed(() =>
    JSON.stringify({
      goals: catchGoals.value,
      mode: recommendationMode.value,
      dex: resolvedSleepdex(plan.value),
      activity: research.value
    })
  );

  function label(goal: EncounterGoal) {
    const species =
      (goal.purpose !== 'sleep'
        ? BABY_POKEMON_NAMES[goal.options.pokeId]
        : '') ||
      POKEDEX.find(poke => poke.id === goal.options.pokeId)?.name ||
      '';
    const name = individualName(species, species || '请选择宝可梦');
    if (!species) return translateUi('请选择宝可梦');
    if (goal.purpose !== 'sleep') return name;
    const id = resolveSleepStyleRef(goal.options.completionTarget);
    const style = id == null ? undefined : styles.value.find(style => style.pokeId === goal.options.pokeId && raeSleepStyleId(style) === id);
    return style
      ? `${name} · ${style.stars}★ ${sleepStyleText(style)}`
      : translateUi('{name} · 待选择睡姿', { name });
  }
  function add(purpose: CatchPurpose) {
    if (busy.value) return;
    draftReady.value = false;
    draft.value = newEncounterGoal(purpose);
  }
  function saveGoal() {
    const goal = draft.value;
    if (!goal || !draftReady.value) return;
    goals.value.push(goal);
    openGoal(goal.id);
    draft.value = null;
  }
  async function remove(id: string) {
    if (!(await confirmRemoval('确认删除此遇见目标？'))) return;
    if (busy.value) return;
    plan.value.encounterGoals = goals.value.filter(goal => goal.id !== id);
    if (selectedId.value === id) {
      selectedId.value = '';
      mobileEditor.value = false;
    }
  }
  function move(index: number, step: number) {
    if (busy.value) return;
    const next = index + step;
    if (next < 0 || next >= goals.value.length) return;
    const [goal] = goals.value.splice(index, 1);
    goals.value.splice(next, 0, goal!);
  }
  function recommend() {
    recommendations.value = recommendThree(
      catchGoals.value,
      resolvedSleepdex(plan.value),
      [recommendationMode.value],
      research.value
    );
    stamp.value = fingerprint.value;
  }
</script>

<template>
  <div :id="containerId" class="v6-section-stack v6-layout-wide encounter-planner">
    <div class="v6-responsive-split" :style="layoutStyle">
      <div v-show="wide || !mobileEditor || !selected" class="v6-pane-main v6-section-stack">
    <header class="card v6-section-stack">
      <h3>{{ translateUi('我的遇见目标') }}</h3>
      <p class="muted">
        {{
          translateUi(
            '先列出目标，再选中一个计算。捕捉仅支持一阶段宝可梦；刷糖统计家族研究糖果。'
          )
        }}
      </p>
      <div class="v6-toolbar goal-actions add-goal-actions">
        <button
          class="btn"
          type="button"
          :disabled="busy"
          :aria-haspopup="wide ? undefined : 'dialog'"
          @click="add('catch')"
        >
          {{ translateUi('添加捕捉') }}
        </button>
        <button
          class="btn"
          type="button"
          :disabled="busy"
          :aria-haspopup="wide ? undefined : 'dialog'"
          @click="add('candy')"
        >
          {{ translateUi('添加刷糖') }}
        </button>
        <button
          class="btn"
          type="button"
          :disabled="busy"
          :aria-haspopup="wide ? undefined : 'dialog'"
          @click="add('sleep')"
        >
          {{ translateUi('添加睡姿') }}
        </button>
      </div>
    </header>
    <p v-if="!goals.length" class="card goal-empty muted">
      {{
        translateUi(
          '还没有目标。添加后可选择宝可梦或具体睡姿，目标会自动保存。'
        )
      }}
    </p>
    <div
      v-if="goals.length"
      class="goal-list stack"
      :aria-label="translateUi('遇见目标列表')"
    >
      <article
        v-for="(goal, index) in goals"
        :key="goal.id"
        class="card encounter-goal"
        :class="{ selected: selectedId === goal.id }"
      >
        <button
          class="goal-select"
          type="button"
          :disabled="busy"
          :aria-pressed="selectedId === goal.id"
          @click="openGoal(goal.id)"
        >
          <span class="muted"
            >{{ index + 1 }} ·
            {{ translateUi(purposeNames[goal.purpose]) }}</span
          >
          <strong>{{ label(goal) }}</strong>
          <span class="muted">{{
            selectedId === goal.id
              ? translateUi('已选中')
              : translateUi('选择此目标')
          }}</span>
        </button>
        <div class="row goal-actions">
          <button
            class="btn ghost"
            type="button"
            :disabled="busy || index === 0"
            :aria-label="'上移' + label(goal)"
            @click="move(index, -1)"
          >
            {{ translateUi('上移') }}
          </button>
          <button
            class="btn ghost"
            type="button"
            :disabled="busy || index === goals.length - 1"
            :aria-label="'下移' + label(goal)"
            @click="move(index, 1)"
          >
            {{ translateUi('下移') }}
          </button>
          <button
            class="btn ghost"
            type="button"
            :disabled="busy"
            :aria-label="'删除' + label(goal)"
            @click="remove(goal.id)"
          >
            {{ translateUi('删除') }}
          </button>
        </div>
      </article>
    </div>
      </div>
      <div class="v6-pane-detail v6-section-stack">
        <PlanningTargetDialog v-if="draft" :title="translateUi(addLabels[draft.purpose])" :ready="draftReady" :inline="wide"
          @close="draft = null" @save="saveGoal">
          <EncounterTargetPane :key="draft.id" :goal="draft" adding @valid="draftReady = $event" />
        </PlanningTargetDialog>
        <section v-if="!draft && !selected" class="card v6-section-stack goal-guide">
          <h3>{{ translateUi('如何选择目标') }}</h3>
          <div><strong>{{ translateUi('捕捉') }}</strong><p class="muted">{{ translateUi('仅限一阶段宝可梦') }}</p></div>
          <div><strong>{{ translateUi('刷糖') }}</strong><p class="muted">{{ translateUi('统计家族研究糖果') }}</p></div>
          <div><strong>{{ translateUi('睡姿') }}</strong><p class="muted">{{ translateUi('选择要收集的具体睡姿') }}</p></div>
        </section>
        <div v-if="selected" v-show="!draft && (wide || mobileEditor)" class="v6-section-stack">
          <button v-if="!wide" type="button" class="btn ghost" :disabled="busy" @click="backToGoals">‹ {{ translateUi('我的遇见目标') }}</button>
          <strong>{{ label(selected) }}</strong>
          <EncounterTargetPane :key="selected.id" :goal="selected" @busy="busy = $event" />
        </div>
        <p v-else-if="goals.length && !draft" class="muted">
          {{ translateUi('选择一个目标，设置参数并计算它的效率。') }}
        </p>
      </div>
    </div>
    <section v-if="goals.length && (wide || !mobileEditor || !selected)" class="stack encounter-coverage">
      <h3>{{ translateUi('多目标选岛推荐') }}</h3>
      <p class="muted">
        {{
          translateUi(
            '按列表顺序和岛屿覆盖评分，排在前面的目标优先。此评分不代表遇见概率；睡姿按星级覆盖匹配，已发现的睡姿会跳过。'
          )
        }}
      </p>
      <div class="field">
        <label for="encounter-mode">{{ translateUi('推荐类型') }}</label
        ><select
          id="encounter-mode"
          v-model="recommendationMode"
          :disabled="busy"
        >
          <option v-for="mode in CATCH_MODES" :key="mode.id" :value="mode.id">
            {{ translateUi(mode.name) }}
          </option>
        </select>
      </div>
      <button class="btn" type="button" :disabled="busy" @click="recommend">
        {{ translateUi('生成选岛推荐') }}
      </button>
      <p v-if="recommendations && stamp !== fingerprint" class="amber">
        {{ translateUi('目标、图鉴或活动已修改，请重新生成推荐。') }}
      </p>
      <section v-for="column in recommendations" :key="column.id" class="stack">
        <h4>{{ translateUi(column.name) }}</h4>
        <p v-if="column.id === 'all'" class="muted">
          {{
            translateUi(
              '捕捉 ×1.2 · 刷糖 ×1 · 睡姿 ×0.8～0.9；萌绿之岛和 EX 排在其他岛之后。'
            )
          }}
        </p>
        <p v-if="!column.results.length" class="muted">
          {{ translateUi('当前没有命中的岛屿，请检查目标和睡姿图鉴。') }}
        </p>
        <article
          v-for="pick in column.results"
          :key="pick.islandId"
          class="card stack"
        >
          <strong
            >{{ gameText(pick.island) }} {{ translateUi('· 命中') }}
            {{ pick.count }} {{ translateUi('· 覆盖评分') }}
            {{ pick.score }}</strong
          >
          <div
            v-for="group in pick.sleepGroups"
            :key="group.sleepType"
            class="stack"
          >
            <span class="muted">{{ gameText(group.sleepType) }} {{ translateUi('· 覆盖评分') }} {{ group.score }}</span>
            <div v-if="group.matches.length" class="row">
              <span
                v-for="(match, index) in group.matches"
                :key="index"
                class="chip"
                >{{ gameText(match.name) }} ·
                {{
                  match.stars.length
                    ? match.stars.map(star => star + '★').join(' ')
                    : translateUi(purposeNames[match.purpose])
                }}</span
              >
            </div>
          </div>
        </article>
      </section>
    </section>
  </div>
</template>

<style scoped>
  .goal-empty { display: flex; justify-content: center; text-align: left; padding: 28px 14px; }
  .goal-guide > div + div { border-top: 1px solid var(--line); padding-top: 12px; }
  .goal-guide p { margin: 4px 0 0; overflow-wrap: anywhere; }
  .add-goal-actions > button { flex: 1 1 90px; }
  .goal-select { min-height: 44px; }
  .goal-actions {
    flex-wrap: wrap;
  }
  .encounter-goal {
    padding: 0;
    overflow: hidden;
  }
  .encounter-goal.selected {
    border-color: var(--sage);
  }
  .goal-select {
    width: 100%;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
    padding: 14px;
    text-align: left;
    background: transparent;
    color: inherit;
    border: 0;
    border-radius: 0;
  }
  .goal-select strong {
    overflow-wrap: anywhere;
  }
  .encounter-goal .goal-actions {
    padding: 0 14px 14px;
  }
  .encounter-coverage {
    border-top: 1px solid var(--line);
    padding-top: 20px;
  }
</style>
