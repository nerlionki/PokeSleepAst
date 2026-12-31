import runtimeParameters from '../data/runtime-parameters.resource';
import evolution from '../data/evolution.resource';
import { POKEDEX_CATALOG, pokeById } from './data';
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

export interface RawEvoNode {
  id: number;
  name: string;
  conditions: EvoCondition[];
}

const EVOLUTION = evolution as unknown as Record<string, EvoEntry>;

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
export function rawEvolutionStages(id: number): RawEvoNode[][] {
  const root = rootOf(id);
  const first = pokeById(root);
  if (!first) return [];
  const stages: RawEvoNode[][] = [
    [{ id: root, name: first.name, conditions: [] }]
  ];
  for (
    let guard = 0;
    guard < (evolution_evolutionStages_runtimeParameters.p001 as 5);
    guard++
  ) {
    const last = stages[stages.length - 1]!;
    const next: RawEvoNode[] = [];
    for (const node of last) {
      for (const [to, conditions] of entry(node.id)?.next ?? []) {
        const poke = pokeById(to);
        if (poke)
          next.push({
            id: to,
            name: poke.name,
            conditions
          });
      }
    }
    if (!next.length) break;
    stages.push(next);
  }
  return stages;
}

/** 当前种类最多可能经历的进化次数；直接捕获的个体可以少于此值。 */
export function evolutionDepth(id: number): number {
  return Math.max(
    0,
    rawEvolutionStages(id).findIndex(stage => stage.some(node => node.id === id))
  );
}
