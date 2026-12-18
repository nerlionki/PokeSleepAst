import type { PokemonItemId } from '../calc/itemCatalog'

export const missionGoals = {
  normal2: '卡比兽达到普通 2', great1: '卡比兽达到高级 1', master1: '卡比兽达到大师 1',
  biscuits: '使用宝可沙布蕾', candy: '使用糖果', incense: '使用薰香', bedtime: '遵守就寝约定', cook: '制作料理',
}
export type MissionReward = { quantity: number } & (
  { kind: 'item', targetId: number | PokemonItemId } | { kind: 'incense', targetId: number } | { kind: 'shards', targetId: null }
)
export interface MissionSchedule {
  eventId: string
  startsOn: string
  endsOn: string
  source: string
  confirmation: 'reference' | 'confirmed'
  missions: { id: string, goal: keyof typeof missionGoals, count: number, limit: 1, requires: string[], reward: MissionReward }[]
}
export function validateMissions(data: Record<string, unknown>, schedules: MissionSchedule[]) {
  const events = (data['activities.json'] as {activities:{id:string,startsOn:string,endsOn:string}[]}).activities
  const items = (data['calc-tables.json'] as {modules:{items:{catalog:{id:number}[],pokemonCatalog:{id:string}[]}}}).modules.items
  const inventory = new Set([...items.catalog,...items.pokemonCatalog].map(row=>row.id))
  const pokemon = new Set((data['pokedex.json'] as {id:number}[]).map(row=>row.id))
  const seen = new Set<string>()
  for (const schedule of schedules) {
    const event = events.find(e=>e.id===schedule.eventId)
    if (!event || seen.has(event.id) || schedule.startsOn !== event.startsOn || schedule.endsOn !== event.endsOn ||
      !['reference','confirmed'].includes(schedule.confirmation) || !schedule.source.startsWith('https://') ||
      !Array.isArray(schedule.missions)) throw Error('Invalid mission schedule')
    seen.add(event.id)
    const ids = new Set<string>()
    for (const task of schedule.missions) {
      const reward = task.reward
      if (!Object.hasOwn(missionGoals, task.goal) || !/^[a-z0-9-]+$/.test(task.id) || ids.has(task.id) ||
        !Array.isArray(task.requires) || !task.requires.every(id=>ids.has(id)) || task.limit !== 1 ||
        !Number.isSafeInteger(task.count) || task.count < 1 || !Number.isSafeInteger(reward.quantity) || reward.quantity < 1 ||
        !(reward.kind === 'item' ? inventory.has(reward.targetId) : reward.kind === 'incense' ? pokemon.has(reward.targetId)
          : reward.kind === 'shards' && reward.targetId === null)) throw Error('Invalid mission')
      ids.add(task.id)
    }
  }
}
