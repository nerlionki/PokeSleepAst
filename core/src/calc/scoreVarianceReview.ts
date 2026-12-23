import { reviewBlock } from './scoreExtraReview'
import { rankedSolutions, scoreVariance } from './scoreOptimizer'
import { seededRandom, type ScoreSolution } from './scorePlan'

// Estimate the uncertainty in the difference of two variances on paired
// seeds. Always draw the same indices for both plans, outside the search RNG.
function pairedMargin(left: number[], right: number[], base: number) {
  const n = Math.min(left.length, right.length)
  if (n < 2 || n + reviewBlock > 2 * base) return
  const a = left.slice(0, n), b = right.slice(0, n)
  if (a.every((x, i) => x === b[i])) return
  const lead = scoreVariance(b) - scoreVariance(a)
  // If using just the common seeds reverses the winner, align the shorter run.
  if (left.length !== right.length && lead < 0) return 0
  const random = seededRandom(7919 + n)
  const differences = Array.from({ length: 64 }, () => {
    const indices = a.map(() => Math.floor(random() * n))
    return scoreVariance(indices.map(i => b[i]!)) - scoreVariance(indices.map(i => a[i]!))
  })
  const error = Math.sqrt(scoreVariance(differences) * differences.length / (differences.length - 1))
  if (error > 0 && Math.abs(lead) <= 2 * error) return Math.abs(lead) / error
}

// Ordinary reviews share the remaining budget with the mean and switch
// objectives. The relief candidate retains its independent paired allowance.
export function varianceReview(solutions: ScoreSolution[], totals: number[][], base: number,
  available: number, scheduled: number[], key: (s: ScoreSolution) => string, cost: (i: number) => number) {
  // Both brackets share the easy reference. Recompute it after every block.
  const eligible = rankedSolutions(solutions, 'stable')
  if (eligible.length < 2) return scheduled
  const leader = eligible.find(s => !s.policy.relief)
  if (!leader) return scheduled
  const i = solutions.indexOf(leader)
  const selected = new Set(scheduled)
  for (const slot of selected) available -= cost(slot)
  const pairs: { slots: number[], margin: number }[] = []
  const leaderKey = key(leader)
  for (const [j, plan] of solutions.entries()) {
    if (i === j || !eligible.includes(plan)) continue
    if (!plan.policy.relief && (available < reviewBlock || key(plan) === leaderKey)) continue
    const a = totals[i]!, b = totals[j]!
    const margin = pairedMargin(a, b, base)
    if (margin == null) continue
    const slots = [i, j].filter(k => totals[k]!.length === Math.min(a.length, b.length))
    if (plan.policy.relief) {
      for (const slot of slots) selected.add(slot)
    } else {
      pairs.push({ slots, margin })
    }
  }
  // Re-rank after filling missing blocks before extending any paired runs.
  let aligning = false
  for (const { slots } of pairs.sort((a, b) => a.slots.length - b.slots.length || a.margin - b.margin)) {
    if (aligning && slots.length > 1) break
    const needed = slots.reduce((sum, k) => sum + (selected.has(k) ? 0 : cost(k)), 0)
    if (needed > available) continue
    available -= needed
    aligning = slots.length === 1
    for (const slot of slots) selected.add(slot)
  }
  return [...selected]
}
