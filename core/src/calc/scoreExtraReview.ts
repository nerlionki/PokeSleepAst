import { percentile10 } from './scoreOptimizer'
import { seededRandom, type ScoreSolution, type ScoreGoal } from './scorePlan'

export const reviewBlock = 25
export const boundaryBudget = 50

function standardError(values: number[]) {
  const mean = values.reduce((sum,x)=>sum+x,0)/values.length
  return Math.sqrt(values.reduce((s,x)=>s+(x-mean)**2,0)/(values.length*(values.length-1)))
}

// Resample both tails with the same indices. This stream never advances
// either the policy search RNG or the simulation RNG.
function tailError(a:number[],b:number[]) {
  const random=seededRandom(7919+a.length)
  const differences=Array.from({length:64},()=>{
    const indices=a.map(()=>Math.floor(random()*a.length))
    return percentile10(indices.map(i=>a[i]!))-percentile10(indices.map(i=>b[i]!))
  })
  return standardError(differences)*Math.sqrt(differences.length)
}

// Align both tails on identical seeds. This allocation is independent of
// the budget for the ordinary finalists, and stops at twice the base sample.
export function stableReliefReview(solutions:ScoreSolution[], totals:number[][], base:number):number[] {
  const challenger=solutions.findIndex(s=>s.policy.relief)
  if (challenger<0) return []
  let best=-1
  for (const [i,s] of solutions.entries()) {
    if (!s.policy.relief && (best<0 || s.p10!>solutions[best]!.p10!)) best=i
  }
  if (best<0) return []
  const n=Math.min(totals[best]!.length,totals[challenger]!.length)
  if(n>=2*base)return []
  const a=totals[best]!.slice(0,n), b=totals[challenger]!.slice(0,n)
  if(a.every((v,i)=>v===b[i]))return []
  const gap=Math.abs(percentile10(a)-percentile10(b))
  if(gap>2*tailError(a,b))return []
  return [best,challenger].filter(i=>totals[i]!.length===n)
}

export type ReviewPair = { slots:number[], margin:number, independent?:boolean }

// Review seeds are ordered prefixes. An unpaired suffix can move a leader
// or the 95% cutoff, but must never enter the paired error estimate.
function closePairs(solutions:ScoreSolution[], totals:number[][], goals:readonly ScoreGoal[],
  base:number, first:number, keys?:string[]) {
  const pairs:ReviewPair[]=[]
  if(first>=solutions.length)return pairs
  const best=(value:(s:ScoreSolution)=>number)=>solutions.reduce((a,b)=>value(a)>=value(b)?a:b)
  const maximum=best(s=>s.mean), stable=best(s=>s.p10!)
  const floor=maximum.mean*0.95
  const least=Math.min(...solutions.filter(s=>s.mean>=floor).map(s=>s.averageSwaps!))
  for(const goal of goals){
    const leader=goal==='stable'?stable:maximum
    const i=solutions.indexOf(leader)
    for(let j=first;j<solutions.length;j++){
      if(i===j || keys && keys[i]===keys[j])continue
      const s=solutions[j]!
      if(goal==='easy' && s.averageSwaps!>least)continue
      const n=Math.min(totals[i]!.length,totals[j]!.length)
      if(n<2 || n+reviewBlock>2*base)continue
      const a=totals[i]!.slice(0,n), b=totals[j]!.slice(0,n)
      if(a.every((v,k)=>v===b[k]))continue
      const slots=[i,j].filter(k=>totals[k]!.length===n)
      const ratio=goal==='easy'?0.95:1
      const mean=(v:number[])=>v.reduce((sum,x)=>sum+x,0)/n
      const delta=goal==='stable'?percentile10(a)-percentile10(b):mean(a)*ratio-mean(b)
      // A winner or eligibility reversal also merits alignment, even for
      // a constant paired difference. Recompute on the next full prefix.
      if(slots.length===1 && (goal==='easy' ? (delta<=0)!==(s.mean>=floor) : delta<0)){
        pairs.push({slots,margin:0})
        continue
      }
      const error=goal==='stable'?tailError(a,b):standardError(a.map((v,k)=>v*ratio-b[k]!))
      if(error>0 && Math.abs(delta)<=2*error)pairs.push({slots,margin:Math.abs(delta)/error})
    }
  }
  return pairs
}

// Compare close contenders on the same seeds. Charge a shared leader once.
// A partial block can replace the winner solely because the remaining plans
// kept their shorter prefix. Only extend a complete group within budget.
export function allocateReview(pairs:ReviewPair[], available:number, cost:(i:number)=>number) {
  const aligning=pairs.some(p=>p.slots.length===1)
  const ordinary=new Set<number>(), relief=new Set<number>()
  for(const {slots,independent} of pairs){
    if(aligning && slots.length>1)continue
    for(const slot of slots)(independent?relief:ordinary).add(slot)
  }
  for(const slot of ordinary)if(!relief.has(slot))available-=cost(slot)
  if(available<0)return [...relief]
  return [...new Set([...ordinary,...relief])]
}

export function finalistPairs(solutions:ScoreSolution[], totals:number[][], goals:readonly ScoreGoal[],
  base:number, available:number, key:(solution:ScoreSolution)=>string) {
  if(available<reviewBlock)return []
  return closePairs(solutions,totals,goals,base,0,solutions.map(key))
}

// Optional finalists are already deduplicated on admission. Recheck just
// one competitive challenger against the current maximum per budget step.
export function easyBoundaryReview(solutions:ScoreSolution[], totals:number[][], first:number,
  base:number, available:number, cost:(i:number)=>number=()=>reviewBlock):number[] {
  if(available<reviewBlock || first<0)return []
  const pairs=closePairs(solutions,totals,['easy'],base,first)
  pairs.sort((a,b)=>a.slots.length-b.slots.length || a.margin-b.margin)
  return pairs.find(({slots})=>slots.reduce((n,i)=>n+cost(i),0)<=available)?.slots??[]
}

export function combineReviews(first:ScoreSolution, extra:ScoreSolution, totals:number[]):ScoreSolution {
  const n=first.simulations, m=extra.simulations
  const merge=(a:number,b:number)=>(a*n+b*m)/(n+m)
  const mean=totals.reduce((s,x)=>s+x,0)/totals.length
  const mealDistribution:NonNullable<ScoreSolution['mealDistribution']>={}
  for(const part of [first,extra])for(const [id,row] of Object.entries(part.mealDistribution??{})){
    const counts:Record<number,number>=mealDistribution[+id]??={}
    for(const [k,v] of Object.entries(row))counts[+k]=(counts[+k]??0)+v
  }
  return {...first,simulations:n+m,mean,mealDistribution,p10:percentile10(totals),
    min:Math.min(...totals),max:Math.max(...totals),
    deviation:Math.sqrt(totals.reduce((s,v)=>s+(v-mean)**2,0)/totals.length),
    berry:merge(first.berry,extra.berry),zone:merge(first.zone,extra.zone),
    skill:merge(first.skill,extra.skill),cooking:merge(first.cooking,extra.cooking),
    skillReleases:merge(first.skillReleases!,extra.skillReleases!),averageSwaps:merge(first.averageSwaps!,extra.averageSwaps!)}
}
