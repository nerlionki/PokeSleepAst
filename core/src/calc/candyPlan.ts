import runtimeParameters from '../data/runtime-parameters.resource'
import clientFactoryDefaults from '../data/client-defaults.resource'
import extracted0 from '../data/client-defaults.resource'
import { cloneData } from './dataClone'
import { newUid } from './uid'
import { ACTIVITY_CATALOG, EVENT_PARAMETERS, candyBoostCalendar, activityMiniCandyBoost, activityValues, createActivityContext, assertActivitySupported, type ActivityContext, type ActivitySelection } from './activities'
import growth from '../data/growth-meta.resource'
import legacyStockKeys from '../data/legacy-candy-stock-keys.resource'
import type { BoxPokemon } from '../types'
import { NATURES, NEUTRAL_NATURE, natureByName, pokeById } from './data'
import { effectiveNature } from './natureLabels'
import { candyExpAtLevel, shardsTo } from './xp'
const candyPlan_config_extracted0 = extracted0.modules.candyPlan
const factory_candyPlan_config_clientFactoryDefaults = clientFactoryDefaults.modules.factory_candyPlan
const candyPlan_calculateCandy_runtimeParameters = runtimeParameters.modules.candyPlan.calculateCandy.values


export type CandyNature = 'flat' | 'up' | 'down'
export type CandyMethod = 'target' | 'manual'

export interface CandyRow {
  id: string
  pokeId: number
  method: CandyMethod
  start: number
  target: number
  use: number
  useAll: boolean
  nature: CandyNature
  remaining: number | null
}

export interface CandyResult {
  candies: number
  shards: number
  level: number
  missing: number
  unused: number
  nextRemaining?: number
  error?: string
}

// Maintained in SleepAstCore src/data/event-parameters.json: exp, shards and quota.
export const CANDY_BOOSTS = EVENT_PARAMETERS.candyBoosts

export type CandyBoostId = keyof typeof CANDY_BOOSTS
export const CANDY_PLAN_MODES = ['normal', 'christmas', 'mini'] as const satisfies readonly CandyBoostId[]

/** Candy Boost tab is an anytime planner, independent of the event calendar. */
export const CANDY_PLANNING_ACTIVITY: ActivityContext = {
  // A complete empty-calendar context keeps the runtime from substituting today's events.
  startDate: '1970-01-01',
  catalog: { schemaVersion: 1, version: 'candy-planning-no-activities-v1', activities: [] },
}

export function candyBoostPolicy(mode: CandyBoostId, activity?: ActivitySelection) {
  const base = CANDY_BOOSTS[mode]
  if (mode !== 'mini') return { ...base, quota: base.quota ?? Infinity }
  const event = activityMiniCandyBoost(createActivityContext('research', activity))
  return { ...base, exp: event?.exp ?? base.exp, shards: event?.shards ?? base.shards, quota: Infinity }
}

const MAX_LEVEL = (candyPlan_config_extracted0.MAX_LEVEL as 70)
const curves = growth.exp as Record<string, number[]>
const expTypes = growth.expType as Record<string, number>
const families = growth.family as Record<string, string>
const evolves = growth.evolve as Record<string, number[]>

export function familyOf(pokeId: number): string {
  return families[String(pokeId)] ?? String(pokeId)
}

/** 旧版本缺少家族映射的库存键；用户确认同家族取最大值，迁移后移除旧键。
 * 仅处理已知旧键，不能将全部库存键当作宝可梦 ID（它们通常是家族 ID）。
 */
export function migrateCandyStocks(stocks: Record<string, number>): Record<string, number> {
  const next = { ...stocks }
  for (const key of legacyStockKeys) {
    if (!Object.hasOwn(next, key)) continue
    const family = familyOf(Number(key))
    if (family === key) continue
    next[family] = Math.max(next[family] ?? 0, next[key]!)
    delete next[key]
  }
  return next
}

export function evolutionLevels(pokeId: number): number[] {
  return evolves[String(pokeId)] ?? []
}

export const CANDY_PRESETS = cloneData(candyPlan_config_extracted0.CANDY_PRESETS)

/** Pure Box-to-planning conversion; identity is supplied by the caller. */
export function createCandyRowFromBox(pokemon: BoxPokemon, id: string): CandyRow {
  const nature = natureByName(effectiveNature(pokemon))
  const start = Math.min(MAX_LEVEL, Math.max(1, pokemon.level))
  return {
    id,
    pokeId: pokemon.pokeId,
    method: (factory_candyPlan_config_clientFactoryDefaults["createCandyRowFromBox_method"] as "target"),
    start,
    target: CANDY_PRESETS.find((lv) => lv > start) ?? start,
    use: (factory_candyPlan_config_clientFactoryDefaults["createCandyRowFromBox_use"] as 50),
    useAll: (factory_candyPlan_config_clientFactoryDefaults["createCandyRowFromBox_useAll"] as false),
    nature: nature.up === 'exp' ? 'up' : nature.down === 'exp' ? 'down' : 'flat',
    remaining: pokemon.tune?.exp || null,
  }
}

