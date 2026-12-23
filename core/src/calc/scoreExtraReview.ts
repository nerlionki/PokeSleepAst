import { percentile10 } from './scoreOptimizer'
import { seededRandom, type ScoreSolution, type ScoreGoal } from './scorePlan'

export const reviewBlock = 25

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

type ReviewPair = { slots:number[], margin:number }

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

function allocate(pairs:ReviewPair[], available:number, cost:(i:number)=>number, onePair:boolean) {
  const selected=new Set<number>()
  // Re-rank after filling missing blocks, before extending any tied pairs.
  let aligning=false
  for(const {slots} of pairs.sort((x,y)=>x.slots.length-y.slots.length || x.margin-y.margin)){
    if(aligning && slots.length>1)break
    const needed=slots.reduce((n,i)=>n+(selected.has(i)?0:cost(i)),0)
    if(needed>available)continue
    available-=needed
    aligning=slots.length===1
    for(const i of slots)selected.add(i)
    if(onePair)break
  }
  return [...selected]
}

export function closeFinalists(solutions:ScoreSolution[], totals:number[][], goals:readonly ScoreGoal[],
  base:number, available:number, key:(solution:ScoreSolution)=>string, cost:(i:number)=>number=()=>reviewBlock) {
  if(available<reviewBlock)return []
  return allocate(closePairs(solutions,totals,goals,base,0,solutions.map(key)),available,cost,false)
}

// Optional finalists are already deduplicated on admission. Recheck just
// one competitive challenger against the current maximum per budget step.
export function easyBoundaryReview(solutions:ScoreSolution[], totals:number[][], first:number,
  base:number, available:number, cost:(i:number)=>number=()=>reviewBlock):number[] {
  if(available<reviewBlock || first<0)return []
  return allocate(closePairs(solutions,totals,['easy'],base,first),available,cost,true)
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
