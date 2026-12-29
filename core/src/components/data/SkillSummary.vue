<script setup lang="ts">
import { t as translateUi, gameText } from '../../ui/i18n'
import type { MainSkillCatalogEntry } from '../../calc/mainSkills'
import SkillLevels from './SkillLevels.vue'
defineProps<{ skill: MainSkillCatalogEntry; showTitle?: boolean }>()
const emit = defineEmits<{ detail: [id: number] }>()
</script>

<template>
  <div class="stack">
    <h3 v-if="showTitle">{{ gameText(skill.name) }}</h3>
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
              @click="emit('detail', skill.id)"
            >
              {{ translateUi('查看说明') }}
            </button>
          </div>
</template>
