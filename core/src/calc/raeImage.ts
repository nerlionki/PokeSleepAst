import { INGREDIENT_CATALOG } from './ingredientCatalog';
import { RECIPE_CATALOG } from './recipeCatalog';
import extracted0 from '../data/compatibility-maps.resource';
import { cloneData } from './dataClone';
import { berryByName } from './data';
import { MAIN_SKILLS } from './mainSkills';

import { localImage } from '#platform/images';
const raeImage_config_extracted0 = extracted0.modules.raeImage;

export function berryImageUrl(name: string): string {
  const berry = berryByName(name);
  return berry ? localImage(`berry/${berry.id}.webp`) : '';
}

export function ingredientImageUrl(
  id: number,
  name?: string,
  imageFile?: string
): string {
  const catalog = name
    ? INGREDIENT_CATALOG.find(row => row.name === name)
    : undefined;
  let resolved = id > 0 ? id : 0;
  if (!resolved && catalog?.imageId && catalog.imageId > 0)
    resolved = catalog.imageId;
  if (resolved > 0)
    return (
      localImage(`ingredient/${resolved}.webp`) ||
      localImage('ingredient/0.webp')
    );
  const declared = imageFile ?? catalog?.imageFile;
  return (
    localImage(declared ?? 'ingredient/0.webp') ||
    localImage('ingredient/0.webp')
  );
}

/** RAE 副技能图编号，见 https://pks.raenonx.cc/zh/stats/subskill */
export function subskillImageUrl(id: string): string {
  return id ? localImage(`subSkill/${id}.webp`) : '';
}

/** RAE 主技能图编号，见 https://pks.raenonx.cc/zh/mainskill/info */
export function mainSkillImageUrl(id: number): string {
  const skill = MAIN_SKILLS.find(skill => skill.id === id);
  return skill?.imageAvailable ? localImage(skill.imageFile) : '';
}

/** 南瓜精 / 南瓜怪人的体型档，对应 RAE 文件名 710-A2。 */
export function pokemonFile(id: number): string {
  return String(id);
}

export function pokemonIconUrl(id: number): string {
  return localImage(`pokemon/icons/${pokemonFile(id)}.webp`);
}

/** 异色图标，没有异色的宝可梦会是空字符串。 */
export function pokemonShinyIconUrl(id: number): string {
  return localImage(`pokemon/icons/shiny/${pokemonFile(id)}.webp`);
}

export function hasShiny(id: number): boolean {
  return Boolean(pokemonShinyIconUrl(id));
}

export function pokemonPortraitUrl(id: number): string {
  return localImage(`pokemon/portrait/${pokemonFile(id)}.webp`);
}

/** 异色全身图，没有异色的宝可梦会是空字符串。 */
export function pokemonShinyPortraitUrl(id: number): string {
  return localImage(`pokemon/portrait/shiny/${pokemonFile(id)}.webp`);
}

// RAE /zh/sleepdex/lookup: internalId identifies the collection record, subId
// identifies its artwork within a species. The filename includes the full form ID.
const sleepFiles: Readonly<Record<string, string>> | undefined = raeImage_config_extracted0.SLEEP_STYLE_FILE;

// The original 3.0.11 image layout predates SLEEP_STYLE_FILE. These are the
// non-star filenames in that release, including distinct four-star Ditto poses.
const legacySleepFiles: Readonly<Record<number, string>> = {
  322: '132-5', 323: '132-7', 324: '132-6', 325: '132-12', 326: '132-11',
  327: '132-10', 623: '132-9', 858: '132-13', 881: '381-4', 882: '380-4', 938: '150-4',
};

export function sleepStyleImageUrl(pokeId: number, raeStyleId: number, stars: number, shiny: boolean): string {
  const file = sleepFiles
    ? sleepFiles[raeStyleId]
    : legacySleepFiles[raeStyleId] ?? `${pokeId}-${stars}`;
  if (!file || !file.startsWith(`${pokeId}-`) || !/^\d+-[1-9]\d*$/.test(file)) return '';
  return localImage(shiny
    ? `pokemon/sleep/shiny/${file}-shine.webp`
    : `pokemon/sleep/normal/${file}.webp`);
}

/** 旧资料没有食谱 id 时，仍用名称对照。新资料以食谱 id 为准。 */
const MEAL_ID: Record<string, number> = cloneData(
  raeImage_config_extracted0.MEAL_ID
) as unknown as Record<string, number>;

export function mealId(name: string): number | undefined {
  const row = RECIPE_CATALOG.find(item => item.name === name);
  if (row?.id && row.id > 0) return row.id;
  return MEAL_ID[name];
}

/** 食谱图片按编号映射为 meal/{id}.webp。完整目录用食谱 id，未公布数值的公告食谱用 imageId。 */
export function mealImageUrl(name: string, id?: number): string {
  const resolved = id && id > 0 ? id : mealId(name);
  if (resolved) return localImage(`meal/${resolved}.webp`);
  const declared = RECIPE_CATALOG.find(item => item.name === name)?.imageFile;
  return declared ? localImage(declared) : '';
}
