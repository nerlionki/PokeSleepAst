import { subskillSpeedCut } from './helpSpeed'
import type { FastProfile } from './scoreOptimizer'
import { seededRandom, type ScoreRequest, type ScorePolicy } from './scorePlan'
import { teamRestrictionError } from './teamRestrictions'
import { teamHelpingBonus } from './timeline'

type Dish = { ingredients: readonly {id:number,count:number}[] }
export interface RosterMove { team:string[], score:number, servings:number, gain:number }

function lineupProduction(team:string[],members:Map<string,ScoreRequest['box'][number]>,
  profiles:ReadonlyMap<string,FastProfile>,request:ScoreRequest) {
  const helping=teamHelpingBonus(team.map(uid=>members.get(uid)!),request.settings.helpingBonus)
  let score=0, berries=0
  for(const uid of team) {
    const profile=profiles.get(uid)!, subs=profile.subs??[]
    const speed=(1-subskillSpeedCut(subs,0))/(1-subskillSpeedCut(subs,helping))
    score+=profile.direct*speed
    berries+=(profile.berryEnergy??0)*speed
  }
  return {score,berries}
}

// Once the last meal is over, food cannot fund another dish. Price the
// whole roster so that losing a Helping Bonus counts against the replacement.
export function closingTeam(request:ScoreRequest,profiles:ReadonlyMap<string,FastProfile>,team:string[]) {
  const members=new Map(request.box.map(m=>[m.uid,m]))
  const slot=team.findIndex(uid=>profiles.get(uid)?.healer && !request.options.fixed?.includes(uid))
  if(slot<0)return
  let best=lineupProduction(team,members,profiles,request).berries
  let selected:string[]|undefined
  for(const [uid,p] of profiles){
    if(p.healer || team.includes(uid))continue
    const variant=team.slice()
    variant[slot]=uid
    if(teamRestrictionError(variant.map(id=>members.get(id)!)))continue
    const {berries}=lineupProduction(variant,members,profiles,request)
    if(berries>best){ best=berries; selected=variant }
  }
  return selected
}

// With little margin over easy, test a second Helping Bonus in the
// closing shift. Fixed members and the entire incoming roster stay legal.
export function closingBonusPair(request:ScoreRequest,profiles:ReadonlyMap<string,FastProfile>,team:string[]) {
  const members=new Map(request.box.map(m=>[m.uid,m]))
  const energy=(uid:string)=>profiles.get(uid)?.berryEnergy??0
  const outgoing=team.filter(uid=>!request.options.fixed?.includes(uid)).sort((a,b)=>energy(a)-energy(b)).slice(0,2)
  if(outgoing.length<2 || !outgoing.some(id=>profiles.get(id)?.healer) ||
      outgoing.every(id=>profiles.get(id)?.subs?.includes('helpingBonus')))return
  const incoming=[...profiles].filter(([id,p])=>!team.includes(id) && !p.healer && p.subs?.includes('helpingBonus'))
    .map(([id])=>id).sort((a,b)=>energy(b)-energy(a)).slice(0,2)
  if(incoming.length!==2)return
  const variant=team.map(id=>incoming[outgoing.indexOf(id)]??id)
  if(!teamRestrictionError(variant.map(id=>members.get(id)!)))return variant
}

// The shorter search lacks the all-day annealing lane. Test a single
// legal Helping Bonus exchange around the unperturbed berry lineup.
export function steadyExchange(request:ScoreRequest,profiles:Map<string,FastProfile>,baseline:string[]) {
  const members=new Map(request.box.map(m=>[m.uid,m]))
  const donors=[...profiles].filter(([uid,p])=>!baseline.includes(uid) && p.subs?.includes('helpingBonus'))
  let leader=lineupProduction(baseline,members,profiles,request).score
  let winner:string[]|undefined
  for (const [slot,outgoing] of baseline.entries()) {
    if (request.options.fixed?.includes(outgoing)) continue
    for (const [uid] of donors) {
      const team=baseline.slice()
      team[slot]=uid
      if (!team.some(id=>profiles.get(id)!.healer) || teamRestrictionError(team.map(id=>members.get(id)!))) continue
      const {score}=lineupProduction(team,members,profiles,request)
      if (score>leader) { leader=score; winner=team }
    }
  }
  return winner
}

