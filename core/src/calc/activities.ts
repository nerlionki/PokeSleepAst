import { gameParameter } from '../resources/gameParameters'
import meta from '../data/meta.resource'
import type { CatalogV3 } from '../resources/modelV3'
import { normalizeActivityOverrides } from './legacyActivityOverrides'
import runtimeParameters from '../data/runtime-parameters.resource'
import extracted0 from '../data/runtime-contracts.resource'
import catalog from '../data/activities.resource'
import parameters from '../data/event-parameters.resource'
import mythical from '../data/mythical.resource'
import { actorSkill, skillFamilies } from './mainSkills'
import { foldText } from './text'
import { ingredientKey, migrateCatalogCounts, recipeKey } from './catalogIds'
import { SLEEP_STYLES, type SleepStyleRow } from './data'
import { bindRaeSleepStyle, raeSleepStyleId } from './sleepStyleIdentity'
import { hasResearchDpr, pendingResearchPokemon } from './researchAvailability'
import { NUMERIC_ACTIVITY_EFFECTS, validateActivityCatalog, validateActivityEffects, type NumericActivityField, type ActivityValues, type ActivityOverrides, type ActivityTarget, type ActivityRule, type RecipeEnergyModifier, type ActivityFeature, type ActivityDomain } from '../resources/activityModel'
export type { NumericActivityField, ActivityValues, ActivityOverrides, ActivityTarget, ActivityRule, RecipeEnergyModifier, ActivityFeature, ActivityDomain } from '../resources/activityModel'
const activities_localActivityDate_runtimeParameters = runtimeParameters.modules.activities.localActivityDate.values
const activities_offsetActivityDate_runtimeParameters = runtimeParameters.modules.activities.offsetActivityDate.values
const activities_createActivityContext_runtimeParameters = runtimeParameters.modules.activities.createActivityContext.values
const activities_activityDate_runtimeParameters = runtimeParameters.modules.activities.activityDate.values
const activities_activeActivities_runtimeParameters = runtimeParameters.modules.activities.activeActivities.values
const activities_activityValues_runtimeParameters = runtimeParameters.modules.activities.activityValues.values
export const EVENT_PARAMETERS = parameters
export const ACTIVITY_FIELDS = extracted0.modules.activities.ACTIVITY_FIELDS as Record<NumericActivityField, { label: string; kind: 'add' | 'multiply'; min: number; max: number; step: number | 'any' }>
export interface ActivitySpawn extends SleepStyleRow { unlockRank: number }
export interface MiniCandyBoost { exp: number, shards: number, dailyLimit: number }
export interface ActivityPhase { startsOn: string, endsOn: string, weekdays?: number[], rules: ActivityRule[], spawns?: ActivitySpawn[] }
export interface Activity extends ActivityPhase { id: string, name: string, source: string, priority: number, phases?: ActivityPhase[], stacking?: 'max', miniCandyBoost?: MiniCandyBoost, favoriteBerries?: Record<string, string>, features?: ActivityFeature[], tutorialEligible?: boolean }
export interface ActivityCatalog { schemaVersion: 1 | 2, modelVersion?: number, requiredCapabilities?: string[], version: string, activities: Activity[] }
export type PokemonUpTier = 'small' | 'mid' | 'large'
export type PokemonUpOverride = PokemonUpTier | 'none'
type ActivityRuleOverrides = Readonly<Record<string, Partial<Record<NumericActivityField, number>>>>
export interface ActivitySelection {
  startDate?: string
  overrides?: ActivityOverrides
  catalog?: ActivityCatalog
  teamPokemonIds?: number[]
  tutorial?: boolean
  measurementStartedAt?: string
  presetId?: string | null
  presetDate?: string
  pokemonUpTiers?: Readonly<Record<number, PokemonUpOverride>>
  presetRuleOverrides?: ActivityRuleOverrides
}
export interface ActivityContext extends ActivitySelection { startDate: string, catalog: ActivityCatalog }
export interface ResearchClock {
  realTime: number
  timezoneOffsetMinutes: number
  gameDay: string
  weekStart: string
  measurementStart?: string
  releaseCheck: 'realTime'
}
export interface ResearchActivitySelection extends ActivitySelection {
  clock?: ResearchClock
  includeUnreleasedPokemon?: boolean
  pendingPokemon?: number[]
}
export type ResearchActivityContext = ActivityContext & ResearchActivitySelection

