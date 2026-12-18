import { activeSnapshot } from './runtime'

// Contract paths protect numeric IDs from accidental reassignment. 3.0.0
// predates the two size entries and still uses the original client limits.
const definitions = {
  1001: ['GAME_DAY_RESET_MINUTE', 'runtime-parameters', 'activities.activityDate.values.p002', 0, 1439],
  1002: ['TEAM_SIZE', 'rule-parameters', 'timeline.teamTimeline.teamSize', 1, 5],
  1003: ['ENERGY_CAP', 'skill-tables', 'mainSkills.execution.energyCap', 1, 10000],
  1004: ['MAX_SKILL_RECURSION', 'skill-tables', 'mainSkills.execution.recursionLimit', 1, 100],
  1005: ['DAILY_SLEEP_SCORE_CAP', 'runtime-contracts', 'inputRanges.SleepPane.plan_sleepScore.max', 1, 100],
  1006: ['MAX_RESEARCH_SESSIONS', 'rule-parameters', 'sleepSimulation.sleepSimulationSteps.maxSessions', 1, 2],
  1101: ['MINUTES_PER_SCORE', 'rule-parameters', 'sleep.sleepMinutes.minutesPerScore', 0.01, 1440],
  1102: ['MINUTES_PER_ENERGY', 'rule-parameters', 'sleep.energyLost.minutesPerEnergy', 0.01, 1440],
} as const

type Id = keyof typeof definitions
interface Parameter { id: Id, key: string, file: string, path: string }
const values = new WeakMap<object, Map<Id, number>>()

export function indexParameters(data: Record<string, unknown>) {
  const registry = (data['meta.json'] as { modelV3: { parameters: Parameter[] } }).modelV3.parameters
  const result = new Map<Id, number>()
  for (const entry of registry) {
    const spec = definitions[entry.id]
    if (!spec || result.has(entry.id) || entry.key !== spec[0] || entry.file !== spec[1] || entry.path !== spec[2]) {
      throw new Error('Invalid parameter ID ' + entry.id)
    }
    let value: unknown = (data[entry.file + '.json'] as { modules: unknown }).modules
    for (const key of entry.path.split('.')) value = (value as Record<string, unknown>)[key]
    if (typeof value !== 'number' || !Number.isFinite(value) || value < spec[3] || value > spec[4]
      || (entry.id < 1100 && !Number.isSafeInteger(value))) throw new Error('Invalid parameter ' + entry.key)
    result.set(entry.id, value)
  }
  const legacy = !result.has(1002) && !result.has(1006)
  if (result.size !== (legacy ? 6 : 8)) throw new Error('Incomplete parameter registry')
  values.set(data, result)
  return result
}

export function gameParameter(id: Id, legacy: number): number {
  const snapshot = activeSnapshot()
  if (snapshot?.manifest.contract !== 'sleepast-data-v3') return legacy
  return (values.get(snapshot.data) ?? indexParameters(snapshot.data)).get(id) ?? legacy
}
