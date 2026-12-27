import { createSplitRewards, isRewardKind, rewardLabels, validRewardSession, type RewardKind, type RewardSession } from './splitRewards'
import runtimeParameters from '../data/runtime-parameters.resource'
import ruleCatalogs from '../data/rule-catalogs.resource'
import ruleParameters from '../data/rule-parameters.resource'
import clientFactoryDefaults from '../data/client-defaults.resource'
import { cloneData } from './dataClone'
import { researchActivity, researchSleepStyles, activityValues, type ResearchActivitySelection } from './activities'
import { researchTaskActivity, sameResearchRules } from './activities'
import { activityEfficiencyIsland } from './babyEfficiency'
import type { IslandId, SleepType } from '../types'
import { ISLANDS, SLEEP_STYLES, type SleepStyleRow } from './data'
import { familyOf } from './candyPlan'
import { BABY_POKEMON_IDS, babyEfficiencyIslands, babyEfficiencyPokemonName, efficiencyDrawState, efficiencyIslands, EFFICIENCY_SLEEP_TYPES, MAX_EFFICIENCY_DROWSY_POWER, normalizeBabyEfficiencyPokemonId, type EfficiencyIsland, type EfficiencyPrecision } from './babyEfficiency'
import { createDrawStateKey, efficiencyRandom, efficiencyRewardsAfterResearch, efficiencySamplingPool, sampleEfficiencyTargets, simulateEfficiencySlots, type EfficiencySimulation } from './babyEfficiencyDraw'
import { drowsyPower, encounterCount, rankStrength, RANK_ORDER, styleUnlockIndex } from './sleep'
import { raeSleepStyleId, resolveSleepStyleRef, type SleepStyleRef } from './sleepStyleIdentity'
import { normalizeEventMix, type EventMix } from './sleepRules'
const factory_splitSleep_config_clientFactoryDefaults = clientFactoryDefaults.modules.factory_splitSleep
const splitSleep_config_ruleCatalogs = ruleCatalogs.modules.splitSleep
const splitSleep_normalizeSplitOptions_ruleParameters = ruleParameters.modules.splitSleep.normalizeSplitOptions
const splitSleep_validateSplitOptions_ruleParameters = ruleParameters.modules.splitSleep.validateSplitOptions
const splitSleep_splitSleepSteps_runtimeParameters = runtimeParameters.modules.splitSleep.splitSleepSteps.values