/** UI compatibility boundary: random identity stays outside the conversion. */
export function candyRowFromBox(pokemon: BoxPokemon): CandyRow {
  return createCandyRowFromBox(pokemon, newUid())
}

function curveOf(pokeId: number): number[] {
  return curves[String(expTypes[String(pokeId)] ?? 1)] ?? curves['1']
}

function levelGap(exp: number[], level: number): number {
  if (level >= MAX_LEVEL) return 0
  return (exp[level + 1] ?? 0) - (exp[level] ?? 0)
}

export function calculateCandy(row: CandyRow, mode: CandyBoostId, useOverride?: number, activity?: ActivitySelection, island = '',
  eventBudget?: { exp: number, shards: number, balance: number }): CandyResult {
  const boost = eventBudget ?? candyBoostPolicy(mode, activity)
  const poke = pokeById(row.pokeId)
  if (!poke) return { candies: 0, shards: 0, level: row.start, missing: 0, unused: 0, error: '请选择宝可梦' }
  assertActivitySupported(createActivityContext('research', activity), 'candy', 240, island)
  const effects = activityValues(createActivityContext('research', activity), island, poke)
  if (!Number.isInteger(row.start) || row.start < 1 || row.start > MAX_LEVEL) {
    return { candies: 0, shards: 0, level: row.start, missing: 0, unused: 0, error: '当前等级需在 1–70' }
  }
  const exp = curveOf(row.pokeId)
  const required = levelGap(exp, row.start)
  const remaining = row.remaining ?? required
  if (remaining > required || remaining < (required === 0 ? 0 : 1)) {
    return { candies: 0, shards: 0, level: row.start, missing: 0, unused: 0, error: '升级还需 EXP 超出本级范围' }
  }
  const use = useOverride ?? row.use
  if (row.method === 'target' && (!Number.isInteger(row.target) || row.target < row.start || row.target > MAX_LEVEL)) {
    return { candies: 0, shards: 0, level: row.start, missing: 0, unused: 0, error: `目标等级需在 ${row.start}–${MAX_LEVEL}` }
  }
  const useLimit = mode === 'mini' ? Infinity : candyPlan_calculateCandy_runtimeParameters.p001 as number
  if (row.method === 'manual' && (!Number.isSafeInteger(use) || use < 0 || use > useLimit)) {
    const error = mode === 'mini' ? '使用糖果需为非负整数' : '使用糖果需为 0–100000 的整数'
    return { candies: 0, shards: 0, level: row.start, missing: 0, unused: 0, error }
  }

  let level = row.start
  let current = (exp[level] ?? 0) + (required - remaining)
  let candies = 0
  let shards = 0
  const nature = (row.nature === 'up' ? NATURES.find(nature => nature.up === 'exp')?.name
    : row.nature === 'down' ? NATURES.find(nature => nature.down === 'exp')?.name : NEUTRAL_NATURE) ?? NEUTRAL_NATURE
  while (level < MAX_LEVEL && (row.method === 'target' ? level < row.target : candies < use)) {
    const cost = shardsTo(level + 1) * boost.shards * effects.candyShardMultiplier
    if (eventBudget && shards + cost > eventBudget.balance) break
    shards += cost
    current += candyExpAtLevel(level, nature, boost.exp * effects.candyExpMultiplier)
    candies += 1
    while (level < MAX_LEVEL && current >= (exp[level + 1] ?? Infinity)) level += 1
  }
  return {
    candies,
    shards,
    level,
    missing: 0,
    ...(eventBudget && { nextRemaining: Math.max(0, (exp[level + 1] ?? current) - current) }),
    unused: row.method === 'manual' ? Math.max(0, use - candies) : 0,
  }
}

export function planCandy(rows: CandyRow[], stocks: Record<string, number>, mode: CandyBoostId, activity?: ActivitySelection, island = '') {
  activity = createActivityContext('research', activity)
  const used: Record<string, number> = {}
  let candies = 0
  let shards = 0
  let missing = 0
  const results = rows.map((row) => {
    const family = familyOf(row.pokeId)
    const stock = stocks[family] ?? 0
    const consumed = used[family] ?? 0
    const left = Math.max(0, stock - consumed)
    const result = calculateCandy(row, mode, row.method === 'manual' && row.useAll ? left : undefined, activity, island)
    if (result.error) return result
    result.missing = Math.max(0, consumed + result.candies - stock) - Math.max(0, consumed - stock)
    used[family] = consumed + result.candies
    candies += result.candies
    shards += result.shards
    missing += result.missing
    return result
  })
  const policy = candyBoostPolicy(mode, activity)
  const quota = policy.quota
  return {
    results,
    candies,
    shards,
    missing,
    over: Math.max(0, candies - quota),
    invalid: results.filter((row) => row.error).length,
    quota,
  }
}

