import type { MealSlot } from './scoreRotation'

// Optimize an integer choice per meal under prefix inventory constraints.
// The beam supplies a feasible incumbent. The bounded DFS can improve it and
// certifies optimality only when all remaining branches have been ruled out.
export function solveMeals(slots: MealSlot[], income: Record<number,number>[],
  initial: Record<number,number>, high: boolean, budget = high ? 3000 : 512) {
  // The same cumulative supply reaches every path. Key the states by
  // integer consumption, avoiding floating-point differences between paths
  // that cook the same recipes in different orders.
  const ids = [...new Set(slots.flatMap(s => s.recipes.flatMap(x => x.r.ingredients.map(i => i.id))))]
  const supply = ids.map(id => initial[id] ?? 0)
  const totals: number[][] = []
  const choices = slots.map((slot,i) => {
    for (let j=0; j<ids.length; j++) supply[j] = supply[j]! + (income[i]![ids[j]!] ?? 0)
    totals.push(supply.map(Math.floor))
    return slot.recipes.map(({r,energy}) => ({
      id: r.id, energy, needs: r.ingredients.map(x => {
        const pos = ids.indexOf(x.id)
        return { pos, count: x.count, limit: Math.floor(supply[pos]!) - x.count }
      }),
    })).filter(x => x.needs.every(n => n.limit >= 0))
  })
  // At layer i, all paths have the same cumulative supply. If the
  // consumption is below free[i], even spending the maximum on every
  // remaining prefix cannot exhaust that ingredient. It no longer separates
  // states. Do not apply this to live inventories (capacity and filler matter).
  const free = Array.from({length:slots.length+1},()=>ids.map(()=>Infinity))
  for (let i=slots.length-1;i>=0;i--) {
    const max = ids.map(()=>0)
    for (const c of choices[i]!) for (const x of c.needs) max[x.pos]=Math.max(max[x.pos]!,x.count)
    for (let j=0;j<ids.length;j++) {
      const later=free[i+1]![j]!
      free[i]![j]=max[j] ? Math.min(totals[i]![j]!,later)-max[j]! : later
    }
  }
  function compress(used:number[], i:number) {
    const row=free[i]!
    return used.map((n,j)=>Math.max(n,row[j]!))
  }
  type State = { used: number[], score: number, previous?: State, minute?: number, recipe?: number }
  const root: State = { used: ids.map(() => 0), score: 0 }
  const upper = Array<number>(slots.length+1).fill(0)
  for (let i=slots.length-1; i>=0; i--) {
    upper[i] = upper[i+1]! + Math.max(0,...choices[i]!.map(x => x.energy))
  }
  function visit(state: State, i: number, emit: (next: State) => void) {
    for (const { id,energy,needs } of choices[i]!) {
      if (needs.some(x => state.used[x.pos]! > x.limit)) continue
      const used = state.used.slice()
      for (const x of needs) used[x.pos] = used[x.pos]! + x.count
      emit({ used, score: state.score+energy, previous: state, minute: slots[i]!.minute, recipe: id })
    }
    emit(state)
  }
  let beam = [root]
  let truncated = false, merged = 0, dominated = 0
  const width = high ? 40 : 16
  for (let i=0; i<slots.length; i++) {
    const states = new Map<string,{state:State, usage:number[]}>()
    for (const state of beam) visit(state,i,next => {
      const usage = compress(next.used,i+1)
      const key = usage.join(',')
      const prior = states.get(key)
      if (prior) merged++
      if (!prior || prior.state.score < next.score) states.set(key,{state:next,usage})
    })
    const ranked = [...states.values()].sort((a,b) => b.state.score-a.state.score)
    const frontier: typeof ranked = []
    for (const row of ranked) {
      if (frontier.some(other => other.usage.every((n,j)=> n<=row.usage[j]!))) {
        dominated++
        continue
      }
      if (frontier.length === width) { truncated = true; break }
      frontier.push(row)
    }
    beam = frontier.map(x=>x.state)
    // A low-consumption path can be more valuable when the pot grows later.
    if (frontier.length===width && !beam.includes(ranked.at(-1)!.state)) beam.push(ranked.at(-1)!.state)
  }
  let best = beam[0]!, nodes = 0, complete = true
  const visited = slots.map(() => new Map<string,number>())
  function explore(state: State, i: number) {
    if (i === slots.length) {
      if (state.score > best.score) best = state
      return
    }
    if (state.score + upper[i]! < best.score) return
    if (nodes >= budget) { complete = false; return }
    const key = compress(state.used,i).join(',')
    if ((visited[i]!.get(key) ?? -Infinity) >= state.score) return
    visited[i]!.set(key,state.score)
    nodes++
    visit(state,i,next => explore(next,i+1))
  }
  if (truncated || !budget) explore(root,0)
  const plan: Record<number,number> = {}
  for (let row=best; row.previous; row=row.previous) plan[row.minute!]=row.recipe!
  return { plan, score: best.score, complete, nodes, merged, dominated }
}
