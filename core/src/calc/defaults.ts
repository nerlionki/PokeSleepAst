import { migrateCatalogCounts, recipeLevelKey } from './catalogIds'
import { clampAreaBonus } from './areaBonus'
import ruleCatalogs from '../data/rule-catalogs.resource'
import clientFactoryDefaults from '../data/client-defaults.resource'
import extracted0 from '../data/calc-tables.resource'
import { cloneData } from './dataClone'
import type { IslandId, Settings } from '../types'
import berries from '../data/berries.resource'
const defaults_config_extracted0 = extracted0.modules.defaults
const factory_defaults_config_clientFactoryDefaults = clientFactoryDefaults.modules.factory_defaults
const defaults_config_ruleCatalogs = ruleCatalogs.modules.defaults

export const DEFAULT_RECRUITMENT_WISH_LIMIT =
  (factory_defaults_config_clientFactoryDefaults.defaultSettings as Partial<Settings>).recruitmentWishLimit ?? 10

export function isRecruitmentWishLimit(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}


export const BERRY_PREF_ISLANDS: IslandId[] = (cloneData(defaults_config_extracted0.BERRY_PREF_ISLANDS) as unknown as IslandId[])

export function canPickBerries(island: IslandId): boolean {
  return BERRY_PREF_ISLANDS.includes(island)
}

export const defaultSettings = (): Settings => ({
  ...(cloneData(factory_defaults_config_clientFactoryDefaults["defaultSettings"]) as unknown as Settings),
  recruitmentWishLimit: DEFAULT_RECRUITMENT_WISH_LIMIT,
  meals: true,
  sundayPot: false,
})

export const idealSettings = (): Settings => ({
  ...defaultSettings(),
  sleepStart: (factory_defaults_config_clientFactoryDefaults["idealSettings_sleepStart"] as "21:30"),
  sleepEnd: (factory_defaults_config_clientFactoryDefaults["idealSettings_sleepEnd"] as "08:00"),
  sleepScore: (factory_defaults_config_clientFactoryDefaults["idealSettings_sleepScore"] as 100),
  goodCamp: (factory_defaults_config_clientFactoryDefaults["idealSettings_goodCamp"] as true),
})

export const work18Settings = (): Settings => ({
  ...defaultSettings(),
  sleepStart: (factory_defaults_config_clientFactoryDefaults["work18Settings_sleepStart"] as "00:00"),
  sleepEnd: (factory_defaults_config_clientFactoryDefaults["work18Settings_sleepEnd"] as "06:00"),
  sleepScore: (factory_defaults_config_clientFactoryDefaults["work18Settings_sleepScore"] as 88),
})

export const helpMaxSettings = (): Settings => ({
  ...defaultSettings(),
  helpingBonus: (factory_defaults_config_clientFactoryDefaults["helpMaxSettings_helpingBonus"] as 5),
})

export const EX_MAIN = cloneData(defaults_config_extracted0.EX_MAIN)

/** EX2: the first entry is its main berry; the other entries are distinct secondary berries. */
export function normalizeEx2Berries(selected: readonly string[]): string[] {
  const main = selected.find(name => EX_MAIN.includes(name)) ?? EX_MAIN[0]!
  const secondary = [...new Set(selected)].filter(name => name !== main && berries.some(berry => berry.name === name)).slice(0, 2)
  return [main, ...secondary]
}

export function mergeSettings(saved: (Partial<Settings> & { recipeLevel?: number, goodNightRibbon?: boolean }) | null | undefined): Settings {
  const base = defaultSettings()
  if (!saved) return base
  const { recipeLevel: _legacy, goodNightRibbon: _ribbon, ...rest } = saved
  const { counts: recipeLevels, unresolved } = migrateCatalogCounts(saved.recipeLevels ?? {}, recipeLevelKey, saved.unresolvedRecipeLevels)
  const merged: Settings = {
    ...base,
    ...rest,
    meals: base.meals,
    sundayPot: base.sundayPot,
    recruitmentWishLimit: isRecruitmentWishLimit(saved.recruitmentWishLimit)
      ? saved.recruitmentWishLimit : DEFAULT_RECRUITMENT_WISH_LIMIT,
    sleepEventMix: saved.sleepEventMix === 'all' ? 'all' : 'some',
    berries: saved.berries?.length ? saved.berries : base.berries,
    recipeLevels,
    unresolvedRecipeLevels: unresolved,
  }
  merged.exWeeklyBonus = defaults_config_ruleCatalogs.mergeSettingsList0.values.includes(saved.exWeeklyBonus ?? '') ? saved.exWeeklyBonus : 'none'
  merged.islandBonuses = { ...saved.islandBonuses }
  if (merged.islandBonuses[merged.island] == null) merged.islandBonuses[merged.island] = clampAreaBonus(merged.areaBonus)
  merged.areaBonus = clampAreaBonus(merged.islandBonuses[merged.island])
  if (merged.island === 'cyanex') merged.berries = normalizeEx2Berries(merged.berries)
  return merged
}
