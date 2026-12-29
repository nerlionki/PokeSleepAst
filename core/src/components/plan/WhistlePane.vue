<script setup lang="ts">
  import {
    gameText,
    individualName,
    language,
    t as translateUi
  } from '../../ui/i18n';

  import { INPUT_RANGES } from '../../calc/inputRanges';
  const INPUT_LIMITS = INPUT_RANGES.WhistlePane;

  import { computed } from 'vue';
  import { storeToRefs } from 'pinia';
  import { islandById, pokeById } from '../../calc/data';
  import { ingredientImageId, ingredientLabel } from '../../calc/catalogIds';
  import { planWhistle } from '../../calc/whistle';
  import { useBoxStore } from '../../stores/box';
  import { usePlanStore } from '../../stores/plans';
  import { useSettingsStore } from '../../stores/settings';
  import { activityBerrySettings } from '../../calc/activities';
  import { useActivities } from '../../composables/useActivities';
  import IngredientIcon from '../shared/IngredientIcon.vue';
  import PokeSprite from '../shared/PokeSprite.vue';

  const box = useBoxStore();
  const { plan } = storeToRefs(usePlanStore());
  const { settings: rawSettings } = storeToRefs(useSettingsStore());
  const activity = useActivities(rawSettings, () => rawSettings.value.island);
  const settings = computed(() =>
    activityBerrySettings(rawSettings.value, activity.context.value)
  );
  const calculation = computed(() => {
    try {
      return {
        result: planWhistle(settings.value, box.pokemon, plan.value.whistle),
        error: ''
      };
    } catch (error) {
      return {
        result: null,
        error: error instanceof Error ? error.message : '计算失败'
      };
    }
  });
  const result = computed(() => calculation.value.result);
  const environment = computed(() =>
    translateUi('{island} · 岛屿加成 {bonus}%', {
      island: gameText(
        islandById(settings.value.island)?.name ?? settings.value.island
      ),
      bonus: Math.round(settings.value.areaBonus * 100)
    })
  );
  const foods = computed(() =>
    Object.entries(result.value?.ingredients ?? {})
      .filter(([, amount]) => amount > 0)
      .map(([key, amount]) => ({
        key,
        name: ingredientLabel(key),
        amount,
        id: ingredientImageId(key),
        total: result.value?.totalIngredients[key] ?? 0
      }))
  );
  const foodCount = computed(() =>
    foods.value.reduce((sum, food) => sum + food.amount, 0)
  );
  const number = (value: number) =>
    value.toLocaleString('zh-CN', { maximumFractionDigits: 2 });
  const standaloneLabel = (key: string) => translateUi(key).replace(/^\s*[·・]\s*/, '');
  const interval = (seconds: number) =>
    translateUi('{minutes}分{seconds}秒', {
      minutes: Math.floor(seconds / 60),
      seconds: seconds % 60
    });
</script>