// A short, independent anneal for all-day lineups. Search across successful
// parents rather than starting each chain from the same few leading rosters.
export function steadyStarts(request:ScoreRequest, profiles:Map<string,FastProfile>, teams:string[][]) {
  const {options}=request
  const members=new Map(request.box.map(m=>[m.uid,m]))
  const fixed=new Set(options.fixed)
  const pool=[...new Set(teams.flat())]
  // Require two lineups' worth of mature producers in the filtered Box
  // and one lineup's worth among measured parents. No level is assumed.
  if (pool.length<=5 || pool.filter(uid=>members.get(uid)!.level>=60).length<5 ||
      request.box.filter(m=>m.level>=60).length<10) return []
  const random=seededRandom(options.seed+104729)
  const rows=new Map<string,{team:string[],score:number,berries:number}>()
  const heals=(uid:string)=>profiles.get(uid)!.healer
  function rank(team:string[]) {
    const key=JSON.stringify([...team].sort())
    const prior=rows.get(key)
    if (prior) return prior.score
    const {score,berries}=lineupProduction(team,members,profiles,request)
    rows.set(key,{team,score,berries})
    return score
  }
  const seen=new Set<string>()
  for (const start of teams) {
    const key=JSON.stringify([...start].sort())
    if (seen.has(key)) continue
    seen.add(key)
    if (!start.some(heals)) continue
    const slots=start.map((_,i)=>i).filter(i=>!fixed.has(start[i]!))
    if (!slots.length) continue
    let current=start, score=rank(start)
    const steps=32
    for (let i=0;i<steps;i++) {
      const uid=pool[Math.floor(random()*pool.length)]!
      if (current.includes(uid)) continue
      const next=current.slice()
      next[slots[Math.floor(random()*slots.length)]!]=uid
      if (!next.some(heals) || teamRestrictionError(next.map(id=>members.get(id)!))) continue
      const value=rank(next)
      const temperature=Math.max(1,score)*0.08*(1-i/steps)**2
      if (value>score || random()<Math.exp((value-score)/temperature)) {
        current=next
        score=value
      }
    }
  }
  // Try one deterministic neighborhood around the best berry producer,
  // keeping a low skill-reliance alternative to the energy leader.
  const bestBerry=()=>[...rows.values()].sort((a,b)=>b.berries-a.berries)[0]
  const anchor=bestBerry()?.team
  if (!anchor) return []
  for (let i=0;i<anchor.length;i++) {
    if (fixed.has(anchor[i]!)) continue
    for (const uid of pool) {
      if (anchor.includes(uid)) continue
      const next=anchor.slice()
      next[i]=uid
      if (next.some(heals) && !teamRestrictionError(next.map(id=>members.get(id)!))) rank(next)
    }
  }
  const ranked=[...rows.values()].sort((a,b)=>b.score-a.score)
  return [...new Set([bestBerry()!.team,...ranked.map(row=>row.team)])]
}

