import runtimeParameters from '../data/runtime-parameters.resource';
import extracted0 from '../data/compatibility-maps.resource';
import { cloneData } from './dataClone';
import evolution from '../data/evolution.resource';
import { NATURES, POKEDEX_CATALOG, pokeById, pokeCatalogById, type PokemonCatalogRow } from './data';
import { gameText, language, t } from '../ui/i18n';
const evolution_config_extracted0 = extracted0.modules.evolution;
const evolution_conditionText_runtimeParameters =
  runtimeParameters.modules.evolution.conditionText.values;
const evolution_evolutionStages_runtimeParameters =
  runtimeParameters.modules.evolution.evolutionStages.values;

/** RAE 进化条件，见 https://pks.raenonx.cc/zh/pokedex */
export type EvoCondition =
  | ['candy', number]
  | ['level', number]
  | ['sleep', number]
  | ['item', number, number]
  | ['time', number, number]
  | ['gender', string]
  | ['nature', ...number[]];

interface EvoEntry {
  prev: number;
  next: [number, EvoCondition[]][];
}

export interface EvoNode {
  id: number;
  name: string;
  conditions: string[];
}

const EVOLUTION = evolution as unknown as Record<string, EvoEntry>;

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

function entry(id: number): EvoEntry | undefined {
  return EVOLUTION[String(id)];
}

export function isFinalEvolution(id: number): boolean {
  return !entry(id)?.next.length;
}

export function pokemonUsingEvolutionItem(itemId: number): number[] {
  const ids = Object.entries(EVOLUTION)
    .filter(([, entry]) => entry.next.some(([, conditions]) =>
      conditions.some(condition => condition[0] === 'item' && condition[1] === itemId)
    ))
    .map(([id]) => Number(id));
  return [...new Set([...ids, ...POKEDEX_CATALOG.filter(row => row.evolution?.itemId === itemId).map(row => row.id)])];
}

function rootOf(id: number): number {
  let current = id;
  const seen = new Set<number>();
  while (!seen.has(current)) {
    seen.add(current);
    const prev = entry(current)?.prev;
    if (!prev || !pokeById(prev)) break;
    current = prev;
  }
  return current;
}

/** All known stages and branches connected to the same evolution root. */
export function evolutionFamilyIds(id: number): ReadonlySet<number> {
  const ids = new Set<number>();
  function visit(current: number) {
    if (ids.has(current) || !pokeById(current)) return;
    ids.add(current);
    for (const [next] of entry(current)?.next ?? []) visit(next);
  }
  visit(rootOf(id));
  visit(id);
  return ids;
}

/** 按阶段排好的进化链，每个节点带上「从上一阶进化过来」的条件。 */
export function evolutionStages(id: number): EvoNode[][] {
  const root = rootOf(id);
  const first = pokeById(root);
  if (!first) return [];
  const stages: EvoNode[][] = [
    [{ id: root, name: first.name, conditions: [] }]
  ];
  for (
    let guard = 0;
    guard < (evolution_evolutionStages_runtimeParameters.p001 as 5);
    guard++
  ) {
    const last = stages[stages.length - 1]!;
    const next: EvoNode[] = [];
    for (const node of last) {
      for (const [to, conditions] of entry(node.id)?.next ?? []) {
        const poke = pokeById(to);
        if (poke)
          next.push({
            id: to,
            name: poke.name,
            conditions: conditions.map(conditionText)
          });
      }
    }
    if (!next.length) break;
    stages.push(next);
  }
  return stages;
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

/** 当前种类最多可能经历的进化次数；直接捕获的个体可以少于此值。 */
export function evolutionDepth(id: number): number {
  return Math.max(
    0,
    evolutionStages(id).findIndex(stage => stage.some(node => node.id === id))
  );
}
