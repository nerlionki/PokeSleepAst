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
export function jointSupply(factors:Outcome[][], thresholds?:Map<string,number[]>,shared?:Set<string>):Outcome[] {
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
        else if(last.get(id)===i && !shared?.has(id)){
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

// Scope to a simulator. Each immutable collection factor gets a weak ID,
// so eviction of the original factor does not keep its support alive.
export class SupplyProjectionCache {
  private readonly ids=new WeakMap<Outcome[],number>()
  private readonly peaks=new WeakMap<Outcome[],Food>()
  peak(factor:Outcome[]){
    let value=this.peaks.get(factor)
    if(!value){
      value=factorPeak(factor)
      this.peaks.set(factor,value)
    }
    return value
  }
  private readonly results=new Map<string,Outcome[]>()
  // A different roster can still produce the same ordered delivery factors
  // and recipe deficits. Cache the joined distribution, not the live bag.
  private readonly menus=new Map<string,Outcome[]>()
  private menuRows=0
  private factorId(factor:Outcome[]){
    let id=this.ids.get(factor)
    if(!id)this.ids.set(factor,id=++this.serial)
    return id
  }
  menuKey(factors:Outcome[][],needs:Map<string,Food>){
    if(needs.size>32 || factors.length>64)return
    let key=''
    for(const factor of factors)key+=this.factorId(factor)+','
    for(const requirement of needs.keys())key+='|'+requirement
    return key
  }
  menu(key:string){return this.menus.get(key)}
  saveMenu(key:string,rows:Outcome[]){
    if(rows.length>128)return
    if(this.menus.size>=128 || this.menuRows+rows.length>1024){
      this.menus.clear()
      this.menuRows=0
    }
    this.menus.set(key,rows)
    this.menuRows+=rows.length
  }
  private serial=0
  private size=0
  project(factors:Outcome[][],cuts:Map<string,number[]>,shared:Set<string>){
    let key=''
    for(const factor of factors)key+=this.factorId(factor)+','
    for(const [id,levels] of cuts)key+='|'+id+(shared.has(id)?'='+levels[levels.length-1]:':'+levels.join(','))
    const cached=this.results.get(key)
    if(cached)return cached
    const rows=projectFactors(factors,cuts,shared)
    if(rows.length<=256){
      if(this.results.size>=512 || this.size+rows.length>4096){
        this.results.clear()
        this.size=0
      }
      this.results.set(key,rows)
      this.size+=rows.length
    }
    return rows
  }
}

// A collection factor is immutable and reused across different stock levels.
// Cache its full support, then intersect it with this menu's ingredients.
function factorPeak(factor:Outcome[]){
  const peak:Food={}
  for(const x of factor)for(const id in x.food)peak[id]=Math.max(peak[id]??0,x.food[id]!)
  return peak
}

type SupplyGroup = {ids:string[], factors:Outcome[][], peak:Food, local?:Outcome[]}

// Independent collection groups may be folded in any order. Closing a shared
// ingredient early replaces its exact count by a few threshold intervals.
// Reordering changes floating-point summation and can pick another witness,
// so leave small products and marginal estimated savings alone.
function supplyOrder(groups:SupplyGroup[], thresholds:Map<string,number[]>, project:(group:SupplyGroup)=>Outcome[]) {
  const n=groups.length, large=5_000_000
  if(n<3 || n>8)return groups
  let product=1
  for(const group of groups)for(const factor of group.factors)product*=factor.length
  if(product<large)return groups
  const dimensions=[]
  for(const [id,cuts] of thresholds){
    if(!cuts.every(Number.isSafeInteger))return groups
    let mask=0
    for(let i=0;i<n;i++)if(groups[i]!.ids.includes(id))mask|=1<<i
    dimensions.push({mask,open:cuts[cuts.length-1]!+1,closed:cuts.length+1})
  }
  // Use actual projected support sizes. Preserve cache access and the order
  // of factors within each group. Stop prefetching for very large supports.
  const sizes:number[]=[]
  let retained=0
  product=1
  for(const group of groups){
    group.local=project(group)
    const size=group.local.length
    sizes.push(size)
    product*=size
    retained+=size
    if(retained>16384)return groups
  }
  if(product<large)return groups
  // A subset's output is bounded both by its cartesian product and by its
  // remaining count/threshold dimensions. Neither bound prunes any rows.
  const full=(1<<n)-1
  const costs=new Float64Array(full+1).fill(Infinity), last=new Uint8Array(full+1)
  costs[0]=0
  let original=0
  for(let subset=0;subset<full;subset++){
    let support=1, capacity=1
    for(let i=0;i<n;i++)if(subset & (1<<i))support*=sizes[i]!
    for(const d of dimensions){
      const seen=d.mask & subset
      if(seen)capacity*=seen===d.mask ? d.closed : d.open
    }
    const width=Math.min(support,capacity)
    for(let i=0;i<n;i++){
      const next=subset | (1<<i)
      if(next===subset)continue
      const pairs=width*sizes[i]!
      if(subset===(1<<i)-1)original+=pairs
      const cost=costs[subset]!+pairs
      if(cost<costs[next]!){costs[next]=cost;last[next]=i}
    }
  }
  if(original<large || costs[full]!*2>=original)return groups
  const order:SupplyGroup[]=[]
  for(let subset=full;subset;){
    const i=last[subset]!
    order.push(groups[i]!)
    subset^=1<<i
  }
  return order.reverse()
}

// Enumerate only reachable purchase totals. Project the product measure onto
// their feasible/infeasible indicators. A row retains one witness inventory;
// any witness for the same indicators gives identical rolling DP decisions.
export function menuSupply(steps:Menu,stock:Food,max:Food,factors:Outcome[][], observe?:(states:number, pairs:number)=>void, cache?:SupplyProjectionCache):Outcome[]{
  // The rolling horizon has three or four meals. Walk feasible choices
  // with one mutable demand vector, retaining only distinct shortages.
  const used:Food={}, limit:Food={}
  for(const step of steps)for(const {recipe} of step.options)for(const x of recipe.ingredients){
    used[x.id]=0
    limit[x.id]=(stock[x.id]??0)+(max[x.id]??0)
  }
  const variable=Object.keys(used).filter(id=>max[id])
  if(!variable.length)return [{food:{},p:1}]
  const needs=new Map<string,Food>()
  function visit(start:number){
    for(let i=start;i<steps.length;i++)for(const {recipe} of steps[i]!.options){
      let fits=true
      for(const x of recipe.ingredients)if(used[x.id]!+x.count>limit[x.id]!){fits=false;break}
      if(!fits)continue
      for(const x of recipe.ingredients)used[x.id]!+=x.count
      let key=''
      for(const id of variable){
        const missing=used[id]!-(stock[id]??0)
        if(missing>0)key+=id+'='+missing+','
      }
      if(key && !needs.has(key)){
        const gap:Food={}
        for(const id of variable)if(used[id]!>(stock[id]??0))gap[id]=used[id]!-(stock[id]??0)
        needs.set(key,gap)
      }
      if(i+1<steps.length)visit(i+1)
      for(const x of recipe.ingredients)used[x.id]!-=x.count
    }
  }
  visit(0)
  if(!needs.size)return [{food:{},p:1}]
  const key = !observe && cache?.menuKey(factors,needs)
  const prior=key && cache?.menu(key)
  if(prior)return prior
  const plans=[...needs.values()]
  const ids=new Set(plans.flatMap(row=>Object.keys(row)))
  // Convolve one member's support before combining different supports.
  // Once an ingredient cannot change again, its effect on every plan is
  // captured by a bit in the feasibility mask.
  const groups=new Map<string,SupplyGroup>()
  const remainingMax:Food={}
  for(const factor of factors){
    const peak=cache ? cache.peak(factor) : factorPeak(factor)
    const touched=Object.keys(peak).filter(id=>ids.has(id))
    if(!touched.length)continue
    const key=touched.join(',')
    const group=groups.get(key)??{ids:touched,factors:[],peak:{}}
    for(const id of touched){
      add(group.peak,id,peak[id]!)
      add(remainingMax,id,peak[id]!)
    }
    group.factors.push(factor)
    groups.set(key,group)
  }
  const counts=new Map<string,number>()
  for(const g of groups.values())for(const id of g.ids)counts.set(id,(counts.get(id)??0)+1)
  const thresholds=new Map<string,number[]>()
  for(const id of ids)thresholds.set(id,[...new Set(plans.map(x=>x[id]!).filter(Boolean))].sort((a,b)=>a-b))
  const sharedIds=new Set([...counts].filter(([,n])=>n>1).map(([id])=>id))
  function project(group:SupplyGroup){
    const cuts=new Map<string,number[]>()
    for(const id of group.ids)cuts.set(id,thresholds.get(id)!)
    return cache ? cache.project(group.factors,cuts,sharedIds) : projectFactors(group.factors,cuts,sharedIds)
  }
  const done=new Set<string>()
  let rows:Outcome[]=[{food:{},p:1}]
  for(const group of supplyOrder([...groups.values()],thresholds,project)){
    for(const id of group.ids){
      const remaining=counts.get(id)!-1
      counts.set(id,remaining)
      add(remainingMax,id,-group.peak[id]!)
      done.add(id)
    }
    const local=group.local??project(group)
    group.local=undefined
    const merged=new Map<string,Outcome>()
    // Between two menu thresholds, counts can merge if even the largest
    // remaining supply cannot reach the next one. Keep one real witness.
    const pending=[...done].filter(id=>counts.get(id))
    const shared=pending.map(id=>{
      const levels=thresholds.get(id)!, extra=remainingMax[id]!
      const cache=new Map<number,number>()
      return (a:Food,b:Food)=>{
        const n=(a[id]??0)+(b[id]??0)
        const known=cache.get(n)
        if(known!==undefined)return known
        let value=0
        for(const cut of levels){
          if(cut>n){if(n+extra>=cut)value=n;break}
          value=cut
        }
        cache.set(n,value)
        return value
      }
    })
    // Several menus can have the same completed requirements while their
    // remaining ingredients still vary. One bit suffices for each such test.
    const completed=new Map<string,{id:string,n:number}[]>()
    for(const plan of plans){
      const test=Object.keys(plan).filter(id=>!counts.get(id)).map(id=>({id,n:plan[id]!}))
      if(test.length)completed.set(test.map(x=>x.id+'='+x.n).join(','),test)
    }
    const tests=[...completed.values()]
    if(rows.length*local.length>=512 && tests.length<=30){
      const compact=mergeMenuRows(rows,local,group.ids,pending,shared,tests,thresholds)
      if(compact){
        observe?.(compact.length,rows.length*local.length)
        rows=compact
        continue
      }
    }
    for(const a of rows)for(const b of local){
      let key=''
      for(const project of shared)key+=project(a.food,b.food)+','
      for(const test of tests){
        let possible=true
        for(const x of test)if((a.food[x.id]??0)+(b.food[x.id]??0)<x.n){possible=false;break}
        key+=possible?'1':'0'
      }
      const prev=merged.get(key)
      if(prev)prev.p+=a.p*b.p
      else {
        const food={...a.food}
        for(const id in b.food)add(food,id,b.food[id]!)
        merged.set(key,{food,p:a.p*b.p})
      }
    }
    observe?.(merged.size,rows.length*local.length)
    rows=[...merged.values()]
  }
  if(key)cache!.saveMenu(key,rows)
  return rows
}

// Encode the same equivalence classes as the string key above. Each failed
// requirement sets a bit. Each still variable ingredient occupies a separate
// radix digit. Iterate in the original order, including probability additions
// and the choice of the first witness. Fall back for non-integral digits.
function mergeMenuRows(rows:Outcome[], local:Outcome[], touched:string[], pending:string[],
  projections:((a:Food,b:Food)=>number)[], tests:{id:string,n:number}[][], thresholds:Map<string,number[]>) {
  const radix=2**tests.length
  let range=radix
  const strides=pending.map(id=>{
    const stride=range, limit=thresholds.get(id)!.at(-1)!
    range=Number.isSafeInteger(limit) ? range*(limit+1) : Infinity
    return stride
  })
  if(!Number.isSafeInteger(range))return
  const required=new Map<string,{n:number,bit:number}[]>()
  tests.forEach((test,i)=>{
    for(const {id,n} of test){
      if(!required.has(id))required.set(id,[])
      required.get(id)!.push({n,bit:1<<i})
    }
  })
  const fixed=[...required].filter(([id])=>!touched.includes(id))
  // Bound scratch storage even when a high-capacity helper has many
  // distinct outcomes. Cache eviction only repeats a lookup calculation.
  const maxEntries=Math.max(1,Math.floor(1048576/((pending.length+required.size+1)*local.length)))
  const variable=[...required].filter(([id])=>touched.includes(id)).map(([id,checks])=>{
    const cache=new Map<number,Uint32Array>()
    return (value:Food)=>{
      const n=value[id]??0
      let masks=cache.get(n)
      if(!masks){
        masks=new Uint32Array(local.length)
        for(let j=0;j<local.length;j++){
          const amount=n+(local[j]!.food[id]??0)
          for(const check of checks)if(amount<check.n)masks[j]!|=check.bit
        }
        if(cache.size>=maxEntries)cache.clear()
        cache.set(n,masks)
      }
      return masks
    }
  })
  const constant:number[]=[]
  const digits=projections.flatMap((project,i)=>{
    if(!touched.includes(pending[i]!)){
      constant.push(i)
      return []
    }
    const cache=new Map<number,Float64Array>()
    return [(food:Food)=>{
      const n=food[pending[i]!]??0
      let values=cache.get(n)
      if(!values){
        values=new Float64Array(local.length)
        for(let j=0;j<local.length;j++){
          const value=project(food,local[j]!.food)
          if(!Number.isSafeInteger(value)||value<0)return
          values[j]=value*strides[i]!
        }
        if(cache.size>=maxEntries)cache.clear()
        cache.set(n,values)
      }
      return values
    }]
  })
  const merged=new Map<number,Outcome>()
  // Probabilities are nonnegative, so -1 also distinguishes an unseen
  // bucket from a real first witness with zero probability.
  // For small joins a sparse map avoids clearing a mostly empty table.
  const sums=range<=Math.min(131072,4*rows.length*local.length) ? new Float64Array(range).fill(-1) : undefined
  const weights=Float64Array.from(local,b=>b.p)
  const keys=new Float64Array(local.length), bits=new Uint32Array(local.length)
  const remember=(a:Outcome,j:number,key:number,p:number)=>{
    const food={...a.food}, extra=local[j]!.food
    for(const id in extra)add(food,id,extra[id]!)
    merged.set(key,{food,p})
  }
  // A helper dropping three ingredients often closes two requirements
  // and leaves one shared count. Fuse those columns in a single pass.
  const fused=variable.length<=2 && digits.length<=1
  const empty:Food={}
  for(const a of rows){
    let failed=0
    for(const [id,checks] of fixed)for(const check of checks)if((a.food[id]??0)<check.n)failed|=check.bit
    let offset=0
    for(const i of constant){
      const value=projections[i]!(a.food,empty)
      if(!Number.isSafeInteger(value)||value<0)return
      offset+=value*strides[i]!
    }
    const probability=a.p
    if(sums && fused){
      const left=variable[0]?.(a.food)??bits, right=variable[1]?.(a.food)??bits
      const digit=digits.length ? digits[0]!(a.food) : keys
      if(!digit)return
      for(let j=0;j<weights.length;j++){
        // Only the dense path has a key space bounded by 131072.
        const key=(offset+digit[j]!+(failed|left[j]!|right[j]!))|0
        const p=probability*weights[j]!, prior=sums[key]!
        if(prior===-1){
          sums[key]=p
          remember(a,j,key,p)
        }else sums[key]=prior+p
      }
      continue
    }
    bits.fill(failed)
    for(const mask of variable){
      const values=mask(a.food)
      for(let j=0;j<bits.length;j++)bits[j]!|=values[j]!
    }
    keys.fill(offset)
    for(const digit of digits){
      const values=digit(a.food)
      if(!values)return
      for(let j=0;j<keys.length;j++)keys[j]!+=values[j]!
    }
    for(let j=0;j<weights.length;j++){
      const key=keys[j]!+bits[j]!, p=probability*weights[j]!
      if(sums){
        const prior=sums[key]!
        if(prior!==-1){sums[key]=prior+p;continue}
        sums[key]=p
      }else{
        const prior=merged.get(key)
        if(prior){prior.p+=p;continue}
      }
      remember(a,j,key,p)
    }
  }
  if(sums)for(const [key,row] of merged)row.p=sums[key]!
  return [...merged.values()]
}

// Mixed radix sparse convolution. Unrelated ingredients integrate to one.
// Quantize only at the last occurrence, except the largest useful threshold.
function projectFactors(factors:Outcome[][],cuts:Map<string,number[]>,shared:Set<string>):Outcome[]{
  const ids=[...cuts.keys()], levels=ids.map(id=>cuts.get(id)!)
  const limits=levels.map(x=>x[x.length-1]!)
  let range=1
  const stride=limits.map(n=>{const k=range;range*=n+1;return k})
  if(!Number.isSafeInteger(range))return jointSupply(factors,cuts,shared)
  if(factors.length===1){
    const merged=new Map<number,Outcome>()
    for(const x of factors[0]!){
      let key=0
      for(let j=0;j<ids.length;j++){
        const id=ids[j]!, amount=x.food[id]??0
        let n=0
        if(shared.has(id))n=Math.min(amount,limits[j]!)
        else for(const cut of levels[j]!){if(cut>amount)break;n=cut}
        key+=n*stride[j]!
      }
      const prior=merged.get(key)
      if(prior)prior.p+=x.p
      else merged.set(key,{food:x.food,p:x.p})
    }
    return [...merged.values()]
  }
  const last=ids.map(id=>shared.has(id)?-1:factors.reduce((n,f,i)=>f.some(x=>x.food[id])?i:n,-1))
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