export function researchActivity(selection?: ResearchActivitySelection, pending = selection?.pendingPokemon ?? pendingResearchPokemon()): ResearchActivityContext {
  const context = createActivityContext('research', selection)
  if (selection?.pendingPokemon === pending && context === selection) return context
  return {
    ...context,
    includeUnreleasedPokemon: selection?.includeUnreleasedPokemon === true,
    pendingPokemon: pending,
  }
}

// Capture before worker creation or download. The selected calendar date
// controls bonuses only. Unreleased species still use the real release list.
export function pinResearchInput<T extends { activity?: ResearchActivitySelection }>(options: T, now = new Date()) {
  const input = options.activity
  const gameDay = input?.startDate ?? createActivityContext('research', input, now).startDate
  const clock = input?.clock ?? {
    realTime: now.getTime(), timezoneOffsetMinutes: now.getTimezoneOffset(), gameDay,
    weekStart: offsetActivityDate(gameDay, -((new Date(gameDay).getUTCDay() + 6) % 7)),
    measurementStart: input?.measurementStartedAt, releaseCheck: 'realTime' as const,
  }
  const pendingPokemon = [...(input?.pendingPokemon ?? pendingResearchPokemon(clock.realTime))]
  return { ...options, activity: { ...input, startDate: gameDay, pendingPokemon, clock } }
}

// A continuation reuses its game day and release list. Explicit input
// changes still go through the caller's signature and availability checks.
export function researchTaskActivity(selection?: ResearchActivitySelection,
  saved?: ResearchActivitySelection, now = new Date()): ResearchActivityContext {
  const input = selection ?? saved
  const startDate = input?.startDate ?? saved?.startDate
  const context = createActivityContext('research', startDate ? { ...input, startDate } : input, now)
  const clock = saved?.clock ?? input?.clock
  const pending = input?.pendingPokemon ?? saved?.pendingPokemon ?? pendingResearchPokemon(clock?.realTime ?? now.getTime())
  return { ...context, ...(clock && {clock}), includeUnreleasedPokemon: input?.includeUnreleasedPokemon === true, pendingPokemon: [...pending] }
}

export function researchSleepStyles(base: readonly SleepStyleRow[], context: ResearchActivityContext) {
  const excluded = new Set(context.includeUnreleasedPokemon ? [] : context.pendingPokemon ?? pendingResearchPokemon())
  return activitySleepStyles(base, context).filter(style => hasResearchDpr(style) && !excluded.has(style.pokeId))
}

export function sameResearchAvailability(left?: ResearchActivitySelection, right?: ResearchActivitySelection) {
  return left?.includeUnreleasedPokemon === right?.includeUnreleasedPokemon
    && JSON.stringify(left?.pendingPokemon) === JSON.stringify(right?.pendingPokemon)
}
export interface ActivityPokemon { id: number, berryType: string, specialty: string, name?: string, mainSkill?: string, mainSkillId?: number }
const fields = Object.keys(NUMERIC_ACTIVITY_EFFECTS) as NumericActivityField[]
function validDate(value: unknown): value is string { return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value }
export function validateActivityOverrides(value: unknown): asserts value is ActivityOverrides { validateActivityEffects(value) }
export function parseActivityCatalog(value: unknown): ActivityCatalog { validateActivityCatalog(value); return JSON.parse(JSON.stringify(value)) as ActivityCatalog }
export const ACTIVITY_CATALOG = parseActivityCatalog(catalog)
export function localActivityDate(now = new Date()): string {
  const date = new Date(now)
  date.setHours(date.getHours() - (activities_localActivityDate_runtimeParameters.p001 as 4))
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}
export function offsetActivityDate(date: string, days: number): string {
  return new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, (activities_offsetActivityDate_runtimeParameters.p001 as 10))
}
const catalogV3 = (meta as { modelV3?: CatalogV3 }).modelV3
function stableRuleId(event: Activity, phase: ActivityPhase, index: number) {
  const phaseIndex = phase === event ? 0 : 1 + (event.phases?.indexOf(phase) ?? -1)
  return catalogV3?.ruleIds[event.id]?.[phaseIndex]?.[index]
}
export function activityRuleKey(event: Activity, phase: ActivityPhase, rule: ActivityRule, index: number) {
  const id = stableRuleId(event, phase, index)
  return id ? JSON.stringify([event.id, id]) : legacyRuleKey(event, phase, rule, index)
}
function legacyRuleKey(event: Activity, phase: ActivityPhase, rule: ActivityRule, index: number): string {
  const target = rule.target && { ...rule.target, types: rule.target.types?.map(activityType) }
  return JSON.stringify([event.id, phase.startsOn, phase.endsOn, phase === event, index,
    target, rule.conditions, rule.firstResearchOnly, Object.keys(rule.effects).sort()])
}

