import { scoreBounds, scoreMealMinute, scoreSleeps, seededRandom, type ScorePolicy, type ScoreRequest } from './scorePlan'
import { teamRestrictionError } from './teamRestrictions'
import type { FastProfile } from './scoreOptimizer'
import { proposalAttempts, scoreCandidatePools } from './scoreCandidatePools'

type Bag = Record<number, number>
type Team = string[]
type DayLayout = { teams: Team[], lengths: number[] }
export type Layout = DayLayout & { daily?: Record<number, DayLayout> }
export interface MealSlot {
  minute: number
  recipes: { r: { id: number, ingredients: readonly { id: number, count: number }[] }, energy: number }[]
}
export interface Forecast { income: Bag[], direct: number, changes: Record<number, Team> }
type Dish = MealSlot['recipes'][number]['r']
export type SelectFoodTeam = (recipe: Dish) => Team
const key = (team: Team) => JSON.stringify([...team].sort())
const add = (bag: Bag, id: number, n: number) => { bag[id] = (bag[id] ?? 0) + n }

// A rotation can only take effect at a real collection, sleep or wake node.
// Use absolute minutes so a late dinner and a split sleep can cross midnight.
export function rotationClock(request: ScoreRequest, slots: MealSlot[]) {
  const o = request.options
  const { start, end } = scoreBounds(o)
  const sleeps = scoreSleeps(o, request.settings)
  const times = new Set([start, ...slots.map(s => s.minute)])
  for (let t = start + o.collectMinutes; t < end; t += o.collectMinutes) times.add(t)
  for (const s of sleeps) {
    if (s.start >= start) times.add(s.start)
    if (s.end < end) times.add(s.end)
    if (s.collect) for (let t = s.start + o.sleeps[s.slot]!.collectMinutes; t < s.end && t < end; t += o.sleeps[s.slot]!.collectMinutes) {
      if (t > start) times.add(t)
    }
  }
  const meals = o.meals.map(scoreMealMinute)
  return [...times].sort((a,b) => a-b).flatMap(t => {
    const s = sleeps.find(x => x.start <= t && t < x.end)
    const wake = sleeps.some(x => x.end === t)
    const node = t === start || wake || (s ? t === s.start || s.collect && (t-s.start) % o.sleeps[s.slot]!.collectMinutes === 0
      : (t-start) % o.collectMinutes === 0)
    const meal = slots.findIndex(slot => slot.minute === t)
    if (!node && meal < 0) return []
    const day = Math.floor((t-240)/1440)
    const clock = t-day*1440
    const next = Math.max(0, meals.findIndex(m => m > clock))
    const until = meals[next]! - clock + (meals[next]! <= clock ? 1440 : 0)
    const toSleep = (sleeps.find(x => x.start > t)?.start ?? Infinity) - t
    return [{ t, day, node, meal, next, until, toSleep, collect: node && t > start && (wake || s?.start !== t),
      night: s ? 5 + 2*s.slot + Number(t !== start && t > s.start) : 0 }]
  })
}

export function forecastRotation(request: ScoreRequest, clock: ReturnType<typeof rotationClock>, layout: Layout,
  profiles: Map<string, FastProfile>, cap: number) {
  return forecastChanges(request,clock,rotationChanges(request,clock,layout,cap),profiles)
}

// A different set of shift lengths need not change the actual lineup.
// Compare the realized switches, including their absolute times, before
// projecting production or re-solving the menu.
function rotationChanges(request:ScoreRequest,clock:ReturnType<typeof rotationClock>,layout:Layout,
  cap:number,keys=new WeakMap<Team,string>()) {
  const { start } = scoreBounds(request.options)
  const changes: Record<number, Team> = {}
  let current: Team = [], last = start, swaps = 0, day = -Infinity
  let activeKey = ''
  for (const event of clock) {
    if (!event.node) continue
    if (day !== event.day) { swaps = 0; day = event.day }
    if (current.length && (swaps >= cap || event.t-last < (request.options.minStay ?? 0))) continue
    const plan = layout.daily?.[day] ?? layout
    const i = event.night || (event.toSleep <= plan.lengths[3]! ? 4 :
      event.until <= plan.lengths[event.next]! ? 1+event.next : 0)
    const team = plan.teams[i]!
    if (team === current) continue
    let candidate = keys.get(team)
    if (!candidate) { candidate = key(team); keys.set(team,candidate) }
    if (candidate === activeKey) continue
    if (current.length) swaps++
    current = team
    activeKey = candidate
    changes[event.t] = team
    last = event.t
  }
  return changes
}

