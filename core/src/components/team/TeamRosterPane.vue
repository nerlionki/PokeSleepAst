<script setup lang="ts">
import { formatExpectation } from '../../ui/expectation'
import Dialog from '#platform/Dialog.vue'
  import { recipeById } from '../../calc/catalogIds';
  import { gameText, individualName, t as translateUi } from '../../ui/i18n';

  import { confirmRemoval } from '#platform/confirm';
  import clientDefaults from '../../data/client-defaults.resource';
  import { cloneData } from '../../calc/dataClone';

  import { computed, shallowRef } from 'vue';
  import { storeToRefs } from 'pinia';
  import { boxLabel } from '../../calc/boxFilter';
  import BoxPickerFilter from '../pokemon/BoxPickerFilter.vue';
  import { pokeById } from '../../calc/data';
  import { defaultTune, type MemberDraft } from '../../calc/member';
  import { memberDraftToBox } from '../../calc/memberDraft';
  import LevelSelector from '../shared/LevelSelector.vue';
  import ToggleField from '../shared/ToggleField.vue';
  import { teamProduce } from '../../calc/team';
  import { clockOf } from '../../calc/timeline';
  import { teamRestrictionError } from '../../calc/teamRestrictions';
  import { useBoxStore } from '../../stores/box';
  import { useRosterStore, type TeamCustom } from '../../stores/roster';
  import { useSettingsStore } from '../../stores/settings';
  import { useProductionActivity } from '../../composables/useProductionActivity';
  import type { ProduceInput } from '../../types';
  import PokeSprite from '../shared/PokeSprite.vue';
  import SpeciesSheet from '../shared/SpeciesSheet.vue';
  import MemberCard from './MemberCard.vue';
  import PokemonSpecialtyMark from '../shared/PokemonSpecialtyMark.vue';
  import { useDataPaneLayout } from '../../composables/useDataPaneLayout';
  import MemberEditor from './MemberEditor.vue';
  const components_team_TeamRosterPane_config_clientDefaults =
    clientDefaults.modules.components_team_TeamRosterPane;

  const props = withDefaults(
    defineProps<{ editorOnly?: boolean; productionOnly?: boolean; summaryOnly?: boolean }>(),
    { editorOnly: false, productionOnly: false, summaryOnly: false }
  );

  const { containerId, wide, layoutStyle } = useDataPaneLayout();
  const LEVELS = cloneData(
    components_team_TeamRosterPane_config_clientDefaults['LEVELS']
  );

  const box = useBoxStore();
  const roster = useRosterStore();
  const { settings } = storeToRefs(useSettingsStore());
  const { enabled: activityEnabled, settings: calculationSettings } =
    useProductionActivity('team', settings);
  const view = shallowRef<'overview' | 'detail' | 'time'>(
    components_team_TeamRosterPane_config_clientDefaults[
      'viewInitial'
    ] as unknown as 'overview' | 'detail' | 'time'
  );
  const level = shallowRef<number | null>(
    components_team_TeamRosterPane_config_clientDefaults[
      'levelInitial'
    ] as unknown as number | null
  );
  const picking = shallowRef<number | null>(
    components_team_TeamRosterPane_config_clientDefaults[
      'pickingInitial'
    ] as unknown as number | null
  );
  const adding = shallowRef<number | null>(
    components_team_TeamRosterPane_config_clientDefaults[
      'addingInitial'
    ] as unknown as number | null
  );
  const editing = shallowRef<string | null>(
    components_team_TeamRosterPane_config_clientDefaults[
      'editingInitial'
    ] as unknown as string | null
  );

  interface SlotMember extends MemberDraft {
    uid: string;
    custom: boolean;
    napping: boolean;
    shiny?: boolean;
    name: string;
  }

  const activeSlot = shallowRef(0);
  const memberInfoOpen = shallowRef<string | null>(null);
  const members = computed(() =>
    roster.slots.map((uid): SlotMember | null => {
      if (!uid) return null;
      const custom = roster.customs.find(item => item.uid === uid);
      if (custom)
        return {
          ...custom,
          name: '',
          tune: { ...defaultTune(), ...custom.tune },
          custom: true,
          napping: false
        };
      const owned = box.withSpeciesData.find(item => item.uid === uid);
      if (!owned) return null;
      return {
        ...owned,
        name: owned.name,
        tune: { ...defaultTune(), ...roster.tunes[uid], ...owned.tune },
        custom: false
      };
    })
  );

  const emptySlot = computed(() => roster.slots.findIndex(uid => !uid));
  const occupied = computed(() => members.value.filter((row): row is SlotMember => !!row));

  function toInput(
    member: SlotMember
  ): ProduceInput & { uid: string; name: string; napping: boolean } {
    return {
      uid: member.uid,
      pokeId: member.pokeId,
      level: level.value ?? member.level,
      nature: member.nature,
      natureMinted: member.natureMinted,
      subskills: member.subskills,
      ingredientSlots: member.ingredientSlots,
      skillLevel: member.skillLevel,
      mewSkill: member.mewSkill,
      name: member.name,
      napping: member.napping,
      carryMode: member.tune.carryMode,
      ribbonHours: member.tune.ribbonHours,
      displayName: boxLabel(member)
    };
  }

  const analyzed = computed(() =>
    members.value.flatMap(member =>
      member && !member.napping ? [toInput(member)] : []
    )
  );
  const teamError = computed(() =>
    teamRestrictionError(
      members.value.flatMap(member => (member ? [member] : []))
    )
  );
  const result = computed(() =>
    props.editorOnly
      ? null
      : teamProduce(
          calculationSettings.value,
          teamError.value ? [] : analyzed.value
        )
  );

  const slotResult = computed(() => {
    let cursor = components_team_TeamRosterPane_config_clientDefaults['cursor'];
    return members.value.map(member => {
      if (!member || member.napping) return null;
      return result.value?.members[cursor++] ?? null;
    });
  });

  const bagRows = computed(() =>
    Object.entries(result.value?.bag ?? {}).sort((a, b) => b[1] - a[1])
  );
  const events = computed(() =>
    (result.value?.events ?? []).slice(
      0,
      settings.value.period === 'week' ? 40 : 24
    )
  );

  const editingDraft = computed({
    get(): MemberDraft | null {
      const uid = editing.value;
      if (!uid) return null;
      return members.value.find(member => member?.uid === uid) ?? null;
    },
    set(next: MemberDraft | null) {
      const uid = editing.value;
      if (!uid || !next) return;
      if (uid.startsWith('custom-'))
        roster.updateCustom(uid, next as TeamCustom);
      else {
        box.update(uid, {
          pokeId: next.pokeId,
          level: next.level,
          nature: next.nature,
          natureMinted: next.natureMinted === true,
          subskills: next.subskills,
          ingredientSlots: next.ingredientSlots,
          skillLevel: next.skillLevel,
          mewSkill: next.mewSkill,
          tune: next.tune
        });
        roster.setTune(uid, next.tune);
      }
    }
  });

  function kindLabel(kind: string) {
    if (kind === 'healAll') return '全体疗愈';
    if (kind === 'healOne') return '单体疗愈';
    if (kind === 'healSelf') return '自回';
    if (kind === 'support') return '帮手支援';
    if (kind === 'typeAccel') return '属性加速';
    if (kind === 'helpAccel') return '帮手加速';
    if (kind === 'charge') return '能量填充';
    return kind;
  }

  function put(uid: string) {
    if (picking.value == null) return;
    if (!roster.setSlot(picking.value, uid)) return;
    picking.value = null;
  }

  function pickSpecies(id: number) {
    if (adding.value == null) return;
    const uid = roster.addCustom(adding.value, id);
    adding.value = null;
    if (!uid) return;
    editing.value = uid;
  }

  function copySlot(index: number) {
    const uid = roster.slots[index];
    if (!uid) return;
    if (uid.startsWith('custom-')) roster.duplicateCustom(uid);
    else {
      const empty = roster.slots.findIndex(slot => !slot);
      if (empty >= 0) roster.setSlot(empty, uid);
    }
  }

  async function removeSlot(index: number) {
    if (!(await confirmRemoval('确认从队伍移除此宝可梦？'))) return;
    const uid = roster.slots[index];
    roster.setSlot(index, null);
    if (editing.value === uid) editing.value = null;
  }

  function saveCustomToBox() {
    const uid = editing.value;
    const draft = editingDraft.value;
    if (!uid?.startsWith('custom-') || !draft) return;
    const index = roster.slots.indexOf(uid);
    const created = box.create(memberDraftToBox(draft));
    if (index >= 0) roster.setSlot(index, created.uid);
    editing.value = null;
  }