<template>
  <div class="v6-responsive-split form-pane v6-layout-wide">
    <div class="v6-pane-main v6-section-stack">
    <article class="card stack">
      <p>{{ environment }}</p>
      <p class="muted">
        {{ translateUi('喜好树果：')
        }}{{
          settings.berries.length
            ? settings.berries
                .map(name => gameText(name))
                .join(language === 'en' ? ', ' : '、')
            : translateUi('未设置')
        }}
      </p>
      <div class="row">
        <div class="field">
          <label for="whistle-current">{{
            translateUi('当前卡比兽能量')
          }}</label>
          <input
            id="whistle-current"
            v-model.number="plan.whistle.currentEnergy"
            type="number"
            :min="INPUT_LIMITS.whistle_current.min"
            :step="INPUT_LIMITS.whistle_current.step"
            inputmode="numeric"
          />
        </div>
        <div class="field">
          <label for="whistle-target">{{
            translateUi('目标卡比兽能量')
          }}</label>
          <input
            id="whistle-target"
            v-model.number="plan.whistle.targetEnergy"
            type="number"
            :min="INPUT_LIMITS.whistle_target.min"
            :step="INPUT_LIMITS.whistle_target.step"
            inputmode="numeric"
          />
        </div>
      </div>
    </article>
    <p v-if="calculation.error" class="amber" role="alert">
      {{ translateUi(calculation.error) }}
    </p>
    <template v-if="result">
      <article class="card stack" aria-live="polite">
        <h3>
          {{ translateUi('需要') }}
          {{ result.whistles == null ? '—' : number(result.whistles) }}
          {{ translateUi('个哨子') }}
        </h3>
        <p v-if="result.gap === 0">
          {{ translateUi('当前能量已达到目标，无需吹哨。') }}
        </p>
        <p v-else-if="result.whistles == null" class="amber">
          {{
            translateUi(
              '没有可产生树果能量的有效队伍，请先在 Box 添加并确认宝可梦资料。'
            )
          }}
        </p>
        <p v-else>
          {{ translateUi('还差') }} {{ number(result.gap) }}
          {{ translateUi('能量 · 吹哨后预计达到') }}
          {{ number(result.finalEnergy!) }}
        </p>
        <div class="whistle-results">
          <div><span>{{ translateUi('每哨树果能量') }}</span><strong>{{ number(result.berryEnergy) }}</strong></div>
          <div><span>{{ translateUi('每哨食材') }}</span><strong>{{ number(foodCount) }} {{ translateUi('个') }}</strong></div>
        </div>
      </article>
    </template>
    </div>
    <div v-if="result" class="v6-pane-detail v6-section-stack">
      <article v-if="result.members.length" class="card stack">
        <h3>
          {{ translateUi('推荐队伍 ·') }} {{ result.members.length }}
          {{ translateUi('只') }}
        </h3>
        <p class="muted">
          {{ translateUi('帮手奖励') }} {{ result.helpingBonus }}
          {{ translateUi('层（含全局额外设置）；已比较') }}
          {{ result.teamsCompared }}
          {{ translateUi('种可行的帮手奖励人数配置。') }}
        </p>
        <p v-if="result.members.length < 5" class="amber">
          {{ translateUi('考虑有效个体与同队限制，按收益最高的合法') }}
          {{ result.members.length }} {{ translateUi('只队伍计算。') }}
        </p>
        <div
          v-for="member in result.members"
          :key="member.pokemon.uid"
          class="whistle-member"
        >
          <PokeSprite
            :id="member.pokemon.pokeId"
            :name="
              individualName(
                member.pokemon.name,
                pokeById(member.pokemon.pokeId)?.name
              )
            "
            :shiny="member.pokemon.shiny"
            :ribbon-hours="member.pokemon.tune?.ribbonHours"
          />
          <div class="stack whistle-description">
            <p>
              <strong>{{
                individualName(
                  member.pokemon.name,
                  pokeById(member.pokemon.pokeId)?.name
                )
              }}</strong>
              · Lv.{{ member.pokemon.level }}
              <span v-if="member.helpingBonus" class="chip">{{
                translateUi('帮手奖励')
              }}</span>
            </p>
            <p>
              {{ gameText(member.berry) }} {{ member.berries }} {{ translateUi('颗') }}
            </p>
            <p class="muted">
              {{ gameText(member.pokemon.nature) }}
              {{ translateUi('· 队伍帮忙间隔') }}
              {{ interval(member.interval) }} {{ translateUi('· 食材率') }}
              {{ number(member.ingredientRate * 100) }}%
            </p>
          </div>
          <div class="whistle-value">
            <strong>{{ number(member.berryEnergy) }}</strong>
            <small class="muted">{{ translateUi('能量／哨') }}</small>
          </div>
        </div>
      </article>
      <article v-if="foods.length" class="card stack">
        <h3>{{ translateUi('附带食材') }}</h3>
        <div v-for="food in foods" :key="food.key" class="whistle-food">
          <IngredientIcon :id="food.id" :name="food.name" small />
          <span class="whistle-description">{{ gameText(food.name) }}</span>
          <div class="whistle-value">
            <strong>{{ standaloneLabel('· 每哨') }} {{ food.amount }} {{ translateUi('个') }}</strong>
            <small v-if="result.whistles != null" class="muted">{{ standaloneLabel('· 目标所需合计') }} {{ number(food.total) }} {{ translateUi('个') }}</small>
          </div>
        </div>
      </article>
      <article v-if="result.excluded.length" class="card stack">
        <h3>
          {{ translateUi('未参与计算 ·') }} {{ result.excluded.length }}
          {{ translateUi('只') }}
        </h3>
        <p v-for="(item, index) in result.excluded" :key="index" class="muted">
          {{ gameText(item.name) }}：{{ translateUi(item.reason) }}
        </p>
      </article>
    </div>
  </div>
</template>

<style scoped>
  .whistle-results { display:flex; align-items:stretch; gap:8px; }
  .whistle-results > div { flex:1 1 0; display:flex; flex-direction:column; align-items:center; text-align:center; gap:4px; background:var(--ink-2); padding:10px; border-radius:8px; min-width:0; overflow-wrap:anywhere; }
  .whistle-results span { color:var(--muted); font-size:var(--font-12); }
  .whistle-member, .whistle-food {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 10px 0;
    border-bottom: 1px solid var(--line, var(--muted));
  }
  .whistle-member:last-child, .whistle-food:last-child {
    border-bottom: 0;
  }
  .whistle-description {
    min-width: 0;
    gap: 4px;
    flex: 1;
  }
  .whistle-value { display:flex; flex-direction:column; align-items:flex-end; gap:4px; flex:0 1 auto; min-width:0; max-width:45%; margin-left:auto; text-align:right; overflow-wrap:anywhere; font-variant-numeric:tabular-nums; }
  .whistle-description p {
    margin: 0;
    overflow-wrap: anywhere;
  }
</style>
