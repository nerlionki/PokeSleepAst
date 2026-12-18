import { validateMissions, type MissionSchedule } from './missions'
import { indexParameters } from './gameParameters'
import { sleepTypeId, specialtyId } from '../calc/pokemonCategories'
import type { ActivityCatalog } from '../calc/activities'

export interface SkillParameter { id: number, label: string, unit: 1 | 2 | 3, values: number[] }
export interface CatalogV3 {
  missions?: MissionSchedule[]
  skillParameters?: Record<number, SkillParameter[]>
  version: 3
  types: Record<number, string>
  specialties: Record<number, string>
  sleepTypes: Record<number, string>
  ruleIds: Record<string, string[][]>
  candyKinds: Record<string, 'mini' | 'standard'>
  revisions: Record<string, string>
}
function check(condition: unknown): asserts condition {
  if (!condition) throw new Error('Invalid V3 catalog')
}
type Definition = { raeStyleId: number, pokeId: number, stars: number, sleepTypeId: number }
type Association = { id: number, raeStyleId: number, island: string, dpr: number }

// Expand only the authenticated candidate, before any resource-dependent modules load.
export function expandV3(data: Record<string, unknown>) {
  const { modelV3: model } = data['meta.json'] as { modelV3: CatalogV3 }
  check(model?.version === 3)
  indexParameters(data)
  if (model.missions !== undefined) validateMissions(data, model.missions)
  if (model.revisions.shared !== undefined) check(/^[a-f0-9]{64}$/.test(model.revisions.shared))
  if (model.skillParameters !== undefined) {
    const tables = data['skill-tables.json'] as { modules: { mainSkills: { MAIN_SKILLS: {
      id: number, columns: string[], levels: string[][], model: unknown
    }[] } } }
    const skills = tables.modules.mainSkills.MAIN_SKILLS.filter(row => row.model)
    check(Object.keys(model.skillParameters).length === skills.length)
    for (const skill of skills) {
      const params = model.skillParameters[skill.id]
      check(Array.isArray(params) && params.length === skill.columns.length)
      check(new Set(params.map(p => p.id)).size === params.length && new Set(params.map(p => p.label)).size === params.length)
      for (const p of params) {
        const column = skill.columns.indexOf(p.label)
        check(column >= 0 && Number.isSafeInteger(p.id) && p.id > 0 && [1,2,3].includes(p.unit))
        check(Array.isArray(p.values) && p.values.length === skill.levels.length)
        check(p.values.every((value,i) => Number.isFinite(value) && value >= 0 &&
          skill.levels[i]?.[column] === (p.unit === 2 ? Number((value * 100).toFixed(10)) + '%' : String(value))))
      }
    }
  }
  for (const key of ['production','skill','research','activity','cooking','display','all']) check(/^[a-f0-9]{64}$/.test(model.revisions[key] ?? ''))
  const dex = data['pokedex.json'] as { id: number, mainSkillId?: number, specialty?: string, sleepType?: string, specialtyId?: number, sleepTypeId?: number, status?: string }[]
  const pokemon = new Set(dex.map(row => row.id))
  for (const row of dex) {
    if (row.status !== 'partial') check(Number.isSafeInteger(row.mainSkillId) && row.specialtyId != null && row.sleepTypeId != null)
    if (row.specialtyId != null) check(specialtyId(row.specialty) === row.specialtyId && model.specialties[row.specialtyId] === row.specialty)
    if (row.sleepTypeId != null) check(sleepTypeId(row.sleepType) === row.sleepTypeId && model.sleepTypes[row.sleepTypeId] === row.sleepType)
  }
  const berries = data['berries.json'] as { type: string, typeId: number }[]
  for (const berry of berries) check(Number.isInteger(berry.typeId) && model.types[berry.typeId] === berry.type)
  const skills = (data['skill-tables.json'] as { modules: { mainSkills: { MAIN_SKILLS: { id: number }[] } } }).modules.mainSkills
  const skillIds = new Set(skills.MAIN_SKILLS.map(s => s.id))
  const maps = (data['compatibility-maps.json'] as { modules: {
    mainSkills: { families: Record<string, number[]> }
    boxio: { NATURE_ID: Record<number,string>, legacyIngredientIds: Record<string, number[]> }
  } }).modules
  for (const ids of Object.values(maps.mainSkills.families)) check(ids.length && new Set(ids).size === ids.length && ids.every(id => skillIds.has(id)))
  const natures = data['natures.json'] as { id: number, name: string }[]
  check(new Set(natures.map(row => row.id)).size === natures.length && natures.every(n => maps.boxio.NATURE_ID[n.id] === n.name))
  for (const ids of Object.values(maps.boxio.legacyIngredientIds)) check(Array.isArray(ids) && ids.every(Number.isSafeInteger))
  for (const event of (data['activities.json'] as ActivityCatalog).activities) {
    const ids = model.ruleIds[event.id], phases = [event, ...event.phases ?? []]
    check(ids && ids.length === phases.length && phases.every((phase,i) => ids[i]?.length === phase.rules.length))
    const flat = ids.flat()
    check(new Set(flat).size === flat.length && flat.every(id => typeof id === 'string' && id))
    if (event.miniCandyBoost) check(['standard','mini'].includes(model.candyKinds[event.id]!))
    for (const phase of phases) for (const rule of phase.rules) {
      for (const family of rule.target?.skillFamilies ?? []) check(Object.hasOwn(maps.mainSkills.families, family))
    }
  }
  const { definitions, associations } = data['sleep-styles.json'] as { definitions: Definition[], associations: Association[] }
  const rewards = new Map((data['sleep-rewards.json'] as { id: number, pokeId: number, stars: number }[]).map(row => [row.id, row]))
  const islands = new Set((data['islands.json'] as { id: string }[]).map(row => row.id))
  const styles = new Map(definitions.map(row => [row.raeStyleId, row]))
  check(styles.size === definitions.length && associations.length && new Set(associations.map(row => row.id)).size === associations.length)
  const used = new Set<number>()
  data['sleep-styles.json'] = associations.map(link => {
    const def = styles.get(link.raeStyleId), reward = rewards.get(link.raeStyleId)
    check(def && pokemon.has(def.pokeId) && reward?.pokeId === def.pokeId && reward.stars === def.stars)
    check(islands.has(link.island) && Number.isSafeInteger(link.id) && Number.isFinite(link.dpr) && link.dpr >= 0)
    const sleepType = model.sleepTypes[def.sleepTypeId]
    check(sleepType && sleepTypeId(sleepType) === def.sleepTypeId)
    used.add(link.raeStyleId)
    return { ...link, ...def, sleepType }
  })
  check(used.size === styles.size)
}

