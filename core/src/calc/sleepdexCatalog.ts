import { pokeById } from './data'
import { legacySleepStyleKey } from './sleepStyleIdentity'
import faces from '../data/sleep-faces.resource'
import rewards from '../data/sleep-rewards.resource'

const names: Readonly<Record<string, string>> = faces

// The catalog includes event styles whose rewards and names are known without a map placement.
export const SLEEPDEX_CATALOG = rewards.flatMap(({ id, pokeId, stars }) => {
  const poke = pokeById(pokeId)
  if (!poke) return []
  return [{
    id,
    raeStyleId: id,
    pokeId,
    stars,
    name: poke.name,
    sleepType: poke.sleepType,
    styleName: names[legacySleepStyleKey(pokeId, stars, id)] ?? names[legacySleepStyleKey(pokeId, stars)] ?? '',
  }]
})