export interface SplitTarget {
  kind: 'baby' | 'catch' | 'candy' | 'style' | RewardKind
  pokeId: number
  style: SleepStyleRef
  countWeight: number
  candyWeight: number
  probabilityWeight: number
  statistic?: 'expectation' | 'first-hit'
}
export interface SplitOptions {
  campTicket?: boolean
  activity?: ResearchActivitySelection
  island: IslandId
  strength: number
  targets: SplitTarget[]
  sleepType: SleepType | 'all'
  eventMult: number
  eventMix: EventMix | boolean
  iterations: number
  precision?: EfficiencyPrecision
}
export function newSplitTarget(kind: SplitTarget['kind'], pokeId: number, style: SleepStyleRef = ''): SplitTarget {
  const subject = isRewardKind(kind) ? { pokeId: 0, style: '' } : { pokeId, style: resolveSleepStyleRef(style) ?? style }
  return { kind, ...subject, ...cloneData(factory_splitSleep_config_clientFactoryDefaults.newSplitTarget) }
}
export function defaultSplitOptions(): SplitOptions {
  const options = cloneData(factory_splitSleep_config_clientFactoryDefaults["defaultSplitOptions"]) as unknown as SplitOptions
  return { ...options, precision: options.precision ?? 'low' }
}
export function splitTargetKey(target: SplitTarget) {
  if (isRewardKind(target.kind)) return target.kind
  if (target.kind === 'style') return `style:${resolveSleepStyleRef(target.style) ?? target.style}`
  return `${target.kind}:${target.kind === 'candy' ? familyOf(target.pokeId) : normalizeBabyEfficiencyPokemonId(target.pokeId)}`
}
export function splitTargetStatus(target: SplitTarget, island: IslandId, strength: number, activity?: ResearchActivitySelection) {
  if (isRewardKind(target.kind)) return {
    label: rewardLabels[target.kind], namedStyle: undefined, available: true, unlocked: true, unlockStrength: null, reason: '',
  }
  const internalId = target.kind === 'style' ? resolveSleepStyleRef(target.style) : undefined
  const matches = (row: SleepStyleRow) => !row.limited && row.pokeId === target.pokeId && raeSleepStyleId(row) === internalId
  const style = internalId == null ? undefined : researchSleepStyles(SLEEP_STYLES, researchActivity(activity)).find(row => row.island === island && matches(row))
  const available = target.kind === 'style' ? !!style
    : babyEfficiencyIslands(target.pokeId, undefined, activity, target.kind === 'candy' ? 'candy' : 'catch').some(row => row.id === island)
  const unlockStrength = style ? rankStrength(island, RANK_ORDER[styleUnlockIndex(island, style)]!) : null
  const unlocked = available && (target.kind !== 'style' || (unlockStrength != null && strength >= unlockStrength))
  const namedStyle = style ?? (internalId == null ? undefined : SLEEP_STYLES.find(matches))
  const label = target.kind !== 'style' ? babyEfficiencyPokemonName(target.pokeId) : namedStyle ? `${namedStyle.name} ${namedStyle.stars}★ ${namedStyle.styleName}` : String(target.style)
  const reason = !available ? '当前岛屿无此普通研究目标，请更换岛屿或移除目标' : !unlocked ? `未达到解锁能量 ${unlockStrength!.toLocaleString('zh-CN')}，当前权重为 0` : ''
  return { label, namedStyle, available, unlocked, unlockStrength, reason }
}
function validTarget(target: SplitTarget): boolean {
  if (!target || (!isRewardKind(target.kind) && !['baby', 'catch', 'candy', 'style'].includes(target.kind))) return false
  if (![target.countWeight, target.candyWeight, target.probabilityWeight].every(n => Number.isFinite(n) && n >= 0)) return false
  if (target.statistic != null && !['expectation', 'first-hit'].includes(target.statistic)) return false
  if (isRewardKind(target.kind)) return true
  return target.kind !== 'style' ? BABY_POKEMON_IDS.includes(normalizeBabyEfficiencyPokemonId(target.pokeId))
    : Number.isSafeInteger(target.pokeId) && target.pokeId > 0 && (typeof target.style === 'string' ? target.style.length > 0 : resolveSleepStyleRef(target.style) != null)
}
/** Preserve valid saved preferences without carrying corrupt data into a worker. */
export function normalizeSplitOptions(saved?: Partial<SplitOptions> | null): SplitOptions {
  const value = { ...defaultSplitOptions(), ...saved }
  if (!ISLANDS.some(row => row.id === value.island)) value.island = 'greengrass'
  if (!Number.isSafeInteger(value.strength) || value.strength < 0) value.strength = 0
  if (value.sleepType !== 'all' && !EFFICIENCY_SLEEP_TYPES.includes(value.sleepType)) value.sleepType = 'all'
  if (!Number.isFinite(value.eventMult) || value.eventMult <= 0 || value.eventMult > splitSleep_normalizeSplitOptions_ruleParameters.maxEventMultiplier) value.eventMult = 1
  if (!splitSleep_config_ruleCatalogs.normalizeSplitOptionsList0.values.includes(value.eventMix)) value.eventMix = false
  if (!Number.isInteger(value.iterations) || value.iterations < splitSleep_normalizeSplitOptions_ruleParameters.minIterations || value.iterations > splitSleep_normalizeSplitOptions_ruleParameters.maxIterations) value.iterations = splitSleep_normalizeSplitOptions_ruleParameters.defaultIterations
  if (value.campTicket != null && typeof value.campTicket !== 'boolean') value.campTicket = false
  if (value.precision == null || !['low', 'medium', 'high'].includes(value.precision)) value.precision = defaultSplitOptions().precision
  const seen = new Set<string>()
  value.targets = (Array.isArray(saved?.targets) ? saved.targets : []).filter(validTarget).flatMap((target): SplitTarget[] => {
    if (isRewardKind(target.kind)) return [{ ...target, pokeId: 0, style: '' }]
    if (target.kind === 'style') return [{ ...target, style: resolveSleepStyleRef(target.style) ?? target.style }]
    const normalized = { ...target, pokeId: normalizeBabyEfficiencyPokemonId(target.pokeId) }
    if (normalized.kind !== 'baby') return [normalized]
    return [{ ...normalized, kind: 'catch' }, { ...normalized, kind: 'candy' }]
  }).filter(target => {
    const key = splitTargetKey(target)
    if (seen.has(key)) return false
    seen.add(key); return true
  })
  return value
}
export type SplitMetricKind = 'count' | 'candy' | 'probability' | RewardKind
export interface SplitMetric { targetIndex: number, kind: SplitMetricKind, label: string, weight: number }
export function splitMetrics(options: SplitOptions): SplitMetric[] {
  return options.targets.flatMap<SplitMetric>((target, targetIndex) => {
    const status = splitTargetStatus(target, options.island, options.strength, options.activity)
    // Single-value objectives share the existing count weight and its resource default.
    if (isRewardKind(target.kind)) return [{ targetIndex, kind: target.kind, label: status.label, weight: target.countWeight }]
    if (target.kind === 'style') return [{ targetIndex, kind: target.statistic === 'expectation' ? 'count' : 'probability', label: status.label, weight: status.unlocked ? target.probabilityWeight : 0 }]
    const count = { targetIndex, kind: 'count' as const, label: `${status.label} · 只数`, weight: target.countWeight }
    const candy = { targetIndex, kind: 'candy' as const, label: `${status.label} · 家族糖果`, weight: target.candyWeight }
    return target.kind === 'catch' ? [count] : target.kind === 'candy' ? [candy] : [count, candy]
  })
}
export function validateSplitOptions(options: SplitOptions): string | null {
  if (options.campTicket != null && typeof options.campTicket !== 'boolean') return '请选择是否使用露营券'
  if (options.precision != null && !['low', 'medium', 'high'].includes(options.precision)) return '请选择计算精度'
  if (!ISLANDS.some(row => row.id === options.island)) return '请选择有效岛屿'
  if (!Number.isSafeInteger(options.strength) || options.strength < 0) return '卡比兽能量需为非负安全整数'
  if (!Array.isArray(options.targets) || !options.targets.length || options.targets.some(target => !validTarget(target))) return '请添加有效目标，权重需为非负有限数'
  if (new Set(options.targets.map(splitTargetKey)).size !== options.targets.length) return '请移除重复目标'
  if (options.targets.some(target => !splitTargetStatus(target, options.island, options.strength, options.activity).available)) return '存在当前岛屿不适用的目标，请更换岛屿或移除目标'
  if (options.sleepType !== 'all' && !EFFICIENCY_SLEEP_TYPES.includes(options.sleepType)) return '请选择有效睡眠类型'
  if ((!Number.isFinite(options.eventMult) || options.eventMult <= 0 || options.eventMult > splitSleep_validateSplitOptions_ruleParameters.maxEventMultiplier) || !splitSleep_config_ruleCatalogs.validateSplitOptionsList0.values.includes(options.eventMix)) return '请选择有效活动设置'
  if ((options.precision ?? 'low') === 'low' && (!Number.isInteger(options.iterations) || options.iterations < splitSleep_validateSplitOptions_ruleParameters.minIterations || options.iterations > splitSleep_validateSplitOptions_ruleParameters.maxIterations)) return '模拟次数需为 100–100000 的整数'
  if (drowsyPower(splitSleep_validateSplitOptions_ruleParameters.minIterations, options.strength, options.eventMult) > MAX_EFFICIENCY_DROWSY_POWER) return '整觉睡意之力超过 50 亿，请降低能量或活动倍率'
  if (!splitMetrics(options).some(metric => metric.weight > 0)) return '所有指标的有效权重均为 0，请调整能量、目标或权重'
  return null
}
export interface SplitSleep { score: number, sleepType: SleepType, power: number, encounters: number }
export interface SplitCandidate { sleeps: SplitSleep[], values: number[], score: number | null }
export interface SplitOptimum { value: number, indices: number[] }
export interface SplitResult {
  options: SplitOptions
  metrics: SplitMetric[]
  maxima: number[]
  candidates: SplitCandidate[]
  combined: SplitOptimum
  whole: SplitOptimum
  individual: SplitOptimum[]
}
interface SessionMetric { count: number, probability: number, candies: number[] }
interface Session extends SessionMetric { second: SessionMetric, camp?: SessionMetric }
export const SPLIT_CHECKPOINT_VERSION = 14
export interface SplitCheckpoint { version: typeof SPLIT_CHECKPOINT_VERSION, signature: string, clock?: ResearchActivitySelection['clock'], startDate?: string, pendingPokemon?: number[], completed: number, sessions: Session[][], rewards?: RewardSession[] }
export interface SplitRequest { splitOptions: SplitOptions, checkpoint?: SplitCheckpoint }
export type SplitMessage = { type: 'checkpoint', checkpoint: SplitCheckpoint } | { type: 'progress', completed: number, total: number } | { type: 'result', result: SplitResult } | { type: 'error', message: string }
export function splitScore(values: number[], maxima: number[], metrics: SplitMetric[]): number | null {
  // Normalize weights before summing to avoid overflow for large, finite user inputs.
  const scale = Math.max(0, ...metrics.map((metric, i) => maxima[i]! > 0 ? metric.weight : 0))
  if (!scale) return null
  let sum = 0, weights = 0
  metrics.forEach((metric, i) => {
    if (maxima[i]! <= 0 || metric.weight <= 0) return
    const weight = metric.weight / scale
    sum += weight * values[i]! / maxima[i]!; weights += weight
  })
  return weights ? sum / weights : null
}
export function splitOptimum(values: (number | null)[]): SplitOptimum {
  let value = 0
  for (const next of values) if (next != null && next > value) value = next
  return { value, indices: value > 0 ? values.flatMap((next, index) => next != null && Math.abs(next - value) < 1e-12 ? [index] : []) : [] }
}

