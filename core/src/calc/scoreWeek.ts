import { createBoxProfileScanner, type BoxProfileMember } from './scoreBoxProfile'
import { scoreBounds, type ScorePolicy, type ScoreRequest } from './scorePlan'
import { forecastChanges, rotationClock, type MealSlot } from './scoreRotation'
import { teamRestrictionError } from './teamRestrictions'
import type { FastProfile } from './scoreOptimizer'
import { PokemonSpecialty } from './pokemonCategories'
import { pokeById } from './data'

export interface ParentEvidence { leaders: number[], zero: number[], close: number[] }
export interface MealOpportunity extends MealSlot {
  pot: number
  nextPot?: number
  critGain: number
}
type Direction = 'A' | 'B' | 'C' | 'D' | 'E'
type Proposal = { direction: Direction, weight: number, reason: string, policy: ScorePolicy }
type Group = ReturnType<typeof cultivation>
const scan = createBoxProfileScanner()
const keyOf = (team: string[]) => JSON.stringify([...team].sort())

export function cultivation(members: BoxProfileMember[]) {
  const mid = members.filter(m => m.level >= 50), high = mid.filter(m => m.level >= 60)
  const berry = mid.filter(m => m.specialty === PokemonSpecialty.Berry && m.subs.includes('berryS'))
  const food = high.filter(m => m.specialty === PokemonSpecialty.Ingredient)
  const skills = mid.filter(m => m.specialty === PokemonSpecialty.Skill && m.full).length
  const fruits = high.filter(m => m.specialty === PokemonSpecialty.Berry).length
  const focused = new Set<string>(), deep = new Set<number>()
  for (const type of new Set(mid.map(m => m.type))) {
    const a = mid.filter(m => m.type === type).length, b = high.filter(m => m.type === type).length
    if (a >= 4 && b >= 2 && (100*a >= 15*mid.length || 100*b >= 15*high.length)) focused.add(type)
  }
  for (const id of new Set(berry.map(m => m.pokeId))) {
    const group = berry.filter(m => m.pokeId === id)
    if (group.length >= 3 && group.filter(m => m.level >= 60).length >= 2) deep.add(id)
  }
  return { focused, deep, broad: new Set(high.map(m => m.type)).size >= 12 || new Set(berry.map(m => m.type)).size >= 12,
    ingredients: food.length >= 12 && food.filter(m => m.subs.includes('ingM')).length >= 8,
    skills: skills >= 12 || (skills >= 6 && skills*5 >= mid.length),
    concentrated: high.length >= 5 && high.length <= 15 && fruits >= 3,
    balanced: fruits >= 6 && food.length >= 10 && skills >= 6 }
}

