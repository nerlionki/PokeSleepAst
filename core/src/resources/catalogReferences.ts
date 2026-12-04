type CatalogIngredient = { id: number; name: string }
type RecipeReference = { id?: number; name: string; ingredients: { id?: number; name: string; count: number }[] }
export const UNIFIED_CATALOG_CAPABILITY = 'unified-pokedex-skills'

export function validatePokemonCatalog(data: Record<string, unknown>, capabilities: readonly string[]) {
  const pokemon = data['pokedex.json'] as {
    id: number; name: string; status?: string; mainSkillId?: number; evolution?: { next?: number; previous?: number }
  }[]
  const skills = (data['skill-tables.json'] as { modules: { mainSkills: { MAIN_SKILLS: { id: number; model?: unknown }[] } } }).modules.mainSkills.MAIN_SKILLS
  const ids = new Set(pokemon.map(row => row.id))
  const skillsById = new Map(skills.map(row => [row.id, row]))
  const announcements = (data['meta.json'] as { announcedContent?: Record<string, unknown> }).announcedContent
  const hasCatalogAnnouncements = Object.entries(announcements ?? {}).some(([key, value]) =>
    key !== 'activities' && key !== 'sources' && Array.isArray(value) && value.length > 0)
  const unified = capabilities.includes(UNIFIED_CATALOG_CAPABILITY)
  if ((!unified && (pokemon.some(row => row.status === 'partial') || skills.some(row => row.model === null)))
    || (unified && hasCatalogAnnouncements) || ids.size !== pokemon.length) throw new Error('游戏资料目录版本不兼容')
  for (const row of pokemon) {
    if (!Number.isSafeInteger(row.id) || row.id <= 0 || typeof row.name !== 'string' || !row.name ||
      (row.status != null && row.status !== 'partial') ||
      (row.mainSkillId != null && (!skillsById.has(row.mainSkillId) || row.status !== 'partial' && skillsById.get(row.mainSkillId)?.model === null)) ||
      [row.evolution?.next, row.evolution?.previous].some(id => id != null && !ids.has(id))) throw new Error('宝可梦目录引用无效')
  }
}

export function resolveRecipeReferences<T extends RecipeReference>(recipes: T[], ingredients: CatalogIngredient[], legacyIds: Readonly<Record<string, number>>) {
  const ingredientIds = new Map(ingredients.map(row => [row.id, row]))
  const ingredientNames = new Map(ingredients.map(row => [row.name, row.id]))
  if (ingredientIds.size !== ingredients.length) throw new Error('食材目录 ID 重复')
  const recipeIds = new Set<number>()
  return recipes.map(recipe => {
    const id = recipe.id ?? legacyIds[recipe.name]
    if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0 || recipeIds.has(id)) throw new Error(`食谱 ID 无效或重复：${recipe.name}`)
    recipeIds.add(id)
    return {
      ...recipe,
      id,
      ingredients: recipe.ingredients.map(ingredient => {
        const ingredientId = ingredient.id ?? ingredientNames.get(ingredient.name)
        if (ingredientId === undefined || !ingredientIds.has(ingredientId)) throw new Error(`食谱食材引用无效：${recipe.name} / ${ingredient.name}`)
        const canonical = ingredientIds.get(ingredientId)!
        return { ...ingredient, id: ingredientId, name: canonical.name }
      }),
    }
  })
}

export function validateCatalogReferences(data: Record<string, unknown>) {
  const ingredients = data['ingredients.json'] as CatalogIngredient[]
  const recipes = data['recipes.json'] as RecipeReference[]
  const compatibility = data['compatibility-maps.json'] as { modules?: { raeImage?: { MEAL_ID?: Record<string, number> } } }
  resolveRecipeReferences(recipes, ingredients, compatibility?.modules?.raeImage?.MEAL_ID ?? {})
}
