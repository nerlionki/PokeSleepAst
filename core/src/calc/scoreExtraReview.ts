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

export function closeFinalists(solutions:ScoreSolution[], totals:number[][], goals:readonly ScoreGoal[],
  base:number, available:number, key:(solution:ScoreSolution)=>string, cost:(i:number)=>number=()=>reviewBlock) {
  const seats=Math.floor(available/reviewBlock)
  if(seats<2)return []
  const best=(value:(s:ScoreSolution)=>number)=>solutions.reduce((a,b)=>value(a)>=value(b)?a:b)
  const maximum=best(s=>s.mean), stable=best(s=>s.p10!)
  const pairs:{i:number,j:number,margin:number}[]=[]
  const keys=solutions.map(key)
  for(const goal of goals){
    const leader=goal==='stable'?stable:maximum
    const i=solutions.indexOf(leader), a=totals[i]!
    if(a.length>=2*base)continue
    const floor=maximum.mean*0.95
    const least=Math.min(...solutions.filter(s=>s.mean>=floor).map(s=>s.averageSwaps!))
    for(const [j,s] of solutions.entries()){
      const b=totals[j]!
      if(keys[i]===keys[j] || b.length!==a.length || a.every((v,k)=>v===b[k]))continue
      if(goal==='easy' && s.averageSwaps!>least)continue
      const ratio=goal==='easy'?0.95:1
      const gap=goal==='stable'?Math.abs(leader.p10!-s.p10!):Math.abs(leader.mean*ratio-s.mean)
      const error=goal==='stable'?tailError(a,b):standardError(a.map((v,k)=>v*ratio-b[k]!))
      if(error>0 && gap<=2*error)pairs.push({i,j,margin:gap/error})
    }
  }
  const selected=new Set<number>()
  for(const {i,j} of pairs.sort((x,y)=>x.margin-y.margin)){
    const needed=(selected.has(i)?0:cost(i))+(selected.has(j)?0:cost(j))
    if(needed>available)continue
    available-=needed
    selected.add(i);selected.add(j)
  }
  return [...selected]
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
