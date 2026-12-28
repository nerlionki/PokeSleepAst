import type { SleepType } from '../types'
import { sameResearchRules, type ResearchActivityContext } from './activities'
import { efficiencyRandom } from './babyEfficiencyDraw'
import { prepareRaeSleepDraw, runRaeSleepLottery, type RaeSleepCandidate } from './raeSleepLottery'
import { inspectResearchLottery, rankFromStrength, researchRewardAtSlot } from './sleep'
import { raeSpoBudget } from './sleepLastRoll'
import type { SplitOptions } from './splitSleep'

export const rewardLabels = {
  shards: '梦之碎片最大化',
  researchExp: '研究 EXP 最大化',
  totalReward: '梦之碎片＋研究 EXP 最大化',
} as const
export type RewardKind = keyof typeof rewardLabels
export const isRewardKind = (kind: string): kind is RewardKind => typeof kind === 'string' && Object.hasOwn(rewardLabels, kind)

type Rewards = { shards: number, researchExp: number }
export interface RewardSession { first: Rewards, second: Rewards }
export function validRewardSession(row: RewardSession | undefined) {
  return !!row && [row.first, row.second].every(r => r && Number.isFinite(r.shards) && r.shards >= 0 &&
    Number.isFinite(r.researchExp) && r.researchExp >= 0)
}

/** All three objectives use the same slot probabilities. Only settlement depends on previous encounters. */
export function createSplitRewards(options: SplitOptions, activity: ResearchActivityContext) {
  const { island, strength, precision = 'low', iterations } = options
  const rank = rankFromStrength(island, strength)
  const share = !options.campTicket && sameResearchRules(activity)
  const pools = new Map<string, ReturnType<typeof inspectResearchLottery>>()
  const rewards = new Map<string, Rewards>()
  function draw(type: SleepType, power: number, encounters: number, session: 0 | 1) {
    // Rank, type, session and slot count fix the ordered pool. Power changes only its budget.
    const key = [type, encounters, session].join('/')
    let pool = pools.get(key)
    if (!pool) {
      pool = inspectResearchLottery(island, type, power, rank, {
        activity, activityResolved: true, researchSession: session, eventMix: options.eventMix,
        campTicket: session === 0 && options.campTicket,
      })
      pools.set(key, pool)
    }
    const query = { ...pool.query, spo: raeSpoBudget(power) }
    const counts = new Map<RaeSleepCandidate, number[]>()
    function add(candidate: RaeSleepCandidate, slot: number, mass = 1) {
      if (mass <= 0) return
      let row = counts.get(candidate)
      if (!row) counts.set(candidate, row = [])
      row[slot] = (row[slot] ?? 0) + mass
    }
    if (precision === 'low') {
      const sample = prepareRaeSleepDraw(query)
      const random = efficiencyRandom(42)
      for (let i = 0; i < iterations; i++) sample(random, add)
    } else {
      runRaeSleepLottery(query, { precision, statistic: 'expectation', trace: { styleExpectation: add } })
    }
    const styles = pool.styles
    return (before: number): Rewards => {
      let shards = 0, researchExp = 0
      for (const [candidate, slots] of counts) {
        const style = styles.get(candidate)!
        slots.forEach((mass, slot) => {
          const key = [candidate.internalId, session, before + slot].join('/')
          let reward = rewards.get(key)
          if (!reward) {
            reward = researchRewardAtSlot(style, before + slot, island, activity, { researchSession: session })
            if (!reward) throw new Error('睡姿奖励资料不完整，无法计算研究收益')
            rewards.set(key, reward)
          }
          shards += mass * reward.shards
          researchExp += mass * reward.researchExp
        })
      }
      const divisor = precision === 'low' ? iterations : 1
      return { shards: shards / divisor, researchExp: researchExp / divisor }
    }
  }
  return (type: SleepType, power: number, encounters: number, before: number): RewardSession => {
    const first = draw(type, power, encounters, 0)
    const second = share ? first : draw(type, power, encounters, 1)
    return { first: first(0), second: second(before) }
  }
}