export function forecastChanges(request: ScoreRequest, clock: ReturnType<typeof rotationClock>,
  changes: Forecast['changes'], profiles: Map<string, FastProfile>): Forecast {
  const {start,end} = scoreBounds(request.options)
  // A member staying through multiple collections contributes the same
  // linear rate. Only flush at the last collection before each meal, or exit.
  const income: Bag[] = []
  const since = new Map<string,number>()
  let available: Bag = {}, direct = 0, lastCollect = start
  function gather(uid: string, t: number) {
    const minutes = t-since.get(uid)!
    if (minutes <= 0) return
    const member = profiles.get(uid)!
    const rates = member.natural ?? member.ingredients
    for (const id in rates) add(available,+id,rates[+id]! * (minutes/1440))
    since.set(uid,t)
  }
  let from = start
  let current: Team = []
  for (const e of clock) {
    if (e.collect) lastCollect = e.t
    const team = changes[e.t]
    if (team) {
      for (const uid of current) {
        direct += profiles.get(uid)!.direct * ((e.t-from)/1440)
        if (!team.includes(uid)) { gather(uid,e.t); since.delete(uid) }
      }
      for (const uid of team) if (!since.has(uid)) since.set(uid,e.t)
      current = team
      from = e.t
    }
    if (e.meal >= 0) {
      for (const uid of current) gather(uid,lastCollect)
      income.push(available)
      available = {}
    }
  }
  for (const uid of current) direct += profiles.get(uid)!.direct * ((end-from)/1440)
  return { direct, changes, income }
}

// Rank one repeated dish by the energy of servings available at their meal
// deadlines. Slots already enforce category, activity, pot and planning bounds.
export function rotationRecipe(slots: MealSlot[], income: Bag[], initial: Bag) {
  const stock = { ...initial }
  const scores = new Map<number, { dish: Dish, portions: number, energy: number }>()
  for (const [i, slot] of slots.entries()) {
    const gain = income[i]!
    for (const id in gain) add(stock,+id,gain[+id]!)
    for (const { r, energy } of slot.recipes) {
      const row = scores.get(r.id)
      const portions = (row?.portions ?? 0) + 1
      if (!r.ingredients.every(x => (stock[x.id] ?? 0) >= portions*x.count)) continue
      if (row) { row.portions = portions; row.energy += energy }
      else scores.set(r.id, { dish: r, portions, energy })
    }
  }
  let best: Dish | undefined, top = 0
  for (const row of scores.values()) {
    if (row.energy > top) { best = row.dish; top = row.energy }
  }
  return best
}

export function rotationDurations(step: number, parent: ScorePolicy) {
  return [step, parent.rotateMinutes, 360]
}

