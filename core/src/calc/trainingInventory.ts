import { FULL_INVENTORY_SKILL_HELPS } from './specialty'

/** 每次自然帮忙的平均占用。固定追加食材仅随食材帮忙产生。 */
export function expectedLoad(berries: number, rate: number, drops: readonly { amount: number }[], fixed: Record<string, number>) {
  if (!drops.length) return berries
  const food = drops.reduce((total, drop) => total + drop.amount, 0) / drops.length
  const extra = Object.values(fixed).reduce((sum, count) => sum + count, 0)
  return berries * (1 - rate) + (food + extra) * rate
}

/** 连续期望口径，跨过满包时刻的那次帮忙按剩余空间分摊。 */
export function trainingInventory(helps: number, load: number, space: number, alreadyFull = 0) {
  const normal = load > 0 ? Math.min(helps, Math.max(0, space) / load) : helps
  const sneaky = helps - normal
  const rolls = normal + Math.min(sneaky, Math.max(0, FULL_INVENTORY_SKILL_HELPS - alreadyFull))
  return { normal, sneaky, rolls }
}

export function trainingWindow(start: number, end: number) {
  return { firstMinute: start > end ? end : 0, sleepFraction: ((end - start + 1440) % 1440) / 1440 }
}