function catalogWithPresetEdits(catalog: ActivityCatalog, selection?: ActivitySelection): ActivityCatalog {
  if (!selection?.presetId || !selection.presetRuleOverrides || !Object.keys(selection.presetRuleOverrides).length) return catalog
  const edits = selection.presetRuleOverrides
  const apply = (event: Activity, phase: ActivityPhase) => phase.rules.map((rule, index) => {
    const overrides = edits[activityRuleKey(event, phase, rule, index)] ?? edits[legacyRuleKey(event, phase, rule, index)]
    if (!overrides) return rule
    const effects = { ...rule.effects }
    for (const key of fields) {
      const value = overrides[key]
      const limits = ACTIVITY_FIELDS[key]
      if (effects[key] != null && key !== 'encounterWeightMultiplier' && limits && typeof value === 'number'
        && Number.isFinite(value) && value >= limits.min && value <= limits.max
        && (key !== 'skillLevelBonus' || Number.isInteger(value))) effects[key] = value
    }
    return { ...rule, effects }
  })
  return { ...catalog, activities: catalog.activities.map(event => event.id !== selection.presetId ? event : {
    ...event, rules: apply(event, event), phases: event.phases?.map(phase => ({ ...phase, rules: apply(event, phase) })),
  }) }
}
/** Week origin is Monday 00:00; effects still switch at local 04:00. Research origin is the current game date. */
export function createActivityContext(period: 'day' | 'week' | 'research', selection?: ActivitySelection, now = new Date()): ActivityContext {
  if (selection?.catalog && selection.startDate) {
    const legacy = selection.overrides as Record<string, unknown> | undefined
    if (selection.presetRuleOverrides) {
      return { ...selection, presetRuleOverrides: undefined, startDate: selection.startDate, catalog: catalogWithPresetEdits(selection.catalog, selection),
        overrides: legacy ? normalizeActivityOverrides(legacy) : undefined }
    }
    return legacy && ['fixedNutBonus', 'nutRecipeEnergyMultiplier', 'extraNutEnergyMultiplier'].some(key => key in legacy)
      ? { ...selection, overrides: normalizeActivityOverrides(legacy) } as ActivityContext : selection as ActivityContext
  }
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  const measurement = selection?.measurementStartedAt ? new Date(selection.measurementStartedAt) : undefined
  if (measurement && !Number.isFinite(measurement.getTime())) throw new Error('睡眠测量开始时间无效')
  const gameDate = localActivityDate(period === 'research' && measurement ? measurement : now)
  const startDate = selection?.startDate ?? (period === 'week' ? offsetActivityDate(gameDate, -((new Date(gameDate).getUTCDay() + (activities_createActivityContext_runtimeParameters.p001 as 6)) % (activities_createActivityContext_runtimeParameters.p002 as 7))) : period === 'research' ? gameDate : today)
  if (!validDate(startDate)) throw new Error('活动模拟起始日期无效')
  const overrides = normalizeActivityOverrides(selection?.overrides ?? {})
  return { startDate, catalog: catalogWithPresetEdits(ACTIVITY_CATALOG, selection), overrides, teamPokemonIds: [...(selection?.teamPokemonIds ?? [])], tutorial: selection?.tutorial ?? false, measurementStartedAt: selection?.measurementStartedAt,
    presetId: selection?.presetId, presetDate: selection?.presetDate, pokemonUpTiers: selection?.pokemonUpTiers }
}
export function snapshotActivity<T extends { activity?: ActivitySelection, period?: 'day' | 'week' }>(value: T, period = value.period ?? 'day'): T & { activity: ActivityContext } {
  return { ...value, activity: createActivityContext(period, value.activity) }
}
// Callers may also supply restored contexts. Only reuse canonical dates.
const verifiedStarts = new WeakMap<ActivityContext, string>()
export function activityDate(context: ActivityContext, minute = activities_activityDate_runtimeParameters.p001): string {
  const reset = gameParameter(1001, activities_activityDate_runtimeParameters.p002)
  const days = Math.floor((minute - reset) / 1440)
  const start = context.startDate
  if (days === 0) {
    if (verifiedStarts.get(context) === start) return start
    if (validDate(start)) {
      verifiedStarts.set(context, start)
      return start
    }
  }
  return offsetActivityDate(start, days)
}
function active(phase: ActivityPhase, date: string) { return phase.startsOn <= date && date < phase.endsOn && (!phase.weekdays || phase.weekdays.includes(new Date(date).getUTCDay())) }
export function activityPhasesAt(event: Activity, date: string): ActivityPhase[] {
  return [event, ...(event.phases ?? []).filter(phase => active(phase, date))]
}
function selectedActivity(context: ActivityContext) {
  return context.presetId ? context.catalog.activities.find(event => event.id === context.presetId) : undefined
}
function activityRuleDate(context: ActivityContext, minute?: number) {
  const preset = selectedActivity(context)
  if (!preset) return activityDate(context, minute)
  return context.presetDate && validDate(context.presetDate) && active(preset, context.presetDate)
    ? context.presetDate : preset.startsOn
}
const activityType = (type: string) => type === '超能力' ? '超能' : type
function matches(target: ActivityTarget | undefined, island: string, pokemon?: ActivityPokemon) {
  const skill = pokemon?.mainSkill ? actorSkill(pokemon.mainSkill, pokemon.id, pokemon.mainSkillId) : undefined
  return (!target?.islands || target.islands.includes(island)) && (!target?.pokemonIds || !!pokemon && target.pokemonIds.includes(pokemon.id))
    && (!target?.pokemonNames || !!pokemon?.name && target.pokemonNames.includes(pokemon.name))
    && (!target?.types || !!pokemon && target.types.some(type => activityType(type) === activityType(pokemon.berryType))) && (!target?.specialties || !!pokemon && target.specialties.includes(pokemon.specialty))
    && (!target?.skillIds || !!skill && target.skillIds.includes(skill.id))
    && (!target?.skillFamilies || !!pokemon?.mainSkill && target.skillFamilies.some(family => {
      const members = skillFamilies?.[family]
      return members && skill ? members.includes(skill.id) : foldText(pokemon.mainSkill!).includes(foldText(family))
    }))
}
export function activeActivities(context: ActivityContext, minute = activities_activeActivities_runtimeParameters.p001): Activity[] {
  if (context.presetId === null) return []
  const preset = selectedActivity(context)
  if (preset) return !context.tutorial || preset.tutorialEligible === true ? [preset] : []
  const date = activityDate(context, minute)
  return context.catalog.activities.filter(event => active(event, date) && (!context.tutorial || event.tutorialEligible === true)).sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id))
}