// A cheap chronological objective for roster moves. Re-solve the full recipe
// sequence for the winners; only actual simulations can qualify a plan.
export function rotationSearch(request: ScoreRequest, slots: MealSlot[], profiles: Map<string, FastProfile>,
  selectFoodTeam?: SelectFoodTeam, pools = scoreCandidatePools(request, profiles, slots)) {
  const clock = rotationClock(request, slots)
  const o = request.options
  const fixed = new Set(o.fixed)
  const box = new Map(request.box.map(p => [p.uid,p]))
  const high = o.precision === 'high'
  const step = o.collectMinutes
  const { start } = scoreBounds(o)
  const recipeByTeam = new Map<string, Dish | undefined>()
  const suppliers = new Map<number, Team>()
  function foodTarget(team: Team) {
    const k = key(team)
    if (!recipeByTeam.has(k)) {
      // No supplier or future switch may help its own recipe qualify.
      const current = forecastChanges(request,clock,{ [start]: team },profiles)
      recipeByTeam.set(k,rotationRecipe(slots,current.income,o.bag))
    }
    return recipeByTeam.get(k)
  }
  function value(f: Forecast, foodWeight: number, target?: Dish) {
    const bag: Bag = { ...o.bag }
    let meals = 0, served = !target
    for (const [i, slot] of slots.entries()) {
      const gain = f.income[i]!
      for (const id in gain) add(bag,+id,gain[+id]!)
      const next = slot.recipes.find(({r}) => r.ingredients.every(x => (bag[x.id] ?? 0) >= x.count))
      if (!next) continue
      served ||= next.r.id === target?.id
      meals += next.energy
      for (const x of next.r.ingredients) add(bag,x.id,-x.count)
    }
    if (!served) return -Infinity
    return f.direct + meals * (1+request.settings.areaBonus) * foodWeight
  }
  return (parent: ScorePolicy, id: number, improved: Team) => {
    const cap = Math.min(o.maxSwaps ?? Infinity, parent.switchCap ?? Infinity)
    const original = parent.day[0]!
    const target = cap > 0 && slots.length && selectFoodTeam ? foodTarget(original) : undefined
    const foods = o.meals.map((_,i) => parent.foodTeamByMeal?.[i] ?? parent.day.at(-1)!)
    const primary = pools(parent.recipeId)
    const mealPools = foods.map((_,i) => pools(parent.mealRecipeIds?.[i] ?? parent.recipeId))
    const nights = parent.sleep.flatMap((team,i) => [team,parent.sleepAfterCollect?.[i] ?? team])
    const base = { teams: [original,...foods,original,...nights], lengths: [step,step,step,0] }
    // Layout mutations always replace whole arrays. Object IDs preserve
    // member order and distinguish any newly sampled team. Limit the
    // lookup to this parent, cap and clock (at most five short chains).
    const keys = new WeakMap<Team,string>()
    const teamsById = new Map<Team,number>()
    const predictions = new Map<string,Forecast>()
    const predict = (l:Layout) => {
      const changes=rotationChanges(request,clock,l,cap,keys)
      let signature=''
      for (const minute in changes) {
        const team=changes[+minute]!
        let id=teamsById.get(team)
        if (id===undefined) teamsById.set(team,id=teamsById.size)
        signature+=minute+'='+id+';'
      }
      let prediction=predictions.get(signature)
      if (!prediction) {
        prediction=forecastChanges(request,clock,changes,profiles)
        predictions.set(signature,prediction)
      }
      return prediction
    }
    const results = [{ layout: base, forecast: predict(base) }]
    // Compare keeping the current daytime team (duration zero) and short
    // supplier shifts under the same night rules. Only a gain over the
    // parent that actually serves the target earns a full menu solve.
    if (target && selectFoodTeam) {
      if (!suppliers.has(target.id)) suppliers.set(target.id,selectFoodTeam(target))
      const food = suppliers.get(target.id)!
      const teams = [original,food,food,food,original,...nights]
      const durations = new Set(key(food) === key(original) ? [0] : [0,...rotationDurations(step,parent)])
      let score = value(results[0]!.forecast,1)
      let winner: typeof results[number] | undefined
      for (const duration of durations) {
        if (!duration && foods.every(team => team === original)) continue
        const layout = { teams, lengths:[duration,duration,duration,0] }
        const forecast = predict(layout)
        const trial = value(forecast,1,target)
        if (trial > score) { score = trial; winner = { layout, forecast } }
      }
      if (winner) results.push(winner)
    }
    const starts = high ? 5 : 3
    for (let k=0; k<starts; k++) {
      const rand = seededRandom(o.seed + 65537*(id+1) + k*1009)
      const pick = <T>(items: T[]) => items[Math.floor(rand()*items.length)]!
      const foodWeight = [1,1.6,0.6,1.3,0.85][k]!
      const initialDay = k === 1 ? foods[0]! : improved
      let layout = { teams: [initialDay,...foods,nights[0]!,...nights], lengths: [step*k,step*k,step*k,step] }
      let forecast = predict(layout)
      let score = value(forecast,foodWeight)
      let best = { layout,forecast,score }
      const steps = proposalAttempts(high ? 48 : 24)
      for (let i=0; i<steps; i++) {
        const teams = [...layout.teams], lengths = [...layout.lengths]
        if (cap && rand() < 0.35) {
          lengths[Math.floor(rand()*4)] = pick([0,step,2*step,3*step,360,720])
        } else {
          const at = cap ? Math.floor(rand()*teams.length) : 0
          const team = [...teams[at]!]
          const movable = team.filter(uid => !fixed.has(uid))
          if (!movable.length) continue
          if (rand() < 0.2) teams[at] = pick(teams)
          else {
            const outgoing = pick(movable)
            const uid = (mealPools[at-1] ?? primary).draw(rand, team, outgoing)
            if (!uid) continue
            team[team.indexOf(outgoing)] = uid
            if (teamRestrictionError(team.map(uid => box.get(uid)!))) continue
            teams[at] = team
          }
        }
        const candidate = { teams,lengths }
        const next = predict(candidate)
        // Keep the acceptance draw even on a hit, so later proposals
        // consume exactly the original sequence of random numbers.
        const n = next===forecast ? score : value(next,foodWeight)
        const temperature = Math.max(1,score)*0.04*(1-i/steps)**2
        if (n > score || rand() < Math.exp((n-score)/temperature)) {
          layout = candidate; forecast = next; score = n
        }
        if (n > best.score) best = { layout:candidate,forecast:next,score:n }
      }
      results.push(best)
    }
    return results
  }
}

