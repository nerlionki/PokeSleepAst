import ruleParameters from '../data/rule-parameters.resource'
import { ingredientEnergyValue } from './activityIngredients'
import type { FastProfile } from './scoreOptimizer'
import { scoreBounds, type ScorePolicy, type ScoreRequest } from './scorePlan'
import { rotationClock, type Layout, type MealSlot } from './scoreRotation'

type Bag=Record<number,number>
interface Change { time:number, team:string[], previous?:Change }
interface Path {
  team:number
  last:number
  swaps:number
  change?:Change
  plan:Record<number,number>
  stock:Bag
  held:number[]
  score:number
  priority:number
}

// A bounded proposal search. Only the subsequent event simulation credits
// deliveries, consumes ingredients and rolls skills or cooking success.
export function jointRotation(request:ScoreRequest, slots:MealSlot[], profiles:Map<string,FastProfile>,
  parent:ScorePolicy, layout:Layout) {
  if(!slots.length)return
  const clock=rotationClock(request,slots)
  const o=request.options, {start,end}=scoreBounds(o)
  const width=o.precision==='high'?48:24
  const limit=Math.min(parent.switchCap??Infinity,o.maxSwaps??Infinity)
  const stay=o.minStay??0
  const capacity=ruleParameters.modules.scoreSimulation.creditFood.bagCapacity
  const teams:string[][]=[], positions=new Map<string,number>()
  const indices=layout.teams.map(team=>{
    const key=JSON.stringify([...team].sort())
    if(!positions.has(key)){positions.set(key,teams.length);teams.push(team)}
    return positions.get(key)!
  })
  const day=[...new Set(indices.slice(0,5))]
  const rates=teams.map(team=>team.reduce((s,u)=>s+profiles.get(u)!.direct/1440,0))
  const income=new Map([...profiles].map(([id,p])=>[id,Object.entries(p.natural??p.ingredients)] as const))
  const prices=new Map<number,number>()
  const value=(id:number)=>{
    if(!prices.has(id))prices.set(id,ingredientEnergyValue(String(id))??0)
    return prices.get(id)!
  }
  const menus=slots.map((_,i)=>{
    const horizon=slots.slice(i,i+3)
    const max:Bag={},weight:Bag={}
    for(const slot of horizon){
      const peak:Bag={}
      for(const {r,energy} of slot.recipes)for(const x of r.ingredients){
        peak[x.id]=Math.max(peak[x.id]??0,x.count)
        weight[x.id]=Math.max(weight[x.id]??0,energy/(x.count*r.ingredients.length))
      }
      for(const id in peak)max[+id]=(max[+id]??0)+peak[+id]!
    }
    return {max,weight,ids:Object.keys(max).map(Number)}
  })
  let paths:Path[]=[{team:-1,last:start,swaps:0,plan:{},stock:{...o.bag},held:[],score:0,priority:0}]
  let nextMeal=0
  for(const [i,event] of clock.entries()){
    const dt=(clock[i+1]?.t??end)-event.t
    const menu=event.meal>=0?slots[event.meal]:undefined
    if(menu)nextMeal=event.meal+1
    const future=menus[nextMeal]
    const next=new Map<string,Path>()
    function admit(row:Path){
      // Preserve inventory thresholds and undelivered production independently.
      // Do not credit a breakfast with production collected after breakfast.
      let signature=[row.team,limit===Infinity?0:row.swaps,row.last+stay>event.t+dt?row.last:0,...row.held].join(',')
      row.priority=row.score
      if(future)for(const id of future.ids){
        const n=Math.min(future.max[id]!,row.stock[id]??0)
        signature+=','+Math.floor(n)
        row.priority+=n*future.weight[id]!*(1+request.settings.areaBonus)
      }
      const prev=next.get(signature)
      if(!prev||prev.priority<row.priority)next.set(signature,row)
    }
    for(const path of paths){
      const swaps=clock[i-1]?.day===event.day?path.swaps:0
      const locked=path.team>=0 && (!event.node || swaps>=limit || event.t-path.last<stay)
      const choices=locked?[path.team]:event.night?[indices[event.night]!]:day
      const previous=teams[path.team]??[]
      // A full collection delivers the same inventory for every possible
      // successor. Recipe branches copy before consuming that inventory.
      function collectedStock(current:string[]) {
        const stock={...path.stock}
        for(const [k,u] of previous.entries()){
          if(!event.collect && current.includes(u))continue
          for(const [id,amount] of income.get(u)!)stock[+id]=(stock[+id]??0)+amount*path.held[k]!/1440
        }
        let excess=Object.values(stock).reduce((s,n)=>s+n,0)-capacity
        if(excess>0)for(const id of Object.keys(stock).map(Number).sort((a,b)=>value(a)-value(b))){
          const sold=Math.min(stock[id]!,excess)
          stock[id]!-=sold
          excess-=sold
          if(excess<=0)break
        }
        return stock
      }
      const delivered=event.collect ? collectedStock(previous) : undefined
      for(const team of choices){
        const current=teams[team]!
        const change=path.team!==team
        const stock=delivered ?? collectedStock(current)
        const held=current.map(u=>dt+(event.collect?0:path.held[previous.indexOf(u)]??0))
        const row:Path={team,held,stock,plan:path.plan,priority:0,score:path.score+rates[team]!*dt,
          last:change?event.t:path.last,swaps:swaps+Number(change&&path.team>=0),
          change:change?{previous:path.change,time:event.t,team:current}:path.change}
        admit(row)
        if(!menu)continue
        for(const {r,energy} of menu.recipes){
          if(!r.ingredients.every(x=>(stock[x.id]??0)>=x.count))continue
          const remain={...stock}
          for(const x of r.ingredients)remain[x.id]!-=x.count
          admit({...row,stock:remain,score:row.score+energy*(1+request.settings.areaBonus),
            plan:{...row.plan,[event.t]:r.id}})
        }
      }
    }
    paths=[...next.values()].sort((a,b)=>b.priority-a.priority || b.score-a.score || a.swaps-b.swaps).slice(0,width)
  }
  // Only the winning path needs a materialized schedule.
  const winner=paths[0]
  if (!winner) return
  const changes:Record<number,string[]>={}
  for(let step=winner.change;step;step=step.previous) changes[step.time]=step.team
  return {changes,plan:winner.plan}
}
