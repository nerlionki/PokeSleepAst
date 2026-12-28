import type { FastProfile } from './scoreOptimizer'
import type { ScorePolicy, ScoreRequest } from './scorePlan'
import type { MealSlot } from './scoreRotation'
import { scoreBounds } from './scorePlan'
import { activityValues, snapshotActivity } from './activities'
import { pokeById } from './data'
import { exEffects } from './exEffects'
import { effectiveSkillLevel } from './member'
import { resolveMemberSkill } from './mew'
import { skillStorageLimit } from './specialty'
import { teamRestrictionError } from './teamRestrictions'

import { actorSkill, clampSkillLevel } from './mainSkills'
import { modelAmount, modelIngredientPool, type ModelContext } from './skillModel'
import { jointSupply, type Food, type Outcome } from './scoreSupply'
import type { SkillAmount } from './skillModelTypes'

type Need = { id:number, count:number }
type Draw = { amount:number, p:number }

// Only model unconditional, limited-pool draws. The live skill engine remains
// authoritative for other effects, conditional chains and actual settlement.
function amounts(value:SkillAmount, ctx:ModelContext):Draw[] {
  if (typeof value === 'number' || 'column' in value || 'level' in value)
    return [{amount:modelAmount(value,ctx),p:1}]
  if ('expected' in value) return amounts(value.sampled,ctx)
  if ('randomMultiplier' in value) {
    const {hit,miss,chance}=value.randomMultiplier
    return [{amount:hit,p:chance},{amount:miss,p:1-chance}]
  }
  if ('multiply' in value) return value.multiply.reduce<Draw[]>((rows,x)=>{
    const factor=amounts(x,ctx)
    return rows.flatMap(a=>factor.map(b=>({amount:a.amount*b.amount,p:a.p*b.p})))
  },[{amount:1,p:1}])
  return []
}

export function selectionDraw(pokeId:number, name:string, id:number|undefined, level:number, multiplier:number):Outcome[] {
  const skill=actorSkill(name,pokeId,id)
  const effect=skill?.model.effects.find(e=>e.op==='ingredients' && e.pool?.length && (!e.profiles || e.profiles.includes('sampled')))
  if (!skill || !effect?.pool || effect.amount==null || effect.condition || effect.target || effect.roundingBonus!=null) return []
  const chance=effect.chance
  if (chance && !('probability' in chance)) return []
  const hit=chance ? chance.test==='gte' ? 1-chance.probability : chance.probability : 1
  const actor={pokeId,skill:name,berry:'',energy:0}
  const ctx:ModelContext={profile:'sampled',skill,actor,team:[actor],level:clampSkillLevel(skill.name,level),
    firstIngredient:'',random:()=>{throw new Error('Unexpected random skill estimate')}}
  const pool=modelIngredientPool(effect.pool)
  const rows=amounts(effect.amount,ctx).flatMap(x=>pool.map(item=>({
    food:{[item.id]:Math.floor(x.amount*multiplier)},p:hit*x.p/pool.length,
  })))
  return rows.length && hit<1 ? [...rows,{food:{},p:1-hit}] : rows
}

// Distribution up to the next collection. A fractional help is a mixture
// of adjacent counts. Stored activations beyond capacity have no value.
export function selectionSupply(draw:Outcome[], helps:number, rate:number, capacity:number):Outcome[] {
  if (!draw.length || !(helps>0 && rate>0 && capacity>0)) return [{food:{},p:1}]
  const counts=Array<number>(capacity+1).fill(0)
  counts[0]=1
  for(let n=0;n<helps;n++){
    const p=Math.min(rate,1)*Math.min(1,helps-n)
    for(let i=capacity;i>0;i--) counts[i]=counts[i]!*(i===capacity?1:1-p)+counts[i-1]!*p
    counts[0]!*=1-p
  }
  return counts.flatMap((mass,i)=>mass ? jointSupply(Array<Outcome[]>(i).fill(draw))
    .map(x=>({food:x.food,p:x.p*mass})) : [])
}

// Score one recipe against actual stock, natural delivery and one joint
// skill distribution. Never add the combined production estimate here.
export function mealCoverage(needs:readonly Need[], stock:Food, natural:Food, outcomes:Outcome[]) {
  const gaps=needs.map(x=>Math.max(0,x.count-(stock[x.id]??0)-(natural[x.id]??0)))
  let complete=0, fraction=0
  for(const {food,p} of outcomes){
    let missing=0
    for(let i=0;i<needs.length;i++){
      const x=needs[i]!
      missing+=Math.max(0,gaps[i]!-(food[x.id]??0))/x.count
    }
    if (!missing) complete+=p
    fraction+=p*(1-missing/needs.length)
  }
  return {complete,fraction}
}

export function coverageValue(v:ReturnType<typeof mealCoverage>, energy:number) {
  return energy*(v.complete+v.fraction)/2
}

// One draw is shared by the entire window. Natural supply is cumulative.
// Consume a successful recipe once and count unfinished stock only at the
// end, so a shortage carried into the next meal cannot earn repeated credit.
export function consecutiveCoverage(needs:ReadonlyArray<{id:number,count:number}>, stock:Food,
  windows:Food[], outcomes:Outcome[]) {
  let complete=0, fraction=0
  for (const {food,p} of outcomes) {
    let cooked=0, progress=0
    for (const supply of windows) {
      let missing=0
      for (const x of needs) {
        const available=(stock[x.id]??0)+(supply[x.id]??0)+(food[x.id]??0)-cooked*x.count
        missing+=Math.max(0,x.count-available)/x.count
      }
      if (!missing) { cooked++; progress=0 }
      else progress=1-missing/needs.length
    }
    complete+=p*cooked
    fraction+=p*(cooked+progress)
  }
  return {complete,fraction}
}

