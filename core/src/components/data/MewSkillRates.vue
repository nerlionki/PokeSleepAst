<script setup lang="ts">
  import { MEW_DEFAULT_SKILL_ID, MEW_SKILLS } from '../../calc/mew';
  import { gameText, t } from '../../ui/i18n';
  import MainSkillIcon from '../shared/MainSkillIcon.vue';

  function formatRate(rate: number) {
    return `${Number((rate * 100).toFixed(2))}%`;
  }
  const sections = [
    { title: '初始习得主技能', skills: MEW_SKILLS.filter(skill => skill.id === MEW_DEFAULT_SKILL_ID) },
    { title: '可习得的主技能', skills: MEW_SKILLS.slice().sort((a, b) => b.rate - a.rate || a.id - b.id) },
  ];
</script>

<template>
  <section v-for="section in sections" :key="section.title" class="mew-rates">
    <h3>{{ t(section.title) }}</h3>
    <div class="mew-rate-row muted">
      <span>{{ t('技能') }}</span>
      <span class="mew-rate-value">{{ t('主技能发动率') }}</span>
    </div>
    <div v-for="skill in section.skills" :key="skill.id" class="mew-rate-row">
      <div class="mew-rate-name">
        <MainSkillIcon :id="skill.id" decorative />
        <span>{{ gameText(skill.name) }}</span>
      </div>
      <b class="mew-rate-value">{{ formatRate(skill.rate) }}</b>
    </div>
  </section>
</template>

<style scoped>
  .mew-rates {
    display: grid;
    gap: 0.25rem;
    margin-block: 1rem;
  }

  .mew-rate-row,
  .mew-rate-name {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  .mew-rate-row {
    justify-content: space-between;
    padding: 0.25rem 0;
  }

  .mew-rate-value {
    flex-shrink: 0;
  }
</style>
