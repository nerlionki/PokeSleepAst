// RaenonX Pokédex translation keys for Specialty and SleepType.
export const PokemonSpecialty = { Berry: 1, Ingredient: 2, Skill: 3, All: 9 } as const
export type PokemonSpecialty = typeof PokemonSpecialty[keyof typeof PokemonSpecialty]

export const PokemonSleepType = { Slumbering: 0, Snoozing: 1, Dozing: 4, Balanced: 99 } as const
export type PokemonSleepType = typeof PokemonSleepType[keyof typeof PokemonSleepType]

export const SPECIALTY_IDS = Object.values(PokemonSpecialty)
export const SLEEP_TYPE_IDS = [PokemonSleepType.Dozing, PokemonSleepType.Snoozing, PokemonSleepType.Slumbering, PokemonSleepType.Balanced]

export const SPECIALTY_LABELS: Record<PokemonSpecialty, string> = {
  [PokemonSpecialty.Berry]: '树果型',
  [PokemonSpecialty.Ingredient]: '食材型',
  [PokemonSpecialty.Skill]: '技能型',
  [PokemonSpecialty.All]: '全能型',
}

export const SLEEP_TYPE_LABELS = {
  [PokemonSleepType.Dozing]: '淺淺入夢',
  [PokemonSleepType.Snoozing]: '安然入睡',
  [PokemonSleepType.Slumbering]: '深深入眠',
  [PokemonSleepType.Balanced]: '没有特征',
} as const

const specialtyCodes = new Map<string, PokemonSpecialty>([
  ...SPECIALTY_IDS.map(id => [SPECIALTY_LABELS[id], id] as const),
  ['全部', PokemonSpecialty.All],
  ['berry', PokemonSpecialty.Berry],
  ['ingredient', PokemonSpecialty.Ingredient],
  ['skill', PokemonSpecialty.Skill],
  ['all', PokemonSpecialty.All],
])

const sleepTypeCodes = new Map<string, PokemonSleepType>([
  ...SLEEP_TYPE_IDS.map(id => [SLEEP_TYPE_LABELS[id], id] as const),
  ['浅浅入梦', PokemonSleepType.Dozing],
  ['沒有特徵', PokemonSleepType.Balanced],
  ['无特征', PokemonSleepType.Balanced],
  ['無特徵', PokemonSleepType.Balanced],
])

export function specialtyId(value?: string | PokemonSpecialty | null): PokemonSpecialty | undefined {
  return typeof value === 'string' ? specialtyCodes.get(value) : value ?? undefined
}

export function sleepTypeId(value?: string | PokemonSleepType | null): PokemonSleepType | undefined {
  return typeof value === 'string' ? sleepTypeCodes.get(value) : value ?? undefined
}