// Rank complete replacements. An individual swap need not be an improvement.
export function rosterMoves(request:ScoreRequest, profiles:Map<string,FastProfile>) {
  const members=new Map(request.box.map(m=>[m.uid,m]))
  const fixed=new Set(request.options.fixed)
  const high=request.options.precision==='high'
  const width=high?6:4
  const donors=[...profiles.keys()].filter(uid=>!fixed.has(uid))
  const profile=(uid:string)=>profiles.get(uid)!
  const direct=[...donors].sort((a,b)=>profile(b).direct-profile(a).direct)
  const byFood=new Map<number,string[]>()
  function producers(id:number) {
    if(!byFood.has(id))byFood.set(id,direct.filter(u=>profile(u).ingredients[id])
      .sort((a,b)=>profile(b).ingredients[id]!-profile(a).ingredients[id]!))
    return byFood.get(id)!
  }
  return (original:string[], dish:Dish|undefined, energy:number, limit:number) => {
    const movable=original.map((_,i)=>i).filter(i=>!fixed.has(original[i]!))
    if(movable.length<2 || limit<1)return []
    const required=dish?.ingredients??[]
    const meals=request.options.meals.length
    const available=(team:string[],id:number)=>team.reduce((s,u)=>s+(profile(u).ingredients[id]??0),0)
    const candidates=movable.map(i=>{
      const out=profile(original[i]!)
      const rest=original.filter((_,k)=>k!==i)
      const selected=new Set<string>()
      const pick=(list:string[])=>{
        if(selected.size>=width)return
        const uid=list.find(u=>!original.includes(u)&&!selected.has(u))
        if(uid)selected.add(uid)
      }
      if(out.healer)pick(direct.filter(u=>profile(u).healer))
      if(out.pot || out.crit)pick(direct.filter(u=>out.pot&&profile(u).pot || out.crit&&profile(u).crit))
      pick(direct)
      const gaps=required.map(x=>({id:x.id,missing:meals-available(rest,x.id)/x.count}))
        .filter(g=>g.missing>0).sort((a,b)=>b.missing-a.missing)
      for(const g of gaps.slice(0,2))pick(producers(g.id))
      pick(direct.filter(u=>profile(u).subs?.includes('helpingBonus')))
      for(const g of gaps.slice(2))pick(producers(g.id))
      for(const u of direct){
        if(selected.size===width)break
        if(!original.includes(u))selected.add(u)
      }
      return [...selected]
    })
    const needsHeal=original.some(u=>profile(u).healer)
    function evaluate(team:string[]):RosterMove {
      const helping=teamHelpingBonus(team.map(u=>members.get(u)!),request.settings.helpingBonus)
      let score=0
      const income:Record<number,number>={}
      for(const u of team){
        const p=profile(u), subs=p.subs??[]
        const speed=(1-subskillSpeedCut(subs,0))/(1-subskillSpeedCut(subs,helping))
        score+=p.direct*speed
        for(const {id} of required)income[id]=(income[id]??0)+(p.ingredients[id]??0)*speed
      }
      const servings=required.length?Math.min(meals,...required.map(x=>income[x.id]!/x.count)):0
      return {team,score:score+servings*energy,servings,gain:0}
    }
    const base=evaluate(original)
    const rows:RosterMove[]=[]
    const consider=(team:string[])=>{
      if(needsHeal&&!team.some(u=>profile(u).healer))return
      if(teamRestrictionError(team.map(u=>members.get(u)!)))return
      const row=evaluate(team)
      row.gain=row.score-base.score
      if(row.score>base.score || row.servings>base.servings)rows.push(row)
    }
    for(let i=0;i<movable.length;i++)for(let j=i+1;j<movable.length;j++){
      for(const a of candidates[i]!)for(const b of candidates[j]!){
        if(a===b)continue
        const team=original.slice()
        team[movable[i]!]=a
        team[movable[j]!]=b
        consider(team)
      }
    }
    const rank=(a:RosterMove,b:RosterMove)=>b.score-a.score || b.servings-a.servings
    rows.sort(rank)
    if(high && required.length && movable.length>=3){
      for(const pair of rows.slice(0,limit)){
        if(pair.servings>=meals)continue
        movable.forEach((pos,i)=>{
          if(pair.team[pos]!==original[pos])return
          for(const uid of candidates[i]!)if(!pair.team.includes(uid)){
            const team=pair.team.slice()
            team[pos]=uid
            consider(team)
          }
        })
      }
      rows.sort(rank)
    }
    return rows.slice(0,limit)
  }
}