const empty:Outcome[]=[{food:{},p:1}]

// A screening estimate only. Compare one collection of relief with keeping
// the incumbent, then project natural production to the meal in both cases.
export function reliefRosters(request:ScoreRequest, profiles:Map<string,FastProfile>, pool:ScorePolicy[],
  slots:MealSlot[], limit:number):ScorePolicy[] {
  const {options:o}=request
  const settings = snapshotActivity(request.settings, 'week')
  if (!slots.length || !limit || o.maxSwaps===0) return []
  const {start,end}=scoreBounds(o)
  const window=Math.ceil(Math.max(o.minStay??0,o.collectMinutes)/o.collectMinutes)*o.collectMinutes
  if (start+window>=end) return []
  const members=new Map(request.box.map(p=>[p.uid,p]))
  const fixed=new Set(o.fixed)
  const picks=new Map<number,{gain:number,policy:ScorePolicy}>()
  // The incumbent parents already passed the shared screening. Try both
  // the primary and food roster, including teams with a natural supplier.
  const bases=pool.flatMap(p=>p.day.map(team=>({...p,day:[team]})))
  const menus=new Map<number,MealSlot['recipes'][number]>()
  for(const slot of slots) for(const item of slot.recipes) if(!menus.has(item.r.id)) menus.set(item.r.id,item)
  for(const [uid,profile] of profiles) {
    if (!profile.helps || !profile.procs || fixed.has(uid)) continue
    const input=members.get(uid)!, poke=pokeById(input.pokeId)!
    const skill=resolveMemberSkill(poke,input)
    const event=activityValues(settings.activity,settings.island,{...poke,mainSkill:skill.name},start)
    const level=effectiveSkillLevel(input.level,input.skillLevel,input.subskills,skill.name)
      +exEffects(settings,poke.berry,poke.specialty).skillLevels+event.skillLevelBonus
    const draw=selectionDraw(poke.id,skill.name,skill.id,level,event.skillIngredientMultiplier)
    if (!draw.length) continue
    const outcomes=selectionSupply(draw,profile.helps*o.collectMinutes/1440,profile.procs/profile.helps,skillStorageLimit(poke.specialty))
    for(const {r,energy} of menus.values()) {
      if (!r.ingredients.some(x=>draw.some(v=>v.food[x.id]))) continue
      const horizon=Math.max(window,1440/o.meals.length)
      for(const base of bases) {
        const team=base.day[0]!
        if (team.includes(uid)) continue
        const natural:Food={}
        for(const x of r.ingredients) natural[x.id]=team.reduce((v,id)=>v+(profiles.get(id)!.natural?.[x.id]??0),0)*horizon/1440
        const meals=Math.min(3,slots.length)
        const supplies=Array.from({length:meals},(_,i)=>Object.fromEntries(r.ingredients.map(x=>[x.id,natural[x.id]!*(i+1)])))
        const keep=consecutiveCoverage(r.ingredients,o.bag,supplies,empty)
        if (keep.complete===meals) continue
        for (const out of team) {
          const prior=profiles.get(out)!
          if (fixed.has(out) || prior.healer || prior.pot || prior.crit) continue
          const next=team.map(id=>id===out?uid:id)
          if (teamRestrictionError(next.map(id=>members.get(id)!))) continue
          const projected=supplies.map(row=>{
            const supply={...row}
            for(const {id} of r.ingredients) supply[id]!+=((profile.natural?.[id]??0)-(prior.natural?.[id]??0))*window/1440
            return supply
          })
          const withSkill=consecutiveCoverage(r.ingredients,o.bag,projected,outcomes)
          const without=consecutiveCoverage(r.ingredients,o.bag,projected,empty)
          if (withSkill.fraction<=without.fraction+1e-10 || withSkill.fraction<=keep.fraction) continue
          const baseEnergy=team.reduce((sum,id)=>sum+profiles.get(id)!.direct,0)*horizon/1440
          const gain=baseEnergy+coverageValue(withSkill,energy*(1+settings.areaBonus))/meals
            +(profile.direct-prior.direct)*window/1440
          // Initial stock is not the stock at a later collection. Keep the
          // best challenger even if the initial window is unprofitable.
          if (gain<=(picks.get(r.id)?.gain??-Infinity)) continue
          picks.set(r.id,{gain,policy:{...base,day:[team,next],dayAlternates:undefined,foodTeamByMeal:undefined,planMeals:false,adaptiveDay:false,
            relief:{uid,lostSkillPerDay:(prior.skillEnergy??0)-(profile.skillEnergy??0)},
            collectMode:'all',rotateMinutes:o.collectMinutes,recipeId:r.id,mealRecipeIds:o.meals.map(()=>r.id),
            mealFallback:'available',reserveMeals:1,rollingReserve:true,rollingPlan:true,fill:true}})
        }
      }
    }
  }
  return [...picks.values()].sort((a,b)=>b.gain-a.gain).slice(0,limit).map(x=>x.policy)
}