function scoreSplitCandidates(candidates: SplitCandidate[], maxima: number[], metrics: SplitMetric[]) {
  const scored = candidates.map(candidate => ({ ...candidate, score: splitScore(candidate.values, maxima, metrics) }))
  return {
    candidates: scored,
    combined: splitOptimum(scored.map(candidate => candidate.score)),
    whole: splitOptimum(scored.map(candidate => candidate.sleeps.length === 1 ? candidate.score : null)),
  }
}

/** Cache and ranking share the same draws even when the user changes only weights. */
export function splitDrawOptions(options: SplitOptions): SplitOptions {
  return { ...options, targets: options.targets.map(target => ({
    ...target, countWeight: 0, candyWeight: 0, probabilityWeight: 0,
  })) }
}

export function rescoreSplitResult(result: SplitResult, options: SplitOptions): SplitResult {
  const targets = result.options.targets.map((target, index) => ({
    ...target,
    countWeight: options.targets[index]!.countWeight,
    candyWeight: options.targets[index]!.candyWeight,
    probabilityWeight: options.targets[index]!.probabilityWeight,
  }))
  const scoredOptions = { ...result.options, targets }
  const metrics = splitMetrics(scoredOptions)
  return { ...result, options: scoredOptions, metrics, ...scoreSplitCandidates(result.candidates, result.maxima, metrics) }
}
/** At fixed energy only the unlocked styles are needed, in the same order as the search curve. */
function fixedPool(island: EfficiencyIsland, strength: number) {
  return island.styles.filter(row => row.unlockStrength <= Math.max(1, strength))
    .sort((a, b) => Math.max(1, a.unlockStrength) - Math.max(1, b.unlockStrength))
}
// The three reward targets are projections of one research task.
function splitTasks(options: SplitOptions) {
  const first = options.targets.findIndex(target => isRewardKind(target.kind))
  return options.targets.filter((target, i) => i === first || !isRewardKind(target.kind))
}
export function splitStateCount(options: SplitOptions) {
  return splitTasks(options).length * 100 * (options.sleepType === 'all' ? EFFICIENCY_SLEEP_TYPES.length : 1)
}