// The standalone planner has no event clock, budget or daily allowance.
export function freeCandyPlans(rows: CandyRow[], stocks: Record<string,number>) {
  return CANDY_PLAN_MODES.map(mode => ({
    mode, ...planCandy(rows, stocks, mode, CANDY_PLANNING_ACTIVITY), quota: Infinity, over: 0,
  }))
}

// Allocate a requested quantity, not EXP or shard costs. Only dates belonging
// to the selected V3 event consume its allowance. Missing kinds stay unknown.
export function allocateEventCandy(
  context: ActivityContext, days: number, eventId: string, kind: 'standard' | 'mini',
  requests: readonly { id: string, pokeId: number, candies: number }[],
  stocks: Readonly<Record<string, number>>, used: Readonly<Record<string, number>> = {},
  capacity?: (id: string, date: string, count: number) => number,
) {
  const quantity = (n: number) => {
    if (!Number.isSafeInteger(n) || n < 0) throw new RangeError('Candy quantity')
    return n
  }
  const calendar = candyBoostCalendar(context, days, used).filter(day => day.eventId === eventId && day.kind === kind)
  for (const day of calendar) quantity(used[day.date] ?? 0)
  const ids = new Set<string>()
  const inventory = new Map<string, number>()
  let index = 0
  const rows = requests.map(request => {
    if (!request.id || ids.has(request.id) || !pokeById(request.pokeId)) throw new Error('Invalid candy request')
    ids.add(request.id)
    const family = String(familyOf(request.pokeId))
    const stock = inventory.get(family) ?? quantity(stocks[family] ?? 0)
    const requested = quantity(request.candies)
    const available = Math.min(stock, requested)
    let left = available
    const allocations: { date: string, candies: number }[] = []
    while (index < calendar.length && left > 0) {
      const day = calendar[index]!
      if (!day.remaining) { index++; continue }
      const limit = Math.min(day.remaining, left)
      const candies = capacity ? quantity(capacity(request.id, day.date, limit)) : limit
      if (candies > limit) throw new RangeError('Candy capacity')
      if (candies > 0) allocations.push({ date: day.date, candies })
      day.remaining -= candies
      left -= candies
      if (!day.remaining) index++
      if (candies < limit) break
    }
    const allocated = available - left
    inventory.set(family, stock - allocated)
    return { id: request.id, allocations, allocated, missingStock: requested - available,
      overLimit: index >= calendar.length ? left : 0, overBudget: index < calendar.length ? left : 0 }
  })
  return { rows, calendar }
}

export function candyEvents(kind: 'mini' | 'standard') {
  return ACTIVITY_CATALOG.activities.flatMap(event => {
    if (!event.miniCandyBoost) return []
    const context = createActivityContext('day', { startDate: event.startsOn })
    const days = (Date.parse(event.endsOn) - Date.parse(event.startsOn)) / 86400000
    const calendar = candyBoostCalendar(context, days).filter(day => day.eventId === event.id && day.kind === kind)
    return calendar.length ? [{ event, context, days, calendar, kind }] : []
  }).sort((a,b) => b.event.startsOn.localeCompare(a.event.startsOn))
}

// Carry the actual level and remaining EXP across game days. Daily effects
// must not retroactively change the cost of yesterday's candy.
export function planEventCandy(selection: ReturnType<typeof candyEvents>[number], rows: CandyRow[],
  stocks: Record<string, number>, used: Record<string, number>, budget?: number) {
  const { event, context, days, kind } = selection
  const mode = kind === 'mini' ? 'mini' : 'christmas'
  const progress = new Map<string, CandyResult>()
  let balance = budget ?? Infinity
  let spent = 0
  const byId = new Map(rows.map(row => [row.id, row]))
  const requests = rows.map(row => {
    const stock = stocks[familyOf(row.pokeId)] ?? 0
    const result = calculateCandy(row, mode, row.useAll && row.method === 'manual' ? stock : undefined, context, '',
      { ...event.miniCandyBoost!, balance: Infinity })
    return { id: row.id, pokeId: row.pokeId, candies: result.candies }
  })
  const result = allocateEventCandy(context, days, event.id, kind, requests, stocks, used, (id, date, limit) => {
    const row = byId.get(id)!
    const previous = progress.get(id)
    const snapshot = { ...context, startDate: date }
    const next = calculateCandy({ ...row, method: 'manual', useAll: false,
      start: previous?.level ?? row.start, remaining: previous?.nextRemaining ?? row.remaining },
      mode, limit, snapshot, '', { ...event.miniCandyBoost!, balance })
    spent += next.shards
    balance -= next.shards
    progress.set(id, next)
    return next.candies
  })
  return { ...result, spent, scheduled: result.rows.reduce((n,r) => n + r.allocated, 0),
    byDay: result.calendar.map(day => ({ ...day, allocated: result.rows.reduce((n,r) =>
      n + (r.allocations.find(a => a.date === day.date)?.candies ?? 0), 0) })) }
}
