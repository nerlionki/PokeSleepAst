import { gameParameter } from '../resources/gameParameters'
import runtimeParameters from '../data/runtime-parameters.resource'
import ruleCatalogs from '../data/rule-catalogs.resource'
import ruleParameters from '../data/rule-parameters.resource'
import { activityValues, sameResearchAvailability, type ResearchActivityContext } from './activities'
import { researchTaskActivity } from './activities'
import { normalizeEventMix } from './sleepRules'
import { sha256, utf8 } from '../resources/sha256'
import type { IslandId, SleepType } from '../types'
import { encounterCount, resolvedStyleIds, sleepExpect, sleepExpectSteps, sleepTreeExpect, type SleepExpectCheckpoint, type DrawOpts } from './sleep'
import type { EfficiencyPrecision } from './babyEfficiency'
const sleepSimulation_prepareActivityRequest_runtimeParameters = runtimeParameters.modules.sleepSimulation.prepareActivityRequest.values
const sleepSimulation_validResearchOptions_runtimeParameters = runtimeParameters.modules.sleepSimulation.validResearchOptions.values
const sleepSimulation_config_ruleCatalogs = ruleCatalogs.modules.sleepSimulation
const sleepSimulation_sleepSimulationSteps_ruleParameters = ruleParameters.modules.sleepSimulation.sleepSimulationSteps

export interface SleepSimulationRequest {
  checkpoint?: SleepSimulationCheckpoint
  island: IslandId
  sleepType: SleepType
  powers: number[]
  iterations: number
  precision?: EfficiencyPrecision
  seed: number
  options: Pick<DrawOpts, 'campTicket' | 'activity' | 'researchedBefore' | 'researchSession' | 'researchLimit' | 'firstResearchExtras' | 'rank' | 'discovered' | 'rare' | 'shinyUp' | 'eventMix' | 'eventMult' | 'pokemonUps' | 'researchExpBonus' | 'shardBonus' | 'focusIncense' | 'luckIncense'> & { incenseSession?: 0 | 1 }
}
export const SLEEP_SIMULATION_CHECKPOINT_VERSION = 16
export interface SleepSimulationCheckpoint { version: typeof SLEEP_SIMULATION_CHECKPOINT_VERSION, activity?: ResearchActivityContext, powerIndex: number, result: SleepSimulationRows, session?: SleepExpectCheckpoint, signature: string }
export type SleepSimulationRows = ReturnType<typeof sleepExpect>
export type SleepSimulationMessage = { type: 'progress', completed: number, total: number }
  | { type: 'checkpoint', checkpoint: SleepSimulationCheckpoint }
  | { type: 'result', result: SleepSimulationRows } | { type: 'error', message: string }