/** User-approved 100-score search; DPR/rewards stay in the existing shared model. */
export function* splitSleepSteps(request: SplitRequest): Generator<SplitCheckpoint, SplitResult> {
  const context = researchTaskActivity(request.splitOptions.activity, request.checkpoint && { clock: request.checkpoint.clock, startDate: request.checkpoint.startDate, pendingPokemon: request.checkpoint.pendingPokemon })
  const effects = activityValues(context, request.splitOptions.island, undefined, (splitSleep_splitSleepSteps_runtimeParameters.p001 as 240), { drowsyPowerMultiplier: request.splitOptions.eventMult, eventMix: normalizeEventMix(request.splitOptions.eventMix) })
  const options: SplitOptions = { ...JSON.parse(JSON.stringify(request.splitOptions)), activity: context, eventMult: effects.drowsyPowerMultiplier, eventMix: effects.eventMix }
  const error = validateSplitOptions(options)
  if (error) throw new Error(error)
  options.targets = options.targets.map(target => target.kind === 'style' ? { ...target, style: resolveSleepStyleRef(target.style) ?? target.style } : target)
  const precision = options.precision ?? 'low'
  const iterations = precision === 'low' ? options.iterations : 1
  const signature = JSON.stringify({ ...options, activity: { ...context, pendingPokemon: undefined } }) + (options.campTicket ? ":camp-v1" : "")
  let checkpoint = request.checkpoint
  if (checkpoint && (checkpoint.version !== SPLIT_CHECKPOINT_VERSION || checkpoint.signature !== signature)) throw new Error('拆觉规则或参数已变化，请重新计算')
  if (checkpoint && JSON.stringify(checkpoint.pendingPokemon) !== JSON.stringify(context.pendingPokemon)) checkpoint = undefined
  const types = options.sleepType === 'all' ? EFFICIENCY_SLEEP_TYPES : [options.sleepType]
  const tasks = splitTasks(options)
  const total = splitStateCount(options)
  if (checkpoint && (!Number.isInteger(checkpoint.completed) || checkpoint.completed < 0 || checkpoint.completed > total || checkpoint.sessions.length !== tasks.length)) throw new Error('拆觉检查点无效，请重新计算')
  const sessions: Session[][] = checkpoint ? JSON.parse(JSON.stringify(checkpoint.sessions)) : tasks.map(() => [])
  const rewardIndex = tasks.findIndex(target => isRewardKind(target.kind))
  const rewards = rewardIndex < 0 ? undefined : [...(checkpoint?.rewards ?? [])]
  const rewardAt = rewards && createSplitRewards(options, context)
  let completed = checkpoint?.completed ?? 0
  const precedingCounts = options.campTicket ? 10 : 9
  const reuseDraw = !options.campTicket && sameResearchRules(context)
  const validSession = (session?: SessionMetric) => Boolean(session && Number.isFinite(session.count) && session.count >= 0
    && Number.isFinite(session.probability) && session.probability >= 0 && session.probability <= 1
    && Array.isArray(session.candies) && session.candies.length === precedingCounts
    && session.candies.every(value => Number.isFinite(value) && value >= 0))
  if (checkpoint) {
    for (let i = 0; i < completed; i++) {
      const targetIndex = Math.floor(i / (100 * types.length))
      const offset = i % (100 * types.length)
      if (targetIndex === rewardIndex) {
        if (!validRewardSession(rewards?.[offset])) throw new Error('拆觉检查点无效，请重新计算')
        continue
      }
      const session = sessions[targetIndex]?.[offset]
      if (!session || !validSession(session) || !validSession(session.second) || (options.campTicket && !validSession(session.camp))) {
        throw new Error('拆觉检查点无效，请重新计算')
      }
    }
  }
  const startTarget = Math.floor(completed / (100 * types.length))
  const preparedTargets = tasks.map((target, targetIndex) => {
    if (targetIndex < startTarget || isRewardKind(target.kind)) return undefined
    const status = splitTargetStatus(target, options.island, options.strength, context)
    const base = efficiencyIslands(target.pokeId, target.kind === 'style' ? target.style : undefined, context, target.kind === 'candy' ? 'candy' : undefined).find(row => row.id === options.island)!
    const statistic: 'first-hit' | 'expectation' = target.kind === 'style' && target.statistic !== 'expectation' ? 'first-hit' : 'expectation'
    const island = activityEfficiencyIsland(base, context)
    const secondIsland = reuseDraw ? island : activityEfficiencyIsland(base, context, 1)
    const pool = fixedPool(island, options.strength)
    const secondPool = reuseDraw ? pool : fixedPool(secondIsland, options.strength)
    const keyOf = createDrawStateKey(), cache = new Map<string, EfficiencySimulation>()
    return {
      status, statistic, cache, keyOf,
      draw(type: SleepType, power: number, encounters: number, campTicket: boolean, second: boolean) {
        return {
          ...efficiencyDrawState(second ? secondIsland : island, { groups: second ? secondPool : pool, encounters }, type, options.eventMix, power),
          campTicket,
        }
      },
    }
  })
  const simulationsFor = (target: NonNullable<(typeof preparedTargets)[number]>, type: SleepType, power: number,
    encounters: number, campTicket: boolean, second: boolean) => {
    if (!target.status.unlocked) return
    const draw = target.draw(type, power, encounters, campTicket, second)
    const key = target.keyOf(draw)
    const known = target.cache.get(key)
    if (known) return known
    if (precision !== 'low' || preparedTargets.length === 1 || !draw.buckets.some(row => row.catch > 0 || row.candy > 0)) {
      const result = simulateEfficiencySlots(draw, iterations, efficiencyRandom(42), precision, target.statistic)
      target.cache.set(key, result)
      return result
    }
    const selection = efficiencySamplingPool(draw.buckets)
    const group = [{ target, draw, key }]
    for (const other of preparedTargets) {
      if (!other?.status.unlocked || other === target) continue
      const otherDraw = other.draw(type, power, encounters, campTicket, second)
      if (draw.power !== otherDraw.power || draw.otherSlots !== otherDraw.otherSlots ||
        selection !== efficiencySamplingPool(otherDraw.buckets) ||
        !otherDraw.buckets.some(row => row.catch > 0 || row.candy > 0)) continue
      const otherKey = other.keyOf(otherDraw)
      if (!other.cache.has(otherKey)) group.push({ target: other, draw: otherDraw, key: otherKey })
    }
    const results = sampleEfficiencyTargets(group.map(entry => entry.draw), iterations)
    group.forEach((entry, index) => entry.target.cache.set(entry.key, results[index]!))
    return results[0]!
  }
  for (const [targetIndex, target] of preparedTargets.entries()) {
    if (targetIndex < startTarget) continue
    for (let score = 1; score <= (splitSleep_splitSleepSteps_runtimeParameters.p003 as 100); score++) {
      for (const [typeIndex, type] of types.entries()) {
        const offset = (score - 1) * types.length + typeIndex
        if (targetIndex * 100 * types.length + offset < completed) continue
        const power = drowsyPower(score, options.strength, options.eventMult)
        const encounters = encounterCount(options.island, power)
        if (!target) {
          // A second sleep of this score can only follow the complementary score.
          const previous = drowsyPower((splitSleep_splitSleepSteps_runtimeParameters.p006 as 100) - score, options.strength, options.eventMult)
          const before = encounterCount(options.island, previous) + Number(!!options.campTicket)
          rewards![offset] = rewardAt!(type, power, encounters, before)
          completed++
          continue
        }
        const simulate = (campTicket: boolean, second = false): SessionMetric => {
          const simulation = simulationsFor(target, type, power, encounters, campTicket, second)
          return simulation ? {
            count: simulation.catch / iterations,
            probability: simulation.hitRuns / iterations,
            candies: Array.from({ length: precedingCounts }, (_, before) => efficiencyRewardsAfterResearch(simulation!, before).candy / iterations),
          } : { count: 0, probability: 0, candies: Array(precedingCounts).fill(0) }
        }
        // Same score and sleep type only. Pairing selects the candy entry by prior encounter count.
        const first = simulate(false)
        const second = reuseDraw ? { ...first, candies: first.candies.slice() } : simulate(false, true)
        const session: Session = { ...first, second }
        if (options.campTicket) session.camp = simulate(true)
        sessions[targetIndex]![offset] = session
        completed++
      }
      yield { version: SPLIT_CHECKPOINT_VERSION, signature, clock: context.clock, startDate: context.startDate, pendingPokemon: context.pendingPokemon, completed, sessions, rewards }
    }
    target?.cache.clear()
    preparedTargets[targetIndex] = undefined
  }
  const taskIndices = options.targets.map(target => tasks.indexOf(target))
  const metrics = splitMetrics(options), candidates: SplitCandidate[] = []
  const sleep = (score: number, sleepType: SleepType): SplitSleep => {
    const power = drowsyPower(score, options.strength, options.eventMult)
    return { score, sleepType, power, encounters: encounterCount(options.island, power) }
  }
  const add = (first: number, firstType: number, secondType?: number) => {
    const sleeps = [sleep(first, types[firstType]!)]
    if (secondType != null) sleeps.push(sleep((splitSleep_splitSleepSteps_runtimeParameters.p006 as 100) - first, types[secondType]!))
    const firstIndex = (first - 1) * types.length + firstType
    const secondIndex = secondType == null ? undefined : ((splitSleep_splitSleepSteps_runtimeParameters.p007 as 99) - first) * types.length + secondType
    const values = metrics.map(metric => {
      if (isRewardKind(metric.kind)) {
        const a = rewards![firstIndex]!.first
        const b = secondIndex == null ? undefined : rewards![secondIndex]!.second
        const shards = a.shards + (b?.shards ?? 0)
        const exp = a.researchExp + (b?.researchExp ?? 0)
        return metric.kind === 'shards' ? shards : metric.kind === 'researchExp' ? exp : shards + exp
      }
      const rows = sessions[taskIndices[metric.targetIndex]!]!
      const normalFirst = rows[firstIndex]!
      const a = options.campTicket ? normalFirst.camp! : normalFirst
      const b = secondIndex == null ? null : rows[secondIndex]?.second
      if (!a || (secondType != null && !b)) throw new Error('拆觉检查点缺少研究结果，请重新计算')
      if (metric.kind === 'count') return a.count + (b?.count ?? 0)
      if (metric.kind === 'probability') return b ? 1 - (1 - a.probability) * (1 - b.probability) : a.probability
      return a.candies[0]! + (b?.candies[sleeps[0]!.encounters + Number(!!options.campTicket)] ?? 0)
    })
    candidates.push({ sleeps, values, score: null })
  }
  for (let a = 1; a <= (splitSleep_splitSleepSteps_runtimeParameters.p008 as 100); a++) for (let ta = 0; ta < types.length; ta++) {
    if (a === (splitSleep_splitSleepSteps_runtimeParameters.p009 as 100)) add(a, ta)
    else for (let tb = 0; tb < types.length; tb++) add(a, ta, tb)
  }
  const individual = metrics.map((metric, index) => options.targets[metric.targetIndex]!.kind === 'style' && !splitTargetStatus(options.targets[metric.targetIndex]!, options.island, options.strength, options.activity).unlocked
    ? { value: 0, indices: [] } : splitOptimum(candidates.map(candidate => candidate.values[index]!)))
  const maxima = individual.map(optimum => optimum.value)
  return { options, metrics, maxima, individual, ...scoreSplitCandidates(candidates, maxima, metrics) }
}