</script>

<template>
  <div :id="containerId" class="v6-section-stack">
    <template v-if="props.summaryOnly">
    <section class="card team-quick">
      <h3>{{ translateUi('队伍详情') }}</h3>
      <button v-for="member in occupied" :key="member.uid" type="button" class="quick-member" @click="editing = member.uid">
        <PokeSprite :id="member.pokeId" :name="boxLabel(member)" :shiny="member.shiny" :ribbon-hours="member.tune.ribbonHours" />
        <div class="quick-label">
          <strong>{{ gameText(pokeById(member.pokeId)?.name) }}</strong>
          <PokemonSpecialtyMark :specialty="pokeById(member.pokeId)?.specialty" show-label />
        </div>
        <b>Lv.{{ member.level }}</b>
      </button>
      <div v-if="emptySlot >= 0" class="quick-actions">
        <button class="btn sage" type="button" @click="picking = emptySlot">{{ translateUi('从盒子') }}</button>
        <button class="btn ghost" type="button" @click="adding = emptySlot">{{ translateUi('自定义') }}</button>
      </div>
    </section>
    <section class="card v6-section-stack roster-list-summary">
      <h3>{{ translateUi('选中队伍产量') }}</h3>
      <p v-if="teamError" class="amber" role="alert">{{ teamError }}{{ translateUi('请调整队伍后计算。') }}</p>
      <template v-else-if="result">
        <p class="muted">{{ translateUi('卡比兽能量 ·') }} {{ settings.period === 'week' ? translateUi('周') : translateUi('日') }}</p>
        <div class="big amber">{{ formatExpectation(result.totalEnergy) }}</div>
      </template>
    </section>
    </template>
    <template v-else>
    <div :class="{ 'v6-responsive-split': wide && !props.editorOnly && !props.productionOnly }" :style="layoutStyle">
    <div class="v6-pane-main v6-section-stack">
    <section v-if="!props.productionOnly" class="v6-section-stack roster-edit">
      <div class="slot-strip">
        <button v-for="(member, idx) in members" :key="idx" type="button" :aria-pressed="activeSlot === idx"
          :aria-label="'#' + (idx + 1) + ' ' + (member ? boxLabel(member) : translateUi('空位'))"
          :class="{ on: activeSlot === idx }" @click="activeSlot = idx; memberInfoOpen = null">
          <PokeSprite v-if="member" :id="member.pokeId" :shiny="member.shiny" :ribbon-hours="member.tune.ribbonHours" />
          <span v-else>＋</span>
        </button>
      </div>
      <template v-for="(member, idx) in members" :key="idx">
      <article v-if="idx === activeSlot" class="card roster-editor-slot">
        <span class="chip">#{{ idx + 1 }}</span>
        <template v-if="member">
          <div class="row roster-editor-member">
            <PokeSprite :id="member.pokeId" :name="boxLabel(member)" :shiny="member.shiny" :ribbon-hours="member.tune.ribbonHours" />
            <div class="roster-editor-name">
              <strong>{{ individualName(member.name, pokeById(member.pokeId)?.name) }}</strong>
              <PokemonSpecialtyMark :specialty="pokeById(member.pokeId)?.specialty" show-label />
              <span v-if="member.napping" class="muted">{{ translateUi('（午睡岛）') }}</span>
            </div>
            <b>Lv.{{ member.level }}</b>
          </div>
          <div class="v6-toolbar roster-editor-actions">
            <button class="btn ghost" type="button" :aria-expanded="memberInfoOpen === member.uid" @click="memberInfoOpen = memberInfoOpen === member.uid ? null : member.uid">{{ translateUi(memberInfoOpen === member.uid ? '收起' : '详情') }}</button>
            <button class="btn ghost" type="button" @click="editing = member.uid">{{ translateUi('编辑') }}</button>
            <button class="btn ghost" type="button" @click="copySlot(idx)">{{ translateUi('复制') }}</button>
            <button class="btn ghost" type="button" @click="removeSlot(idx)">{{ translateUi('移除') }}</button>
          </div>
          <MemberCard v-if="memberInfoOpen === member.uid" information-only :environment="calculationSettings" :poke-id="member.pokeId" :level="member.level" :nature="member.nature" :nature-minted="member.natureMinted" :subskills="member.subskills" :ingredient-slots="member.ingredientSlots" :skill-level="member.skillLevel" :mew-skill="member.mewSkill" :shiny="member.shiny" :ribbon-hours="member.tune.ribbonHours" :label="boxLabel(member)" />
        </template>
        <template v-else>
          <div class="v6-toolbar roster-editor-actions">
            <button class="btn" type="button" @click="picking = idx">＋ {{ translateUi('从盒子') }}</button>
            <button class="btn ghost" type="button" @click="adding = idx">＋ {{ translateUi('自定义') }}</button>
          </div>
        </template>
      </article>
      </template>
    </section>
    <section v-if="!props.editorOnly" class="card v6-section-stack">
    <h3>{{ translateUi('产量设置') }}</h3>
    <ToggleField
      v-if="!props.editorOnly"
      v-model="activityEnabled"
      :label="translateUi('计入活动加成')"
    />
    <p v-if="teamError || roster.error" class="amber" role="alert">
      {{ teamError || roster.error }}{{ translateUi('请调整队伍后计算。') }}
    </p>
    <template v-if="!props.editorOnly && result">
      <LevelSelector v-model="level" :levels="LEVELS" allow-original :label="translateUi('统一等级')" />
      <div class="seg seg-2">
        <button
          type="button"
          :class="{ on: settings.period === 'day' }"
          @click="settings.period = 'day'"
        >
          {{ translateUi('每日') }}
        </button>
        <button
          type="button"
          :class="{ on: settings.period === 'week' }"
          @click="settings.period = 'week'"
        >
          {{ translateUi('每周') }}
        </button>
      </div>
    </template>
    </section>
    </div>
    <div v-if="!props.editorOnly" class="v6-pane-detail v6-section-stack">
    <template v-if="result">
      <div class="seg seg-3">
        <button
          type="button"
          :class="{ on: view === 'overview' }"
          @click="view = 'overview'"
        >
          {{ translateUi('概览') }}
        </button>
        <button
          type="button"
          :class="{ on: view === 'detail' }"
          @click="view = 'detail'"
        >
          {{ translateUi('详细') }}
        </button>
        <button
          type="button"
          :class="{ on: view === 'time' }"
          @click="view = 'time'"
        >
          {{ translateUi('时间') }}
        </button>
      </div>

      <article v-if="view === 'overview' && !teamError" class="card stack">
        <p class="muted">
          {{ translateUi('卡比兽能量 ·') }}
          {{ settings.period === 'week' ? translateUi('周') : translateUi('日')
          }}{{
            level == null
              ? ''
              : translateUi('· 按 Lv.{arg1}', { arg1: String(level) })
          }}
        </p>
        <div class="big amber">
          {{ formatExpectation(result.totalEnergy) }}
        </div>
        <div class="member-line"><span>{{ translateUi('树果') }}</span><b>{{ formatExpectation(result.berryEnergy) }}</b></div>
        <div class="member-line"><span>{{ translateUi('料理') }}</span><b>{{ formatExpectation(result.cookEnergy) }}</b></div>
        <div class="member-line"><span>{{ translateUi('技能') }}</span><b>{{ formatExpectation(result.skillEnergy) }}</b></div>
        <div class="member-line"><span>{{ translateUi('帮手奖励') }}</span><b>{{ result.helpingBonus }} {{ translateUi('层') }}</b></div>
        <p class="muted">
          {{
            translateUi(
              '技能食材、活力与扩锅采用期望状态近似，料理暴击保留概率分支。挥指按 26 种候选等概率估算；道具奖励单列，不自动使用。变身／模仿按队友等概率估算，抽到特殊宝可梦或复制技能时失败并使用能量填充S。'
            )
          }}
        </p>
      </article>
    </template>
    <div v-if="result" class="v6-section-stack roster-result-members">
      <article v-for="(member, idx) in members" v-show="member" :key="idx" class="card">
        <template v-if="member">
          <MemberCard
            :environment="calculationSettings"
            v-if="!props.editorOnly && slotResult[idx] && result"
            :poke-id="member.pokeId"
            :level="level ?? member.level"
            :nature="member.nature"
            :nature-minted="member.natureMinted"
            :subskills="member.subskills"
            :ingredient-slots="member.ingredientSlots"
            :skill-level="member.skillLevel"
            :mew-skill="member.mewSkill"
            :result="slotResult[idx]!"
            :carry-mode="member.tune.carryMode"
            :ribbon-hours="member.tune.ribbonHours"
            :helping-bonus="result.helpingBonus"
            :label="boxLabel(member)"
            :shiny="member.shiny"
          />
          <p v-else class="muted">
            {{ individualName(member.name, pokeById(member.pokeId)?.name)
            }}{{
              teamError
                ? translateUi('：队伍不符合限制，已暂停计算。')
                : ' ' + translateUi('在午睡岛，不计入产量。')
            }}
          </p>
        </template>
      </article>
    </div>
    <template v-if="!props.editorOnly && result && view === 'detail'">
      <article class="card stack">
        <h3>{{ translateUi('食材袋') }}</h3>
        <p v-if="!bagRows.length" class="muted">
          {{ translateUi('还没有入库食材。') }}
        </p>
        <p v-for="[name, n] in bagRows" :key="name">
          {{ gameText(name) }} ×{{ n }}
        </p>
      </article>
      <article class="card">
        <h3>{{ translateUi('三餐') }}</h3>
        <p class="muted">
          {{
            translateUi(
              '每天 08:00／12:00／18:00，最多每周 21 顿。餐点与睡眠重叠时无法做饭，请调整全局睡眠时间。'
            )
          }}
        </p>
        <p
          v-for="(meal, i) in result.meals.slice(
            0,
            settings.period === 'week' ? 21 : 3
          )"
          :key="i"
        >
          {{ translateUi('第') }}
          {{ Math.floor((meal.minute ?? 0) / 1440) + 1 }}
          {{ translateUi('天') }} {{ clockOf(meal.minute ?? 0) }} ·
          {{ gameText(recipeById(meal.recipeId)?.name ?? meal.name) }} ·
          {{ formatExpectation(meal.energy) }} {{ translateUi('· 锅') }}
          {{ meal.potSize }} {{ translateUi('· 暴击') }}
          {{ ((meal.critChance ?? 0) * 100).toFixed(1) }}%
        </p>
      </article>
    </template>

    <article
      v-else-if="!props.editorOnly && result && view === 'time'"
      class="card stack"
    >
      <h3>{{ translateUi('技能发动时点') }}</h3>
      <p v-if="!events.length" class="muted">
        {{ translateUi('本周期没有发动记录。') }}
      </p>
      <p v-for="(event, i) in events" :key="i" class="muted">
        {{ clockOf(event.minute) }} · {{ gameText(event.name) }} ·
        {{ kindLabel(event.kind) }}
      </p>
    </article>

    </div>
    </div>
    <p v-if="props.editorOnly && (teamError || roster.error)" class="amber" role="alert">{{ teamError || roster.error }}{{ translateUi('请调整队伍后计算。') }}</p>
    </template>
    <Dialog v-if="picking !== null" :title="translateUi('放入槽位') + ' ' + (picking + 1)" @close="picking = null">
        <p v-if="roster.error" class="amber" role="alert">
          {{ translateUi(roster.error) }}
        </p>
      <BoxPickerFilter :pokemon="box.withSpeciesData" v-slot="{ rows }">
        <button
          v-for="p in rows"
          :key="p.uid"
          class="data-row"
          type="button"
          :disabled="p.napping"
          @click="put(p.uid)"
        >
          <PokeSprite
            :id="p.pokeId"
            :name="boxLabel(p)"
            :shiny="p.shiny"
            :ribbon-hours="p.tune?.ribbonHours"
          />
          <span
            >{{ individualName(p.name, pokeById(p.pokeId)?.name) }} Lv.{{
              p.level
            }}{{ p.napping ? translateUi('（午睡岛）') : '' }}</span
          >
        </button>
      </BoxPickerFilter>
        <p v-if="!box.pokemon.length" class="muted">
          {{ translateUi('盒子是空的，可以用自定义。') }}
        </p>
        <p v-else-if="!box.withSpeciesData.length" class="muted">{{ translateUi('暂无满足条件的宝可梦') }}</p>
    </Dialog>

    <SpeciesSheet
      v-if="adding !== null"
      @close="adding = null"
      @pick="pickSpecies"
    />

    <Dialog v-if="editingDraft" variant="drawer"
      :title="translateUi(editing?.startsWith('custom-') ? '自定义面板' : '编辑个体')" @close="editing = null">
      <MemberEditor
        v-model="editingDraft"
        @copy="copySlot(roster.slots.indexOf(editing))"
        @remove="removeSlot(roster.slots.indexOf(editing))"
      />
      <template #footer>
        <button
          v-if="editing?.startsWith('custom-')"
          class="btn"
          type="button"
          :disabled="
            [151, 491].includes(editingDraft.pokeId) &&
            editingDraft.ingredientSlots[0] == null
          "
          @click="saveCustomToBox"
        >
          {{ translateUi('保存到盒子') }}
        </button>
        <button
          class="btn"
          type="button"
          :disabled="
            [151, 491].includes(editingDraft.pokeId) &&
            editingDraft.ingredientSlots[0] == null
          "
          @click="editing = null"
        >
          {{ translateUi('完成') }}
        </button>
      </template>
    </Dialog>
  </div>