export function hasSkillRateBoostActivity(context: ActivityContext, island: string, minute: number): boolean {
  if ((context.overrides?.skillRateMultiplier ?? 1) > 1) return true
  const date = activityRuleDate(context, minute)
  const weekday = new Date(date).getUTCDay()
  return activeActivities(context, minute).some(event =>
    [event, ...(event.phases ?? []).filter(phase => active(phase, date))].some(phase =>
      phase.rules.some(rule => (rule.effects.skillRateMultiplier ?? 1) > 1 &&
        (!rule.target?.islands || rule.target.islands.includes(island)) &&
        (!rule.conditions?.weekdays || rule.conditions.weekdays.includes(weekday)))))
}

export type ResearchCondition =
  | { all: ResearchCondition[] } | { any: ResearchCondition[] } | { not: ResearchCondition }
  | { weekday: number } | { session: number } | { member: number }
export function meetsCondition(condition: ResearchCondition, team: readonly number[], weekday: number, session: number): boolean {
  if ('all' in condition) return condition.all.every(child => meetsCondition(child, team, weekday, session))
  if ('any' in condition) return condition.any.some(child => meetsCondition(child, team, weekday, session))
  if ('not' in condition) return !meetsCondition(condition.not, team, weekday, session)
  if ('weekday' in condition) return condition.weekday === weekday
  if ('session' in condition) return condition.session === session
  return team.includes(condition.member)
}
const conditionsByRule = new WeakMap<ActivityRule, ResearchCondition>()
function appliesToResearch(rule: ActivityRule, context: ActivityContext, weekday: number, session: number) {
  if (!rule.firstResearchOnly && !rule.conditions) return true
  let condition = conditionsByRule.get(rule)
  if (!condition) {
    const all: ResearchCondition[] = []
    if (rule.firstResearchOnly) all.push({session: 0})
    if (rule.conditions?.weekdays) all.push({any: rule.conditions.weekdays.map(weekday => ({weekday}))})
    if (rule.conditions?.teamPokemonIdsAny) all.push({any: rule.conditions.teamPokemonIdsAny.map(member => ({member}))})
    condition = {all}
    conditionsByRule.set(rule, condition)
  }
  return meetsCondition(condition, context.teamPokemonIds ?? [], weekday, session)
}