// Only the proposal layer consumes these estimates. Never credit a skill to inventory.
export function weekPotential(request: ScoreRequest, profiles: Map<string,FastProfile>, slots: MealOpportunity[], box: ScoreRequest['box']) {
  const scanned = scan(box,request.options)
  const tags = cultivation(scanned.training)
  const { start, end } = scoreBounds(request.options)
  const clock = rotationClock(request,slots)
  const roster = scanned.available.filter(m => profiles.has(m.uid)).map(m => {
    const p = profiles.get(m.uid)!
    return { ...m, profile:p, favorite:request.settings.berries.includes(pokeById(m.pokeId)!.berry) }
  })
  const byId = new Map(roster.map(m => [m.uid,m]))
  const fixed = new Set(request.options.fixed)
  const days = (end-start)/1440
  const opportunities = new Map<number, { dish: MealSlot['recipes'][number], count:number }>()
  for (const slot of slots) for (const dish of slot.recipes) {
    const row = opportunities.get(dish.r.id)
    if (!row) opportunities.set(dish.r.id,{dish,count:1})
    else { row.count++; if (dish.energy > row.dish.energy) row.dish = dish }
  }
  const best = [...opportunities.values()].sort((a,b)=>b.count*b.dish.energy-a.count*a.dish.energy)[0]
  const potGap = Math.min(...slots.flatMap(s => s.nextPot ? [s.nextPot-s.pot] : []))
  const critGain = slots.reduce((n,s)=>n+s.critGain,0)
  function potential(parent: ScorePolicy) {
    const team = parent.day[0]!
    const current = team.map(uid=>byId.get(uid)!)
    const target = opportunities.get(parent.recipeId ?? -1) ?? best
    const stock = {...request.options.bag}
    const gaps: Record<number,number> = {}
    let servings = 0
    if (target) {
      const {income} = forecastChanges(request, clock, {[start]:team}, profiles)
      for (const [i,slot] of slots.entries()) {
        for (const [id,amount] of Object.entries(income[i] ?? {})) stock[id]=(stock[id]??0)+amount
        if (!slot.recipes.some(x=>x.r.id===target.dish.r.id)) continue
        const items=target.dish.r.ingredients
        if (items.every(x=>(stock[x.id]??0)>=x.count)) {
          for (const x of items) stock[x.id]=stock[x.id]!-x.count
          servings++
        } else for (const x of items) gaps[x.id]=Math.max(gaps[x.id]??0,x.count-(stock[x.id]??0))
      }
    }
    const donors = roster.filter(m=>!team.includes(m.uid))
    const alternatives = donors.map(m=>{
      const supply = target?.dish.r.ingredients.reduce((n,x)=>n+
        Math.min(gaps[x.id]??0,(m.profile.natural?.[x.id]??0)*days)/x.count,0) ?? 0
      return {m,supply}
    })
    return { current, alternatives, servings, gaps, recipe:target?.dish.r.id, meals:target?.count ?? 0,
      matched:current.filter(m=>m.favorite).length, berry:current.reduce((n,m)=>n+(m.profile.berryEnergy??0),0),
      skill:current.reduce((n,m)=>n+(m.profile.skillEnergy??0),0), potGap, critGain }
  }
  return { tags, roster, byId, fixed, potential, slots, days }
}

type Week = ReturnType<typeof weekPotential>
type Candidate = Week['roster'][number]
function groupSignal(tags:Group,m:Candidate) {
  return tags.focused.has(m.type) || tags.deep.has(m.pokeId)
}

// A roster is independent of collection and meal decisions. Only derive variants
// from an already sampled parent and preserve the other settings by default.
function withRoster(parent: ScorePolicy, team: string[], fixed: boolean): ScorePolicy {
  const original=parent.day[0]!
  const replace=(row:string[])=>keyOf(row)===keyOf(original) ? team : row
  if (!fixed) return {...parent, day:parent.day.map(replace),foodTeamByMeal:parent.foodTeamByMeal?.map(replace)}
  return {...parent,day:[team],sleep:parent.sleep.map(()=>team),settle:parent.settle.map(()=>team),
    switchCap:0, adaptiveDay:false,dayAlternates:undefined,foodTeamByMeal:undefined,sleepAfterCollect:undefined,
    foodWindow:undefined,allowHealerRest:undefined,rotation:undefined,responsive:undefined,relief:undefined}
}

export function proposalBudget(parents:number[], pool:ScorePolicy[], evidence:ParentEvidence, high:boolean) {
  const seen=new Set<string>(), budgets=new Map<number,number>()
  for (const id of parents) {
    const p=pool[id]!
    const key=JSON.stringify([keyOf(p.day[0]!),p.recipeId,p.mealRecipeIds,p.collectMode??'all',p.switchCap])
    if (high && seen.has(key) && !evidence.leaders.includes(id) &&
      parents.some(other=>other!==id && pool[other]!.kind===p.kind)) budgets.set(id,320)
    seen.add(key)
  }
  return budgets
}

