// Conditional distribution of natural drops for a fixed help/collection
// calendar. Each factor is one member between two collections. Outcomes
// within a help are mutually exclusive; fixed extras arrive on that same hit.
export type Food = Record<string,number>
export type Outcome = {food:Food, p:number}
export interface SupplyMember {
  ingredientRate:number
  drops:readonly {id:number,amount:number}[]
  extraIngredient:number
  activity:{ingredientCountBonus:number}
  fixedDrops:readonly (readonly [string,number])[]
  carry:number
  berryCount:number
}
const add=(food:Food,key:string|number,n:number)=>{ if(n) food[key]=(food[key]??0)+n }
const signature=(food:Food)=>JSON.stringify(food)
export function supplyFactor(m:SupplyMember, rolls:number, fractionalChance:number, free=m.carry):Outcome[] {
  if (!rolls || free<=0 || !m.drops.length || !m.ingredientRate) return [{food:{},p:1}]
  const rate=Math.min(1,m.ingredientRate)
  const extras=m.extraIngredient>1 ? [[1,1-fractionalChance],[2,fractionalChance]] as const :
    [[Number(!!m.extraIngredient),1]] as const
  const options=new Map<string,{id:number,n:number,p:number}>()
  for (const drop of m.drops) for (const [bonus,weight] of extras) {
    const n=drop.amount+bonus+m.activity.ingredientCountBonus
    const k=drop.id+','+n
    const item=options.get(k)??{id:drop.id,n,p:0}
    item.p+=rate*weight/m.drops.length
    options.set(k,item)
  }
  type State=Outcome & {left:number}
  let rows:State[]=[{food:{},p:1,left:free}]
  for(let i=0;i<rolls;i++){
    const next=new Map<string,State>()
    function emit(food:Food,p:number,left:number){
      if(!p)return
      if(i===rolls-1)left=0
      const k=left+signature(food),prior=next.get(k)
      if(prior)prior.p+=p
      else next.set(k,{food,p,left})
    }
    for(const {food,p,left} of rows){
      if(!left){emit(food,p,0);continue}
      emit(food,p*(1-rate),Math.max(0,left-m.berryCount))
      for(const opt of options.values()){
        const copy={...food}
        let room=left
        const credit=(id:string|number,n:number)=>{
          const take=Math.min(room,n)
          add(copy,id,take)
          room-=take
        }
        credit(opt.id,opt.n)
        for(const [id,n] of m.fixedDrops)credit(id,n)
        emit(copy,p*opt.p,room)
      }
    }
    rows=[...next.values()]
  }
  return rows.map(({p,food})=>({p,food}))
}

// Retain the product of complete factors until the menu is known. After
// the last factor containing a food, counts between adjacent thresholds
// have exactly the same feasible suffixes. No mass is sampled or pruned.
export function jointSupply(factors:Outcome[][], thresholds?:Map<string,number[]>):Outcome[] {
  const last=new Map<string,number>()
  factors.forEach((factor,i)=>{for(const x of factor)for(const id in x.food)last.set(id,i)})
  let rows:Outcome[]=[{food:{},p:1}]
  for(const [i,factor] of factors.entries()){
    const next=new Map<string,Outcome>()
    for(const a of rows)for(const b of factor){
      const food={...a.food}
      for(const id in b.food)if(!thresholds||thresholds.has(id))add(food,id,b.food[id]!)
      if(thresholds)for(const id in food){
        const cuts=thresholds.get(id)!
        const limit=cuts[cuts.length-1]!
        if(food[id]!>=limit)food[id]=limit
        else if(last.get(id)===i){
          let value=0
          for(const cut of cuts){if(cut>food[id]!)break;value=cut}
          if(value)food[id]=value
          else delete food[id]
        }
      }
      const key=signature(food), prior=next.get(key)
      const p=a.p*b.p
      if(prior)prior.p+=p
      else next.set(key,{food,p})
    }
    rows=[...next.values()]
  }
  return rows
}

// All cumulative recipe requirements, including skips, are sufficient
// statistics for the rolling DP. Filler is decided after the first action.
export function mealThresholds(steps:readonly {options:readonly {recipe:{ingredients:readonly {id:number,count:number}[]}}[]}[], stock:Food, max:Food) {
  const result=new Map<string,number[]>()
  for(const id in max){
    let sums=new Set([0])
    for(const step of steps){
      const next=new Set(sums)
      for(const {recipe} of step.options){
        const count=recipe.ingredients.find(x=>String(x.id)===id)?.count
        if(count)for(const n of sums)next.add(n+count)
      }
      sums=next
    }
    const cuts=[...sums].map(n=>n-(stock[id]??0)).filter(n=>n>0 && n<=max[id]!).sort((a,b)=>a-b)
    if(cuts.length)result.set(id,cuts)
  }
  return result
}

type Menu = readonly {options:readonly {recipe:{ingredients:readonly {id:number,count:number}[]}}[]}[]