/** Compare active rules before filtering by species, including competitors in the draw pool. */
export function sameResearchRules(context: ActivityContext, minute = 240): boolean {
  const date = activityRuleDate(context, minute)
  const weekday = new Date(date).getUTCDay()
  return activeActivities(context, minute).every(event =>
    activityPhasesAt(event, date).every(phase => phase.rules.every(rule =>
      appliesToResearch(rule, context, weekday, 0) === appliesToResearch(rule, context, weekday, 1))))
}

/** Boolean rules from older snapshots represent the original generic event UP. */
export function hasLegacyShinyUp(event: Activity, context: ActivityContext, island: string, pokemon: ActivityPokemon | undefined, session: number) {
  const date = activityRuleDate(context, 240)
  const weekday = new Date(date).getUTCDay()
  return [event, ...(event.phases ?? []).filter(phase => active(phase, date))].some(phase =>
    phase.rules.some(rule => rule.effects.shinyUp === true && matches(rule.target, island, pokemon)
      && appliesToResearch(rule, context, weekday, session)))
}
type ResolvedActivityValues = ActivityValues & { encounterModifier: number }
const valueCache = new WeakMap<ActivityContext, Map<string, ResolvedActivityValues>>()
/** User-selected planning convention: any applicable encounter UP enables the
 * special-encounter default. This is a default, not proof of an actual encounter.
 */
export function activityHasPokemonUp(context: ActivityContext, island: string): boolean {
  if (context.pokemonUpTiers && researchSleepStyles(SLEEP_STYLES, researchActivity(context)).some(style => {
    const override = context.pokemonUpTiers?.[style.pokeId]
    return style.island === island && override !== undefined && override !== 'none' && pokemonUpWeight(override) !== undefined
  })) return true
  const date = activityRuleDate(context)
  return activeActivities(context).some(event =>
    [event, ...(event.phases ?? []).filter(phase => active(phase, date))].some(phase =>
      phase.rules.some(rule => (rule.effects.encounterWeightMultiplier ?? 1) > 1
        && (!rule.target?.islands || rule.target.islands.includes(island))
        && (!rule.target?.pokemonIds || rule.target.pokemonIds.some(id => context.pokemonUpTiers?.[id] !== 'none')))))
}

function pokemonUpWeight(tier?: PokemonUpOverride) {
  if (tier === 'none') return EVENT_PARAMETERS.sleep.upWeights.normal ?? 1
  return tier === 'small' || tier === 'mid' || tier === 'large' ? EVENT_PARAMETERS.sleep.upWeights[tier] : undefined
}

function activityIngredientMap(input: Readonly<Record<string, number>>) {
  const { counts, unresolved } = migrateCatalogCounts(input, ingredientKey)
  if (Object.keys(unresolved).length) throw new Error(`活动食材引用无法解析或冲突：${Object.keys(unresolved).join('、')}`)
  return counts
}

function resolvedRecipeModifier(rule: RecipeEnergyModifier): RecipeEnergyModifier {
  return {
    ...rule,
    ...(rule.ingredientNames ? { ingredientNames: rule.ingredientNames.map(name => ingredientKey(name) ?? name) } : {}),
    ...(rule.recipeNames ? { recipeNames: rule.recipeNames.map(name => recipeKey(name) ?? name) } : {}),
  }
}