</template>

<style scoped>
.team-quick h3 { margin:0 0 8px; }
.team-quick .quick-member { display:flex; align-items:center; width:100%; gap:10px; padding:6px 0; background:none; border:none; border-radius:0; text-align:left; color:var(--text); }
.quick-member + .quick-member { border-top:1px solid var(--line); }
.quick-label { min-width:0; flex:1; display:flex; flex-direction:column; gap:5px; overflow-wrap:anywhere; }
.quick-member b { color:var(--sage); }
.quick-actions { display:flex; gap:10px; margin-top:12px; }
.quick-actions button { flex:1; min-height:44px; }
.slot-strip { display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); gap:6px; }
.slot-strip button { display:flex; justify-content:center; align-items:center; min-width:0; height:60px; padding:4px; background:var(--card); border:1px solid var(--line); border-radius:var(--radius-control); color:var(--sage); font-size:20px; }
.slot-strip button.on { border-color:var(--amber); background:var(--ink-2); }
.roster-editor-slot { min-width: 0; display: flex; flex-direction: column; align-items: stretch; gap: 8px; }
.roster-editor-slot > .chip { align-self: flex-start; }
.roster-editor-member { min-width: 0; flex-wrap: nowrap; gap: 8px; align-items: center; }
.roster-editor-member > b { flex: 0 0 auto; }
.roster-editor-name { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; overflow-wrap: anywhere; }
.roster-editor-actions { min-width: 0; }
.roster-editor-actions > button { flex: 1 1 72px; min-height: 44px; }
.roster-result-members > .card { min-width: 0; }
</style>