// Parents arrive in deterministic screening order. One opening per distinct
// family, then use the remaining simulation slots on promising descendants.
export function exploreRosters(parents:ScorePolicy[], high:boolean,
  expand:(parent:ScorePolicy,team:string[])=>RosterMove[]) {
  const width=high?4:2, depth=high?3:2
  const budget=parents.length*width
  const groups=new Map<string,ScorePolicy[]>()
  for(const p of parents){
    const key=JSON.stringify([p.kind,p.recipeId,p.day[0],p.switchCap,p.day.length])
    if(!groups.has(key))groups.set(key,[])
    groups.get(key)!.push(p)
  }
  const selected:ScorePolicy[]=[]
  const backlog:{policy:ScorePolicy,priority:number}[]=[]
  for(const family of groups.values()){
    const p=family[0]!, original=p.day[0]!
    const seen=new Set([JSON.stringify(original)])
    let current=original,stale=0
    const choices:RosterMove[]=[]
    for(let layer=0;layer<depth && stale<2;layer++){
      const rows=expand(p,current).filter(row=>!seen.has(JSON.stringify(row.team)))
      if(!rows.length)break
      for(const row of rows){
        seen.add(JSON.stringify(row.team))
        choices.push(row)
      }
      const best=rows[0]!
      current=best.team
      stale=best.gain>0?0:stale+1
    }
    if(!choices.length)continue
    const variant=(parent:ScorePolicy,team:string[]):ScorePolicy=>({...parent,
      day:[team,...parent.day.slice(1)],
      foodTeamByMeal:parent.foodTeamByMeal?.map(t=>t===parent.day[0]?team:t)})
    // Keep a shallow challenger alongside deeper moves. Only group the
    // allocation, never the actual simulations or their random streams.
    selected.push(variant(p,choices[0]!.team))
    const baseline=choices[0]!.score-choices[0]!.gain
    for(const row of choices.slice(1))backlog.push({policy:variant(p,row.team),priority:row.score-baseline})
    for(const alternative of family.slice(1)){
      backlog.push({policy:variant(alternative,choices[0]!.team),priority:choices[0]!.gain})
    }
  }
  backlog.sort((a,b)=>b.priority-a.priority)
  return selected.concat(backlog.slice(0,budget-selected.length).map(x=>x.policy))
}

// Reuse strong rosters across time slots even when their original policy
// missed the parent cut. Keep the original sleep and settlement schedules.
export function crossSlotRosters(request:ScoreRequest, profiles:Map<string,FastProfile>, pool:ScorePolicy[], limit:number) {
  const members = new Map(request.box.map(p => [p.uid,p]))
  const fixed = new Set(request.options.fixed)
  const heals = (id:string) => profiles.get(id)!.healer
  const healer = pool.find(p => p.kind === 'berry')?.day[0]?.find(heals)
  const night:ScorePolicy[] = [], food:ScorePolicy[] = []
  const seen = new Set<string>()
  for (const p of pool) {
    if (!p.mealFallback || !p.fill) continue
    if (p.kind === 'berry' && night.length < limit) {
      for (const team of p.sleep) {
        if (!team.some(heals)) continue
        const rest = p.sleep.find(row => !row.some(heals))
        const key = JSON.stringify([team,rest])
        if (seen.has(key)) continue
        seen.add(key)
        // Prefer a familiar relief roster when the healer can rest.
        const dayAlternates = rest && p.dayAlternates ? [rest,...p.dayAlternates.slice(1)] : p.dayAlternates
        night.push({...p,day:[team],dayAlternates})
        if (night.length === limit) break
      }
    }
    if (p.kind === 'targeted' && healer && food.length < limit) {
      const team = p.day.at(-1)!
      if (team.includes(healer) || !team.some(heals)) continue
      // The food roster is ordered by marginal contribution. Keep its
      // original support and try the berry team's healer in the last free slot.
      let index = team.length - 1
      while (index >= 0 && (fixed.has(team[index]!) || heals(team[index]!))) index--
      if (index < 0) continue
      const day = team.map((id,i) => i === index ? healer : id)
      if (teamRestrictionError(day.map(id => members.get(id)!))) continue
      const key = JSON.stringify([day,p.mealRecipeIds,p.sleep])
      if (seen.has(key)) continue
      seen.add(key)
      food.push({...p,day:[day],lowSwitchVariant:true})
    }
  }
  return [...night,...food]
}