export interface ActivityNumericStep {
  field: NumericActivityField
  operation: 'add' | 'multiply' | 'min' | 'max'
  input: number
  before?: number
  after: number
  resolved?: number
}
export interface ActivityTrace {
  numeric?: ActivityNumericStep[]
  eventId: string, ruleId?: string, date: string, reason: 'matched' | 'target' | 'condition', fields: string[]
}
export function activityValues(context: ActivityContext, island: string, pokemon?: ActivityPokemon, minute = activities_activityValues_runtimeParameters.p001, fallback?: ActivityOverrides, researchSession = 0, trace?: ActivityTrace[]): ResolvedActivityValues {
  let cache = valueCache.get(context)
  if (!cache) { cache = new Map(); valueCache.set(context, cache) }
  const date = activityRuleDate(context, minute)
  const traceStart = trace?.length ?? 0
  const customWeight = pokemon ? pokemonUpWeight(context.pokemonUpTiers?.[pokemon.id]) : undefined
  const cacheKey = JSON.stringify([date, context.presetId, customWeight, island, pokemon ? [pokemon.id, pokemon.berryType, pokemon.specialty, pokemon.name, pokemon.mainSkill, pokemon.mainSkillId] : null, fallback, researchSession, context.teamPokemonIds ?? [], context.overrides, context.tutorial])
  const cached = cache.get(cacheKey)
  if (cached && !trace) return cached
  const values = Object.fromEntries(fields.map(key => [key, NUMERIC_ACTIVITY_EFFECTS[key] === 'add' ? 0 : 1])) as unknown as ResolvedActivityValues
  // Older complete snapshots use an implicit unit weight for unboosted encounters.
  const normalEncounterWeight = EVENT_PARAMETERS.sleep.upWeights.normal ?? 1
  let encounterModifier = normalEncounterWeight
  let encounterEvent = ''
  Object.assign(values, { eventMix: 'off', shinyUp: false, allRecipeCategories: false, fixedIngredientDrops: {}, extraIngredientEnergyMultipliers: {}, recipeEnergyModifiers: [], availableRecipeCategories: [], favoredBerries: [] })
  const touched = new Set<string>()
  const weekday = new Date(date).getUTCDay()
  const categorical = new Map<string, { priority: number, id: string }>()
  const maximum: Partial<Record<NumericActivityField, number>> = {}
  const maps: Record<string, Record<string, number>> = { fixedIngredientDrops: {}, extraIngredientEnergyMultipliers: {} }
  for (const event of activeActivities(context, minute)) {
    for (const phase of activityPhasesAt(event, date)) {
      for (const rule of phase.rules) {
        const reason = !matches(rule.target, island, pokemon) ? 'target'
          : !appliesToResearch(rule, context, weekday, researchSession) ? 'condition' : 'matched'
        const numeric: ActivityNumericStep[] | undefined = trace && trace.length < 200 ? [] : undefined
        if (numeric) trace!.push({ eventId: event.id, date, reason, numeric,
          ruleId: stableRuleId(event, phase, phase.rules.indexOf(rule)), fields: Object.keys(rule.effects) })
        if (reason !== 'matched') continue
        const encounterPriority = `${event.startsOn}:${event.id}`
        if (rule.effects.encounterWeightMultiplier != null && encounterPriority >= encounterEvent) {
          encounterEvent = encounterPriority
          encounterModifier = rule.effects.encounterWeightMultiplier
        }
        for (const key of fields) if (rule.effects[key] != null) {
          const n = rule.effects[key]!
          const before = event.stacking === 'max' ? maximum[key] : values[key]
          if (event.stacking === 'max') maximum[key] = maximum[key] == null ? n : key === 'helpIntervalMultiplier' ? Math.min(maximum[key]!, n) : Math.max(maximum[key]!, n)
          else values[key] = NUMERIC_ACTIVITY_EFFECTS[key] === 'add' ? values[key] + n : values[key] * n
          if (numeric) numeric.push({
            field: key, input: n, before,
            operation: event.stacking === 'max' ? (key === 'helpIntervalMultiplier' ? 'min' : 'max')
              : NUMERIC_ACTIVITY_EFFECTS[key] === 'add' ? 'add' : 'multiply',
            after: event.stacking === 'max' ? maximum[key]! : values[key],
          })
          touched.add(key)
        }
        for (const key of ['fixedIngredientDrops', 'extraIngredientEnergyMultipliers'] as const) {
          const ingredientMap = rule.effects[key]
          if (!ingredientMap) continue
          for (const [name, number] of Object.entries(activityIngredientMap(ingredientMap))) {
            if (event.stacking === 'max') maps[key]![name] = Math.max(maps[key]![name] ?? number, number)
            else values[key][name] = key === 'fixedIngredientDrops' ? (values[key][name] ?? 0) + number : (values[key][name] ?? 1) * number
          }
          touched.add(key)
        }
        for (const rawModifier of rule.effects.recipeEnergyModifiers ?? []) {
          const modifier = resolvedRecipeModifier(rawModifier)
          const previous = values.recipeEnergyModifiers.find(row => row.id === modifier.id)
          if (previous) {
            const selector = (row: RecipeEnergyModifier) => JSON.stringify([row.ingredientNames, row.recipeNames, row.categories])
            if (selector(previous) !== selector(modifier)) throw new Error(`活动料理加成 ${modifier.id} 的条件冲突`)
            previous.multiplier = event.stacking === 'max' ? Math.max(previous.multiplier, modifier.multiplier) : previous.multiplier * modifier.multiplier
          } else values.recipeEnergyModifiers.push({ ...modifier })
          touched.add('recipeEnergyModifiers')
        }
        if (rule.effects.shinyUp != null) {
          values.shinyUp ||= rule.effects.shinyUp
          touched.add('shinyUp')
        }
        for (const key of ['eventMix', 'allRecipeCategories', 'availableRecipeCategories', 'favoredBerries'] as const) if (rule.effects[key] != null) {
          const previous = categorical.get(key)
          if (previous?.priority === event.priority && previous.id !== event.id && JSON.stringify(values[key]) !== JSON.stringify(rule.effects[key])) throw new Error(`活动 ${key} 存在同优先级冲突，请调整配置`)
          Object.assign(values, { [key]: rule.effects[key] }); touched.add(key); categorical.set(key, { priority: event.priority, id: event.id })
        }
      }
    }
  }
  for (const key of fields) if (maximum[key] != null) values[key] = NUMERIC_ACTIVITY_EFFECTS[key] === 'add' ? values[key] + maximum[key]! : values[key] * maximum[key]!
  for (const key of ['fixedIngredientDrops', 'extraIngredientEnergyMultipliers'] as const) for (const [name, number] of Object.entries(maps[key]!)) values[key][name] = key === 'fixedIngredientDrops' ? (values[key][name] ?? 0) + number : (values[key][name] ?? 1) * number
  for (const [key, value] of Object.entries(fallback ?? {})) if (!touched.has(key)) Object.assign(values, { [key]: value })
  Object.assign(values, context.overrides)
  // Keep the legacy global scalar in automatic mode and preserve preset species rates in manual mode.
  const legacyGlobalWeight = context.presetId === undefined ? context.overrides?.encounterWeightMultiplier : undefined
  values.encounterModifier = customWeight ?? legacyGlobalWeight
    ?? (encounterEvent ? encounterModifier : fallback?.encounterWeightMultiplier ?? normalEncounterWeight)
  if (context.overrides?.allRecipeCategories === false) values.availableRecipeCategories = []
  else if (values.allRecipeCategories) values.availableRecipeCategories = ['curry', 'salad', 'dessert']
  values.allRecipeCategories = values.availableRecipeCategories.length === 3
  for (const key of fields) if (!Number.isFinite(values[key])) throw new Error(`活动叠加后的 ${key} 无效`)
  // Detach structured overrides from caller-owned settings before caching.
  for (const key of ['fixedIngredientDrops', 'extraIngredientEnergyMultipliers'] as const) values[key] = Object.freeze(activityIngredientMap(values[key]))
  values.recipeEnergyModifiers = values.recipeEnergyModifiers.map(row => Object.freeze(resolvedRecipeModifier(row)))
  values.availableRecipeCategories = [...values.availableRecipeCategories]
  values.favoredBerries = [...values.favoredBerries]
  Object.freeze(values.availableRecipeCategories); Object.freeze(values.favoredBerries); Object.freeze(values.recipeEnergyModifiers)
  Object.freeze(values)
  if (!trace) cache.set(cacheKey, values)
  else for (let i = traceStart; i < trace.length; i++) {
    for (const step of trace[i]!.numeric ?? []) step.resolved = values[step.field]
  }
  return values
}