// A separate challenger works backwards from the desired meals. The previous
// inventory forecast is only a search signal; it never changes the live bag.
export function planDailyRotation(request: ScoreRequest, slots: MealSlot[], profiles: Map<string,FastProfile>,
  parent: ScorePolicy, base: Layout, pools = scoreCandidatePools(request, profiles, slots)) {
  const clock = rotationClock(request,slots)
  const o = request.options
  const cap = Math.min(o.maxSwaps ?? Infinity,parent.switchCap ?? Infinity)
  const fixed = new Set(o.fixed)
  const box = new Map(request.box.map(p => [p.uid,p]))
  const daily: Record<number,DayLayout> = {}
  const layout = { ...base,daily }
  const project = () => forecastRotation(request,clock,layout,profiles,cap)
  let forecast = project()
  const days = [...new Set(slots.map(slot => Math.floor((slot.minute-240)/1440)))]
  const balance: Bag = { ...o.bag }
  const gameDay = (i: number) => Math.floor((slots[i]!.minute-240)/1440)
  for (const day of days) {
    const indices = slots.map((_,i) => i).filter(i => gameDay(i) === day)
    const projected = { ...balance }
    const need: Bag = {}
    const targets = new Map<number,MealSlot['recipes'][number]>()
    for (const i of indices) {
      const slot = slots[i]!
      const meal = o.meals.map(scoreMealMinute).indexOf(slot.minute-day*1440)
      const desired = parent.mealRecipeIds?.[meal] ?? parent.recipeId
      const target = slot.recipes.find(x => x.r.id === desired) ?? slot.recipes[0]
      if (!target) continue
      targets.set(i,target)
      for (const x of target.r.ingredients) add(need,x.id,x.count)
      for (const [id,n] of Object.entries(forecast.income[i]!)) add(projected,+id,n)
    }
    // Saturday may profitably prepare for the first expanded-pot meal.
    if (day === 5) {
      const sunday = slots.find(s => Math.floor((s.minute-240)/1440) === 6)
      for (const x of sunday?.recipes[0]?.r.ingredients ?? []) add(need,x.id,x.count)
    }
    const teams = [...base.teams], lengths = [...base.lengths]
    const gaps = new Map<number,number>()
    for (const [k,n] of Object.entries(need)) {
      const id = +k
      const available = projected[id] ?? 0
      // A half-standard-deviation buffer favors steadier supply. Approximate
      // random batches only, never apply a variance penalty to initial stock.
      const qty = Math.max(0,available-(balance[id] ?? 0))
      const group = new Set(teams.slice(0,4).flat())
      let variance = 0, average = 0
      for (const uid of group) {
        const p = profiles.get(uid)!
        const rate = p.ingredients[id] ?? 0
        variance += rate * (p.batch?.[id] ?? 1)
        average += rate
      }
      const buffer = average > 0 ? Math.sqrt(qty*variance/average)*0.5 : 0
      if (n+buffer > available) gaps.set(id,n+buffer-available)
    }
    const importance = new Map<number,number>()
    for (const target of targets.values()) for (const x of target.r.ingredients) {
      const value = target.energy / target.r.ingredients.length / x.count
      importance.set(x.id,Math.max(importance.get(x.id) ?? 0,value))
    }
    if (day === 5) {
      const target = slots.find(s => Math.floor((s.minute-240)/1440) === 6)?.recipes[0]
      if (target) for (const x of target.r.ingredients) {
        importance.set(x.id,Math.max(importance.get(x.id) ?? 0,target.energy/target.r.ingredients.length/x.count))
      }
    }
    for (const i of indices) {
      const slot = slots[i]!
      const meal = o.meals.map(scoreMealMinute).indexOf(slot.minute-day*1440)
      if (!gaps.size) { lengths[meal] = 0; continue }
      const team = [...teams[0]!]
      const window = clock.filter(e => e.node && !e.night && e.day === day && e.next === meal && e.t < slot.minute)
      if (!window.length) continue
      const maxMinutes = slot.minute-window[0]!.t
      const donors = pools(targets.get(i)?.r.id ?? parent.recipeId).shortlist
      const replaced = new Set<string>()
      for (let n=0; n<team.length; n++) {
        let best = 0, incoming = '', at = -1
        for (let j=0;j<team.length;j++) {
          const outgoing = team[j]!
          if (fixed.has(outgoing) || replaced.has(outgoing)) continue
          const old = profiles.get(outgoing)!
          for (const uid of donors) {
            const p = profiles.get(uid)!
            if (team.includes(uid) || old.healer && !p.healer) continue
            let score = (p.direct-old.direct)*maxMinutes/1440
            let useful = false
            for (const [id,gap] of gaps) {
              const extra = ((p.ingredients[id] ?? 0)-(old.ingredients[id] ?? 0))*maxMinutes/1440
              useful ||= extra > 0
              score += Math.min(gap,extra)*(importance.get(id) ?? 0)*(1+request.settings.areaBonus)
            }
            if (!useful || score <= best) continue
            if (teamRestrictionError(team.map((member,k) => box.get(j === k ? uid : member)!))) continue
            best = score; incoming = uid; at = j
          }
        }
        if (at < 0) break
        replaced.add(incoming)
        team[at] = incoming
      }
      const rate = (id: number) => team.reduce((sum,uid,j) =>
        sum+(profiles.get(uid)!.ingredients[id] ?? 0)-(profiles.get(teams[0]![j]!)!.ingredients[id] ?? 0),0)
      let minutes = 0
      for (const [id,gap] of gaps) if (rate(id)>0) minutes = Math.max(minutes,1440*gap/rate(id))
      if (!minutes) continue
      const duration = Math.min(maxMinutes,Math.ceil(minutes/o.collectMinutes)*o.collectMinutes)
      teams[meal+1] = team
      lengths[meal] = duration
      for (const [id,gap] of gaps) {
        const left = gap - duration*rate(id)/1440
        if (left <= 0) gaps.delete(id)
        else gaps.set(id,left)
      }
    }
    daily[day] = { teams,lengths }
    forecast = project()
    for (const i of indices) {
      for (const [id,n] of Object.entries(forecast.income[i]!)) add(balance,+id,n)
      const target = targets.get(i)
      const can = (x: MealSlot['recipes'][number]) => x.r.ingredients.every(y => (balance[y.id] ?? 0) >= y.count)
      const meal = target && can(target) ? target : slots[i]!.recipes.find(can)
      if (meal) for (const x of meal.r.ingredients) add(balance,x.id,-x.count)
    }
  }
  return { layout,forecast }
}