export function allocateWeek(week:Week, request:ScoreRequest, pool:ScorePolicy[], parents:number[], evidence:ParentEvidence,
  variants:ScorePolicy[], seats:number[], seen:Set<string>, action:(p:ScorePolicy)=>string) {
  const {tags,slots,fixed,byId}=week
  const limit=Math.min(seats.length,Math.floor(variants.length*0.05),tags.balanced?3:4)
  const offers=new Map<string,Proposal & {reasons:string[]}>()
  const queues:Record<Direction,Proposal[]>={A:[],B:[],C:[],D:[],E:[]}
  const directions=Object.keys(queues) as Direction[]
  const distinct=new Map<string,number>()
  for (const id of parents) if (distinct.size<5 && !distinct.has(keyOf(pool[id]!.day[0]!))) distinct.set(keyOf(pool[id]!.day[0]!),id)
  const leaders=[...new Set(evidence.leaders)]
  const vary=new Set(leaders.map(id=>keyOf(pool[id]!.day[0]!))).size>1
  const zero=request.options.maxSwaps===0
  const groups=new Set<string>()
  function offer(direction:Direction,weight:number,reason:string,policy:ScorePolicy) {
    if (weight<2 || queues[direction].length>=2) return false
    const key=action(policy)
    if (seen.has(key)) return false
    const prior=offers.get(key)
    if (prior) {
      if (!prior.reasons.includes(reason)) prior.reasons.push(reason)
      return false
    }
    const row={direction,weight,reason,policy,reasons:[reason]}
    offers.set(key,row)
    queues[direction].push(row)
    return true
  }
  const observations=[]
  for (const id of leaders) {
    const p=pool[id]!
    if (p.rotation || p.relief || p.day[0]!.length!==5 || p.day[0]!.some(uid=>!byId.has(uid))) continue
    const {current,alternatives,...metrics}=week.potential(p)
    const {gaps,recipe,servings,meals,critGain,potGap}=metrics
    const base=withRoster(p,p.day[0]!,zero || evidence.zero.includes(id))
    const replaceable=current.filter(m=>!fixed.has(m.uid)).sort((a,b)=>a.profile.direct-b.profile.direct)
    const distinctDonors=new Set(alternatives.map(x=>x.m.type)).size
    const changes= !zero && (request.options.minStay??0)<week.days*1440
    const legal=(out:Candidate,m:Candidate)=>!teamRestrictionError(current.map(x=>x===out?m:x)) &&
      (!out.roles.heal || m.roles.heal || current.some(x=>x!==out && x.roles.heal))
    const swap=(out:Candidate,m:Candidate)=>withRoster(p,current.map(x=>x===out?m.uid:x.uid),zero)
    const ranked=[...alternatives].sort((a,b)=>b.m.profile.direct-a.m.profile.direct)
    const first=(predicate:(m:Candidate)=>boolean)=>ranked.find(x=>predicate(x.m))?.m
    const strengths={
      berry:first(m=>m.roles.berry), charge:first(m=>m.roles.charge), support:first(m=>m.roles.support),
      cooking:first(m=>(m.roles.pot && Number.isFinite(potGap)) || (m.roles.crit && critGain>0)),
      synergy:first(m=>m.roles.heal || m.subs.includes('helpingBonus')), food:first(m=>m.roles.food),
    }
    observations.push({id,...metrics,alternatives:Object.fromEntries(Object.entries(strengths).map(([k,m])=>[k,m?.uid])),
      suppliers:alternatives.filter(x=>x.supply>0).sort((a,b)=>b.supply-a.supply).slice(0,3).map(x=>[x.m.uid,x.supply])})
    const byType=new Map<string, {weight:number, gain:number, out:Candidate, m:Candidate}>()
    for (const {m} of ranked) {
      const weight=Number(groupSignal(tags,m))+Number(m.favorite)+Number(current.some(x=>x.type===m.type))
      if (weight<2 || !m.roles.berry) continue
      const out=replaceable.find(x=>x.type!==m.type && legal(x,m)) ?? replaceable.find(x=>legal(x,m))
      if (!out) continue
      const gain=m.profile.direct-out.profile.direct,prior=byType.get(m.type)
      if (!prior || weight>prior.weight || weight===prior.weight && gain>prior.gain) byType.set(m.type,{weight,gain,out,m})
    }
    for (const [type,row] of [...byType].sort((a,b)=>b[1].weight-a[1].weight || b[1].gain-a[1].gain || (a[0]<b[0]?-1:1))) {
      if (!groups.has(type) && offer('A',row.weight,type,swap(row.out,row.m))) groups.add(type)
    }
    const broad=Number(tags.broad)+Number(replaceable.length>=2 && distinctDonors>=2)+Number(vary || !evidence.zero.includes(id))
    for (const {m} of ranked) {
      if (!leaders.some(other=>pool[other]!.day[0]!.includes(m.uid))) continue
      const out=replaceable.find(x=>x.type!==m.type && legal(x,m))
      if (out) offer('B',broad,'cross',swap(out,m))
      if (queues.B.length===2) break
    }
    if (recipe && servings<meals) for (const {m,supply} of alternatives.sort((a,b)=>b.supply-a.supply)) {
      if (!supply || queues.C.length>=2) break
      const out=replaceable.find(x=>legal(x,m) && Object.keys(gaps).some(k=>gaps[+k]!>0 &&
        (m.profile.natural?.[+k]??0)>(x.profile.natural?.[+k]??0)))
      if (out) offer('C',1+Number(tags.ingredients)+Number(p.recipeId===recipe),'supply',
        {...swap(out,m),recipeId:recipe,mealRecipeIds:request.options.meals.map(()=>recipe),rollingReserve:true,reserveMeals:1})
    }
    const skillWeight=Number(tags.skills)+Number(current.some(m=>(m.profile.procs??0)>0))+
      Number(evidence.close.includes(id) || evidence.zero.includes(id) && p.collectMode==='none')
    if (p.collectMode!=='targeted') offer('D',skillWeight,'targeted',{...base,collectMode:'targeted'})
    for (const m of [strengths.charge,strengths.support,strengths.cooking,strengths.synergy]) {
      if (!m || queues.D.length===2) continue
      const out=replaceable.find(x=>legal(x,m))
      if (out) offer('D',skillWeight,m.roles.charge?'charge':m.roles.support?'support':m.roles.crit||m.roles.pot?'cooking':'synergy',swap(out,m))
    }
    const consensus=[...distinct.values()].filter(i=>pool[i]!.day[0]!.filter(uid=>p.day[0]!.includes(uid)).length>=4).length
    if (slots.length>=2 && slots.some(x=>x.recipes.length>=2)) {
      const weight=1+Number(tags.concentrated)+Number(consensus>=3 || evidence.zero.includes(evidence.leaders[2]!))
      const steady=withRoster(p,p.day[0]!,true)
      if (!queues.E.length) offer('E',weight,'rolling',{...steady,rollingPlan:true,planMeals:false,rollingReserve:true})
      offer('E',weight,'pair',{...steady,rollingPlan:false,planMeals:true,reserveMeals:1,mealFallback:'surplus'})
    }
    if (changes && evidence.zero.includes(id) && p.sleep.some(team=>keyOf(team)!==keyOf(p.day[0]!)))
      offer('B',broad,'day-night',{...p,switchCap:1,collectMode:'targeted'})
  }
  const counts={A:0,B:0,C:0,D:0,E:0}
  const picks=[]
  for (const q of Object.values(queues)) q.sort((a,b)=>b.weight-a.weight)
  for (const seat of seats.slice(0,limit)) {
    const d=directions.filter(k=>queues[k].length && counts[k]<Math.min(2,Math.ceil(limit/2)))
      .sort((a,b)=>queues[b][0]!.weight/(1+counts[b])-queues[a][0]!.weight/(1+counts[a]) || counts[a]-counts[b])[0]
    if (!d) break
    const row=queues[d].shift()!
    counts[d]++
    picks.push({seat,...row})
  }
  return {limit,picks,observations,counts}
}
