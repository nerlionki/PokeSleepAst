<script setup lang="ts">
import { gameText } from '../../ui/i18n'
import type { RecipeDisplayRow } from '../../calc/recipeCatalog'
import DrawerSheet from '../shared/DrawerSheet.vue'
import RecipeDetails from './RecipeDetails.vue'
defineProps<{ recipe: RecipeDisplayRow; level?: number; editableLevel?: boolean }>()
const emit = defineEmits<{ close: []; 'update:level': [level: number] }>()
</script>

<template>
  <DrawerSheet :title="gameText(recipe.name)" @close="emit('close')">
    <RecipeDetails :recipe="recipe" :level="level" :editable-level="editableLevel" @update:level="emit('update:level', $event)" />
  </DrawerSheet>
</template>