export function activityFeatures(context: ActivityContext, domain?: ActivityDomain, minute = 240, island?: string) {
  return activeActivities(context, minute).flatMap(event => (event.features ?? []).filter(feature => (!domain || feature.domains.includes(domain)) && (!feature.islands || island != null && feature.islands.includes(island))))
}
export function activityFeatureDescription(feature: ActivityFeature) {
  const description = feature.parameters?.simulationDescription
  return typeof description === 'string' ? description : feature.description
}
export function assertActivitySupported(context: ActivityContext, domain: ActivityDomain, minute = 240, island?: string, researchSession = 0) {
  // Research features describe rewards and side activities. Draw eligibility
  // comes from researchSleepStyles (release, linkage and DPR), not feature
  // completeness. Keep the actual encounter rules and bonuses in activityValues.
  if (domain === 'research') return
  const pending = activityFeatures(context, domain, minute, island).filter(feature => {
    return feature.status !== 'informational' && !(feature.parameters?.firstResearchOnly === true && researchSession > 0)
  })
  if (pending.length) throw new Error(pending.map(feature => `${feature.name}：${feature.description}`).join('；'))
}
export function activityRecipeCategories(values: ActivityValues, selected: string) {
  if (values.availableRecipeCategories.length) return values.availableRecipeCategories
  return selected === 'all' ? ['curry', 'salad', 'dessert'] : [selected]
}

