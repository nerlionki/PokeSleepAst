import runtimeParameters from '../data/runtime-parameters.resource';
import extracted0 from '../data/compatibility-maps.resource';
import { cloneData } from './dataClone';
import { NATURES, POKEDEX_CATALOG, pokeCatalogById, type PokemonCatalogRow } from './data';
import { gameText, language, t } from '../ui/i18n';
import { rawEvolutionStages, type EvoCondition } from './evolutionTree';
export { evolutionDepth, evolutionFamilyIds, isFinalEvolution, pokemonUsingEvolutionItem, type EvoCondition } from './evolutionTree';
const evolution_config_extracted0 = extracted0.modules.evolution;
const evolution_conditionText_runtimeParameters =
  runtimeParameters.modules.evolution.conditionText.values;

export interface EvoNode {
  id: number;
  name: string;
  conditions: string[];
}

/** RAE 道具编号对应的名称。 */
const ITEM_NAME: Record<number, string> = cloneData(
  evolution_config_extracted0.ITEM_NAME
) as unknown as Record<number, string>;

function hour(n: number) {
  return `${n}:00`;
}

export function conditionText(condition: EvoCondition): string {
  switch (condition[0]) {
    case 'candy':
      return t('糖果 ×{count}', { count: condition[1] });
    case 'level':
      return `Lv.${condition[1]}`;
    case 'sleep':
      return t('一起睡满 {hours} 小时', { hours: condition[1] });
    case 'item': {
      const named = ITEM_NAME[condition[1]];
      const item = named
        ? gameText(named)
        : t('道具 {id}', { id: condition[1] });
      return `${item} ×${condition[2]}`;
    }
    case 'time': {
      const [, start, end] = condition;
      const night =
        start >= (evolution_conditionText_runtimeParameters.p001 as 18) ||
        start < (evolution_conditionText_runtimeParameters.p002 as 6);
      return t(night ? '夜晚 {start}–{end}' : '白天 {start}–{end}', {
        start: hour(start),
        end: hour(end)
      });
    }
    case 'gender':
      return t(condition[1] === 'female' ? '雌性' : '雄性');
    case 'nature': {
      const names = condition
        .slice(1)
        .map(id => NATURES[(id as number) - 1]?.name)
        .filter((name): name is string => !!name);
      const sep = language.value.startsWith('zh') ? '、' : ', ';
      return t('性格：{natures}', {
        natures: names.map(name => gameText(name)).join(sep)
      });
    }
  }
}

export function evolutionStages(id: number): EvoNode[][] {
  return rawEvolutionStages(id).map(stage => stage.map(node => ({
    ...node, conditions: node.conditions.map(conditionText)
  })));
}

export function catalogEvolutionStages(pokemon: PokemonCatalogRow): EvoNode[][] {
  const find = (ref?: string | number) => typeof ref === 'number'
    ? pokeCatalogById(ref) : POKEDEX_CATALOG.find(row => row.name === ref);
  const seen = new Set<string>();
  let root = pokemon;
  let previous = find(root.evolution?.previous);
  while (previous && !seen.has(previous.name)) {
    seen.add(root.name);
    root = previous;
    previous = find(root.evolution?.previous);
  }

  const stages: EvoNode[][] = [];
  const visited = new Set<string>();
  let node: PokemonCatalogRow | undefined = root;
  let conditions: string[] = [];
  while (node && !visited.has(node.name)) {
    stages.push([{ id: node.id, name: node.name, conditions }]);
    visited.add(node.name);
    const evolution = node.evolution;
    conditions = [];
    if (evolution?.candy != null) conditions.push(conditionText(['candy', evolution.candy]));
    if (evolution?.itemId != null) conditions.push(conditionText(['item', evolution.itemId, evolution.itemCount ?? 1]));
    node = find(evolution?.next);
  }
  return stages;
}