function prepareActivityRequest(request: SleepSimulationRequest): SleepSimulationRequest {
  const activity = researchTaskActivity(request.options.activity, request.checkpoint?.activity)
  const effects = activityValues(activity, request.island, undefined, (sleepSimulation_prepareActivityRequest_runtimeParameters.p001 as 240), { drowsyPowerMultiplier: request.options.eventMult ?? 1, eventMix: normalizeEventMix(request.options.eventMix) })
  const changed = effects.drowsyPowerMultiplier !== (request.options.eventMult ?? 1)
  return { ...request, powers: changed ? request.powers.map(power => power / (request.options.eventMult ?? 1) * effects.drowsyPowerMultiplier) : request.powers,
    options: { ...request.options, activity, eventMult: effects.drowsyPowerMultiplier, eventMix: effects.eventMix, discovered: resolvedStyleIds(request.options.discovered) } }
}
function researchOptions(request: SleepSimulationRequest, index: number): DrawOpts & { seed: number } {
  return { ...request.options,
    campTicket: Boolean(request.options.campTicket && index === 0 && (request.options.researchSession ?? Number((request.options.researchedBefore ?? 0) > 0)) === 0),
    researchSession: index > 0 || (request.options.researchSession ?? Number((request.options.researchedBefore ?? 0) > 0)) > 0 ? 1 : 0,
    focusIncense: index === (request.options.incenseSession ?? 0) && request.options.focusIncense,
    luckIncense: index === (request.options.incenseSession ?? 0) && request.options.luckIncense,
    researchedBefore: (request.options.researchedBefore ?? 0) + (index ? encounterCount(request.island, request.powers[0]!) + Math.max(request.options.firstResearchExtras ?? 0, Number(!!request.options.campTicket)) : 0), seed: request.seed + index } as DrawOpts & { seed: number }
}
function validResearchOptions(request: SleepSimulationRequest) {
  return [request.options.researchedBefore ?? 0, request.options.firstResearchExtras ?? 0].every(value => Number.isInteger(value) && value >= 0 && value <= (sleepSimulation_validResearchOptions_runtimeParameters.p001 as 100))
    && sleepSimulation_config_ruleCatalogs.validResearchOptionsList0.values.includes(request.options.researchLimit ?? (sleepSimulation_validResearchOptions_runtimeParameters.p002 as 10))
    && [request.options.researchExpBonus ?? 0, request.options.shardBonus ?? 0].every(value => Number.isInteger(value) && value >= 0 && value <= (sleepSimulation_validResearchOptions_runtimeParameters.p003 as 5))
    && [0,1].includes(request.options.incenseSession ?? 0)
    && [0,1].includes(request.options.researchSession ?? 0)
    && !(request.options.researchSession === 1 && request.powers.length > 1)
}
/** Runs exclusively inside a platform worker; each split session keeps its own seed/budget. */
export function simulateSleep(request: SleepSimulationRequest, emit: (message: SleepSimulationMessage) => void): void {
  try {
    const total = request.iterations * request.powers.length
    const steps = sleepSimulationSteps(request)
    let next = steps.next()
    emit({ type: 'progress', completed: 0, total })
    let completed = 0
    while (!next.done) {
      const count = next.value.powerIndex * request.iterations + (next.value.session?.completed ?? 0)
      if (count > completed) emit({ type: 'progress', completed: completed = count, total })
      next = steps.next()
    }
    emit({ type: 'result', result: next.value })
  } catch (cause) {
    emit({ type: 'error', message: cause instanceof Error ? cause.message : '模拟失败，请重试' })
  }
}

/** Resume after every 100 researches without changing the random sequence. */
export function* sleepSimulationSteps(request: SleepSimulationRequest): Generator<SleepSimulationCheckpoint, SleepSimulationRows> {
  request = prepareActivityRequest(request)
  const precision = request.precision ?? 'low'
  if (!validResearchOptions(request) || !Number.isInteger(request.iterations) || request.iterations < 1 || request.iterations > sleepSimulation_sleepSimulationSteps_ruleParameters.maxIterations
    || !['low', 'medium', 'high'].includes(precision) || !request.powers.length || request.powers.length > gameParameter(1006, 2) || request.powers.some((power) => !Number.isFinite(power) || power < 0)) throw new Error('模拟参数无效，请重新设置')
  const signature = sha256(utf8(JSON.stringify([
    request.island, request.sleepType, request.powers, request.seed, request.iterations, precision,
    { ...request.options, activity: { ...request.options.activity, pendingPokemon: undefined } },
  ])))
  if (request.checkpoint && (request.checkpoint.version !== SLEEP_SIMULATION_CHECKPOINT_VERSION || request.checkpoint.signature !== signature)) throw new Error('睡姿抽选规则已更新，请重新计算')
  const checkpoint = sameResearchAvailability(request.checkpoint?.activity, request.options.activity) ? request.checkpoint : undefined
  const result = [...(checkpoint?.result ?? [])]
  const metadata = { version: SLEEP_SIMULATION_CHECKPOINT_VERSION, activity: request.options.activity as ResearchActivityContext, signature } as const
  for (let index = checkpoint?.powerIndex ?? 0; index < request.powers.length; index++) {
    const power = request.powers[index]!
    const opts = researchOptions(request, index)
    if (precision === 'low') {
      const steps = sleepExpectSteps(request.island, request.sleepType, power, request.iterations, 'normal', opts, undefined, index === checkpoint?.powerIndex ? checkpoint.session : undefined)
      let next = steps.next()
      while (!next.done) { yield { ...metadata, powerIndex: index, result: [...result], session: next.value }; next = steps.next() }
      result.push(...next.value)
    } else result.push(...sleepTreeExpect(request.island, request.sleepType, power, request.iterations, opts, precision))
    yield { ...metadata, powerIndex: index + 1, result: [...result] }
  }
  return result
}