/** Activity rows replace only their matching island/style; the bundled pool is never mutated. */
export function activitySleepStyles(base: readonly SleepStyleRow[], context = createActivityContext('research')): SleepStyleRow[] {
  const phases = activeActivities(context).flatMap(event => [event, ...(event.phases ?? []).filter(phase => active(phase, activityRuleDate(context)))])
  // Event-only mythical encounters are recorded in the Pokédex, outside the simulated pool.
  const ordinary = (style: SleepStyleRow) => !Object.hasOwn(mythical, style.pokeId)
  const spawns = phases.flatMap(phase => phase.spawns ?? []).filter(ordinary).map(bindRaeSleepStyle).filter(row => row != null)
  if (!spawns.length) return base.filter(style => !style.limited && ordinary(style))
  const overrides = new Set(spawns.map(style => `${style.island}:${style.raeStyleId}`))
  return [...base.filter(style => !style.limited && ordinary(style) && !overrides.has(`${style.island}:${raeSleepStyleId(style)}`)), ...spawns]
}

/** undefined means a legacy what-if catalog; null means a configured event is currently unavailable. */
export function activityMiniCandyBoost(context: ActivityContext): MiniCandyBoost | null | undefined {
  const active = activeActivities(context).filter(event => event.miniCandyBoost)
  if (active.length) return active.at(-1)!.miniCandyBoost!
  return context.catalog.activities.some(event => event.miniCandyBoost) ? null : undefined
}

/** Only the guaranteed berry is supplied; other choices stay under user control. */
/** Calendar limits only. Inventory, EXP and shard constraints remain in candyPlan. */
export function candyBoostCalendar(context: ActivityContext, days: number, used: Readonly<Record<string, number>> = {}) {
  if (!Number.isSafeInteger(days) || days < 0 || days > 366) throw new RangeError('days')
  return Array.from({ length: days }, (_, day) => {
    const minute = gameParameter(1001, activities_activityDate_runtimeParameters.p002) + day * 1440
    const date = activityDate(context, minute)
    const event = activeActivities(context, minute).filter(entry => entry.miniCandyBoost).at(-1)
    const boost = event?.miniCandyBoost
    const remaining = Math.max(0, (boost?.dailyLimit ?? 0) - Math.max(0, Math.floor(used[date] ?? 0)))
    return { date, eventId: event?.id, kind: event && catalogV3?.candyKinds[event.id], boost, remaining }
  })
}
export function activityBerrySettings<T extends { island: string, berries: string[] }>(settings: T, context: ActivityContext, minute = 240): T {
  const configured = activityValues(context, settings.island, undefined, minute).favoredBerries
  const legacy = activeActivities(context, minute).map(event => event.favoriteBerries?.[settings.island]).filter((name): name is string => !!name).at(-1)
  const berries = configured.length ? configured : legacy ? [legacy] : []
  if (!berries.length) return settings
  return { ...settings, berries: [...berries, ...settings.berries.filter(name => !berries.includes(name))].slice(0, 3) }
}