// Enumerate only reachable purchase totals. Project the product measure onto
// their feasible/infeasible indicators. A row retains one witness inventory;
// any witness for the same indicators gives identical rolling DP decisions.
export function menuSupply(steps:Menu,stock:Food,max:Food,factors:Outcome[][]):Outcome[]{
  let totals=new Map<string,Food>([['{}',{}]])
  for(const {options} of steps){
    const next=new Map(totals)
    for(const used of totals.values()) for(const {recipe} of options){
      if(recipe.ingredients.some(x=>(used[x.id]??0)+x.count>(stock[x.id]??0)+(max[x.id]??0)))continue
      const sum={...used}
      for(const x of recipe.ingredients)add(sum,x.id,x.count)
      next.set(signature(sum),sum)
    }
    totals=next
  }
  const needs=new Map<string,Food>()
  for(const used of totals.values()){
    const gap:Food={}
    for(const id in used) if(used[id]!>(stock[id]??0))gap[id]=used[id]!-(stock[id]??0)
    if(Object.keys(gap).length)needs.set(signature(gap),gap)
  }
  if(!needs.size)return [{food:{},p:1}]
  const plans=[...needs.values()]
  const ids=[...new Set(plans.flatMap(row=>Object.keys(row)))]
  // Convolve one member's support before combining different supports.
  // Once an ingredient cannot change again, its effect on every plan is
  // captured by a bit in the feasibility mask. Shared counts remain exact.
  const groups=new Map<string,{ids:string[],factors:Outcome[][]}>()
  for(const factor of factors){
    const touched=new Set<string>()
    for(const x of factor)for(const id in x.food)if(ids.includes(id))touched.add(id)
    if(!touched.size)continue
    const key=[...touched].sort().join(',')
    const group=groups.get(key)??{ids:[...touched],factors:[]}
    group.factors.push(factor)
    groups.set(key,group)
  }
  const counts=new Map<string,number>()
  for(const g of groups.values())for(const id of g.ids)counts.set(id,(counts.get(id)??0)+1)
  const done=new Set<string>()
  let rows:Outcome[]=[{food:{},p:1}]
  for(const group of groups.values()){
    const cuts=new Map<string,number[]>()
    for(const id of group.ids){
      const remaining=counts.get(id)!-1
      counts.set(id,remaining)
      const thresholds=[...new Set(plans.map(x=>x[id]!).filter(Boolean))].sort((a,b)=>a-b)
      // Do not round a component in isolation if another contributes.
      const upper=thresholds[thresholds.length-1]!
      cuts.set(id,remaining||done.has(id)?Array.from({length:upper},(_,i)=>i+1):thresholds)
      done.add(id)
    }
    const local=projectFactors(group.factors,cuts)
    const merged=new Map<string,Outcome>()
    const shared=[...done].filter(id=>counts.get(id))
    const tests=plans.map(plan=>Object.keys(plan).filter(id=>!counts.get(id)).map(id=>({id,n:plan[id]!})))
    for(const a of rows)for(const b of local){
      const food={...a.food}
      for(const id in b.food)add(food,id,b.food[id]!)
      let key=''
      for(const id of shared)key+=(food[id]??0)+','
      for(const test of tests){
        let possible=true
        for(const x of test)if((food[x.id]??0)<x.n){possible=false;break}
        key+=possible?'1':'0'
      }
      const prev=merged.get(key)
      if(prev)prev.p+=a.p*b.p
      else merged.set(key,{food,p:a.p*b.p})
    }
    rows=[...merged.values()]
  }
  return rows
}

// Mixed radix sparse convolution. Unrelated ingredients integrate to one.
// Quantize only at the last occurrence, except the largest useful threshold.
function projectFactors(factors:Outcome[][],cuts:Map<string,number[]>):Outcome[]{
  const ids=[...cuts.keys()], levels=ids.map(id=>cuts.get(id)!)
  const limits=levels.map(x=>x[x.length-1]!)
  let range=1
  const stride=limits.map(n=>{const k=range;range*=n+1;return k})
  if(!Number.isSafeInteger(range))return jointSupply(factors,cuts)
  const last=ids.map(id=>factors.reduce((n,f,i)=>f.some(x=>x.food[id])?i:n,-1))
  let rows=new Map<number,number>([[0,1]])
  const values=ids.map(()=>0)
  for(const [i,factor] of factors.entries()){
    const next=new Map<number,number>()
    const probs=new Map<number,number>()
    for(const {food,p} of factor){
      let k=0
      for(let j=0;j<ids.length;j++)k+=Math.min(limits[j]!,food[ids[j]!]??0)*stride[j]!
      probs.set(k,(probs.get(k)??0)+p)
    }
    const options=[...probs].map(([k,p])=>({p,amount:ids.map((_,j)=>Math.floor(k/stride[j]!)%(limits[j]!+1))}))
    for(const [state,p] of rows){
      for(let j=0;j<ids.length;j++)values[j]=Math.floor(state/stride[j]!)%(limits[j]!+1)
      for(const opt of options){
        let k=0
        for(let j=0;j<ids.length;j++){
          let n=Math.min(limits[j]!,values[j]!+opt.amount[j]!)
          if(last[j]===i){
            const bound=n;n=0
            for(const cut of levels[j]!){if(cut>bound)break;n=cut}
          }
          k+=n*stride[j]!
        }
        next.set(k,(next.get(k)??0)+p*opt.p)
      }
    }
    rows=next
  }
  return [...rows].map(([key,p])=>{
    const food:Food={}
    for(let j=0;j<ids.length;j++)add(food,ids[j]!,Math.floor(key/stride[j]!)%(limits[j]!+1))
    return {food,p}
  })
}