// Optimize the linear roster proxy on legal decision nodes. Price only the
// projected shortfall of the target dishes. The subsequent inventory solve
// uses actual collection boundaries, not these marginal values.
export function timeRotation(request: ScoreRequest, slots: MealSlot[], profiles: Map<string,FastProfile>,
  parent: ScorePolicy, layout: Layout, baseline: Forecast, plan: Record<number,number>) {
  const clock = rotationClock(request,slots)
  const nodes = clock.filter(e=>e.node)
  const {end} = scoreBounds(request.options)
  const o = request.options
  const cap = Math.min(o.maxSwaps ?? Infinity,parent.switchCap ?? Infinity)
  const stay = o.minStay ?? 0
  const teams = [...new Map(layout.teams.map(t=>[key(t),t] as const)).values()]
  const daytime = [...new Set(layout.teams.slice(0,5).map(t=>teams.findIndex(x=>key(x)===key(t))))]
  const stock = {...o.bag}
  const prices = slots.map((slot,i)=>{
    const rate: Bag = {}
    const gain = baseline.income[i]!
    for (const id in gain) add(stock,+id,gain[+id]!)
    const dish = slot.recipes.find(x=>x.r.id===plan[slot.minute]) ?? slot.recipes[0]
    if (dish) for (const x of dish.r.ingredients) {
      const gap = Math.max(0,x.count-(stock[x.id] ?? 0))
      if (gap) rate[x.id] = dish.energy*(1+request.settings.areaBonus)*gap /
        (dish.r.ingredients.length*x.count*x.count)
      if (plan[slot.minute]) add(stock,x.id,-x.count)
    }
    return rate
  })
  const rates = [...prices,{} as Bag].map(price=>teams.map(team=>team.reduce((sum,uid)=>{
    const profile = profiles.get(uid)!
    let value = profile.direct
    for (const id in price) value += price[+id]!*(profile.ingredients[+id] ?? 0)
    return sum+value
  },0)))
  type Path = { team:number, last:number, swaps:number, total:number, score:number, prev?:Path }
  let paths:Path[] = [], meal = 0
  const better = (a:Path,b:Path)=>a.score>b.score || a.score===b.score && a.total<b.total
  for (const [i,e] of nodes.entries()) {
    while (meal<slots.length && slots[meal]!.minute<=e.t) meal++
    const dt = (nodes[i+1]?.t ?? end)-e.t
    const options = e.night ? [teams.findIndex(t=>key(t)===key(layout.teams[e.night]!))] : daytime
    const next = new Map<string,Path>()
    for (const path of paths.length ? paths : [undefined]) {
      const swaps = nodes[i-1]?.day===e.day ? path?.swaps ?? 0 : 0
      const locked = path && (swaps>=cap || e.t-path.last<stay)
      for (const team of locked ? [path!.team] : options) {
        const change = !!path && path.team!==team
        const last = !path || change ? e.t : path.last
        const row = {team,last,swaps:swaps+Number(change),total:(path?.total ?? 0)+Number(change),
          prev: !path || change ? path : path.prev, score:(path?.score ?? 0)+rates[meal]![team]!*dt}
        const k = team+','+(cap===Infinity ? 0 : row.swaps)+','+(last+stay>e.t+dt ? last : 0)
        const prev = next.get(k)
        if (!prev || better(row,prev)) next.set(k,row)
      }
    }
    paths = [...next.values()].sort((a,b)=>b.score-a.score || a.total-b.total).slice(0,o.precision==='high'?48:24)
  }
  const changes: Forecast['changes'] = {}
  for (let path: Path | undefined = paths[0]; path; path = path.prev) changes[path.last] = teams[path.team]!
  return forecastChanges(request,clock,changes,profiles)
}
