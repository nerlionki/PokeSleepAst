import type { MissionSchedule } from '../resources/missions'

export interface MissionProgress { count: number, claimed: boolean }
export function missionProgress(schedule: MissionSchedule, progress: Record<string, MissionProgress>, gameDay: string) {
  const active = gameDay >= schedule.startsOn && gameDay < schedule.endsOn
  const completed = new Set<string>()
  return schedule.missions.map(task => {
    const value = progress[task.id]
    const count = Math.max(0, Math.min(task.count, Math.floor(value?.count || 0)))
    const unlocked = task.requires.every(id => completed.has(id))
    const done = unlocked && count >= task.count
    if (done) completed.add(task.id)
    const claimed = done && value?.claimed === true
    const claimable = done && !claimed && active && schedule.confirmation === 'confirmed'
    return { ...task, countDone: count, unlocked, done, claimed, claimable,
      confirmedIncome: claimable ? task.reward.quantity : 0,
      conditionalIncome: !claimed && active && !claimable ? task.reward.quantity : 0 }
  })
}
