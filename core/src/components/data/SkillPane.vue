<script setup lang="ts">
  import { t as translateUi, gameText } from '../../ui/i18n';
  import clientDefaults from '../../data/client-defaults.resource';

  import { computed, shallowRef } from 'vue';
  import { useRoute, useRouter } from 'vue-router';
  import { POKEDEX_CATALOG, SUBSKILLS } from '../../calc/data';
  import {
    MAIN_SKILL_CATALOG,
    SKILL_GROUPS,
    catalogSkillForPokemon,
    type MainSkillCatalogEntry
  } from '../../calc/mainSkills';
  import { MEW_OWNER_SKILL_ID } from '../../calc/mew';
  import { RARITY_LABEL, SUBSKILL_NOTES } from '../../calc/skills';
  import { textHit } from '../../calc/text';
  import DataRow from '../shared/DataRow.vue';
  import DrawerSheet from '../shared/DrawerSheet.vue';
  import PokeSprite from '../shared/PokeSprite.vue';
  import MainSkillIcon from '../shared/MainSkillIcon.vue';
  import SubskillIcon from '../shared/SubskillIcon.vue';
  import SkillLevels from './SkillLevels.vue';
  import MewSkillRates from './MewSkillRates.vue';
  const components_data_SkillPane_config_clientDefaults =
    clientDefaults.modules.components_data_SkillPane;

  const props = defineProps<{ q: string }>();
  const part = shallowRef<'main' | 'sub'>(
    components_data_SkillPane_config_clientDefaults[
      'partInitial'
    ] as unknown as 'main' | 'sub'
  );
  const open = shallowRef(
    components_data_SkillPane_config_clientDefaults['openInitial']
  );
  const route = useRoute();
  const router = useRouter();
  const detailId = computed<number | null>({
    get: () =>
      MAIN_SKILL_CATALOG.some(skill => skill.id === Number(route.query.skill))
        ? Number(route.query.skill)
        : null,
    set: value => {
      const query = { ...route.query };
      if (value == null) delete query.skill;
      else query.skill = String(value);
      void (value == null ? router.replace({ query }) : router.push({ query }));
    }
  });

  function matches(skill: MainSkillCatalogEntry) {
    return textHit(
      [
        skill.name,
        gameText(skill.name),
        skill.group,
        skill.summary,
        skill.detail,
        ...skill.aliases
      ].join(' '),
      props.q
    );
  }

  const groups = computed(() =>
    SKILL_GROUPS.map(name => ({
      name,
      skills: MAIN_SKILL_CATALOG.filter(
        skill => skill.group === name && matches(skill)
      )
    })).filter(group => group.skills.length)
  );

  const shown = computed(() =>
    groups.value.reduce((sum, group) => sum + group.skills.length, 0)
  );
  const subs = computed(() =>
    SUBSKILLS.filter(item =>
      textHit(`${item.name} ${SUBSKILL_NOTES[item.id] ?? ''}`, props.q)
    )
  );
  const detail = computed(
    () => MAIN_SKILL_CATALOG.find(skill => skill.id === detailId.value) ?? null
  );
  const holders = computed(() => {
    if (!detail.value) return [];
    return POKEDEX_CATALOG.filter(poke => catalogSkillForPokemon(poke)?.id === detail.value?.id);
  });

  function toggle(id: number) {
    open.value = open.value === id ? 0 : id;
  }
</script>

<template>
  <div class="stack">
    <div class="seg">
      <button
        type="button"
        :class="{ on: part === 'main' }"
        @click="part = 'main'"
      >
        {{ translateUi('主技能') }}
      </button>
      <button
        type="button"
        :class="{ on: part === 'sub' }"
        @click="part = 'sub'"
      >
        {{ translateUi('副技能') }}
      </button>
    </div>

    <template v-if="part === 'main'">
      <p class="muted">{{ shown }} {{ translateUi('个主技能') }}</p>
      <section v-for="group in groups" :key="group.name" class="stack">
        <h3 class="skill-group">{{ translateUi(group.name) }}</h3>
        <article v-for="skill in group.skills" :key="skill.id" class="acc">
          <DataRow
            :title="skill.name"
            :subtitle="
              skill.maxLevel == null ? '' : translateUi('最高 Lv.{arg1}', { arg1: String(skill.maxLevel) })
            "
            @click="toggle(skill.id)"
          >
            <template #lead>
              <MainSkillIcon :id="skill.id" :name="skill.name" decorative />
            </template>
            <template #trail>
              <span class="data-row-chev">{{
                open === skill.id ? '⌃' : '›'
              }}</span>
            </template>
          </DataRow>
          <div v-if="open === skill.id" class="acc-body plain">
            <p>{{ gameText(skill.summary) }}</p>
            <SkillLevels
              v-if="skill.levels.length"
              :columns="skill.columns"
              :levels="skill.levels"
            />
            <p v-else class="muted">
              {{ translateUi('这个技能没有逐级数值。') }}
            </p>
            <button
              class="btn ghost"
              type="button"
              @click="detailId = skill.id"
            >
              {{ translateUi('查看说明') }}
            </button>
          </div>
        </article>
      </section>
    </template>

    <div v-else class="sub-list">
      <article v-for="item in subs" :key="item.id" class="sub-line">
        <header>
          <div class="sub-name">
            <SubskillIcon :id="item.id" decorative /><strong>{{
              gameText(item.name)
            }}</strong>
          </div>
          <span class="chip" :class="`rarity-${item.rarity}`">{{
            translateUi(RARITY_LABEL[item.rarity as keyof typeof RARITY_LABEL])
          }}</span>
        </header>
        <p>{{ gameText(SUBSKILL_NOTES[item.id] ?? '') }}</p>
      </article>
      <p v-if="!subs.length" class="muted">
        {{ translateUi('没有匹配的副技能。') }}
      </p>
    </div>

    <DrawerSheet
      v-if="detail"
      :title="gameText(detail.name)"
      @close="detailId = null"
    >
      <p>{{ gameText(detail.detail ?? detail.summary) }}</p>
      <SkillLevels
        v-if="detail.levels.length"
        :columns="detail.columns"
        :levels="detail.levels"
      />
      <template v-for="table in detail.extra ?? []" :key="table.title">
        <h3>{{ translateUi(table.title) }}</h3>
        <SkillLevels :columns="table.columns" :levels="table.levels" />
      </template>
      <MewSkillRates v-if="detail.id === MEW_OWNER_SKILL_ID" />
      <h3>{{ translateUi('会这个技能的宝可梦') }}</h3>
      <p v-if="!holders.length" class="muted">
        {{ translateUi('图鉴里没有对应名字。') }}
      </p>
      <div v-else class="poke-wall poke-wall-auto">
        <div v-for="poke in holders" :key="poke.id" class="poke-wall-cell">
          <PokeSprite :id="poke.id" :name="poke.name" />
          <span>{{ gameText(poke.name) }}</span>
        </div>
      </div>
    </DrawerSheet>
  </div>
</template>
