import { gameParameter } from '../resources/gameParameters'
import { consumeOnce, advanceStockpile, grantActivation } from './skillModel'
import { actorSkill, MAIN_SKILLS, clampSkillLevel, skillByPokedexName } from './mainSkills'
import { SKILL_EXECUTION, modelIngredientPool, modelAmount, effectBranches, type SkillStep, type ModelContext, type SkillModelState } from './skillModel'
import type { SkillEffect } from './skillModelTypes'

export function sampledEffects(effects: readonly SkillEffect[]): SkillEffect[] {
  return effects
    .filter(effect => !effect.profiles || effect.profiles.includes('sampled'))
    .flatMap(effect => [effect, ...sampledEffects(effect.effects ?? [])])
}

export function scoreSkillRoles(name: string, pokeId: number) {
  const model = skillByPokedexName(name, pokeId)?.model
  const effects = sampledEffects(model?.effects ?? [])
  return {
    teamHeal: model?.classification === 'healAll' || effects.some(effect => effect.op === 'heal' && effect.target?.kind === 'team'),
    selfHeal: model?.classification === 'healSelf' || effects.some(effect => effect.op === 'heal' && effect.target?.kind === 'self'),
    pot: effects.some(effect => effect.op === 'pot'),
    crit: effects.some(effect => effect.op === 'crit'),
  }
}

export interface ScoreActor extends SkillModelState {
  uid: string, skillId?: number, pokeId: number, berry: string, skill: string, skillLevel: number, rate: number
  energy: number, factor: number, disguise: boolean, stockpile: number, firstFood: string
}
export interface ScoreSkillContext {
  trace?: SkillStep[]
  modifiers?(skillName: string): { ingredient: number; berry: number; healing: number }
  random(): number
  heal(target: ScoreActor, amount: number): void
  charge(amount: number): void
  berries(target: ScoreActor, amount: number): void
  ingredient(name: string, amount: number): void
  helps(target: ScoreActor, count: number, skillOnly?: boolean): void
  pot(amount: number): void
  crit(amount: number): void
  zone(amount: number): void
  giveItem(id: number, amount: number): void
  warning(text: string): void
}

function fixedAmount(value:SkillEffect['amount']) {
  return value==null || typeof value==='number' || 'column' in value
}

/** Execute the same validated effects with seeded integer-event semantics. */
export function scoreSkill(actor: ScoreActor, team: ScoreActor[], ctx: ScoreSkillContext, selectedId?: number, depth = 0): void {
  if (depth > gameParameter(1004, SKILL_EXECUTION.recursionLimit)) { ctx.warning('技能连锁超过模拟深度，结果存在截断'); return }
  const selected = selectedId == null ? actorSkill(actor.skill, actor.pokeId, actor.skillId) : MAIN_SKILLS.find(skill => skill.id === selectedId)
  if (!selected) { ctx.warning('未支持主技能：' + actor.skill); return }
  const pick = <T>(rows: readonly T[]) => rows[Math.floor(ctx.random() * rows.length)]!
  const modifiers = (selected.model.effects.some(effect => !effect.profiles || effect.profiles.includes('sampled')) ? ctx.modifiers?.(selected.name) : undefined) ?? { ingredient: 1, berry: 1, healing: 1 }
  const level = clampSkillLevel(selected.name, actor.skillLevel)
  const base: ModelContext = { profile: 'sampled', skill: selected, level, actor, team, random: ctx.random, firstIngredient: actor.firstFood }
  const execute = (effects: SkillEffect[], bound?: ScoreActor, multiplier = 1) => {
    for (const effect of effects) {
      // Unconditional scalar operations have one inherited target. Avoid
      // allocating a branch context for each activation in the hot loop.
      // Dynamic amounts still go through modelAmount in original RNG order.
      if (!ctx.trace && !effect.chance && !effect.condition) {
        if (effect.profiles && !effect.profiles.includes('sampled')) continue
        if (!effect.target || effect.target.kind==='self') {
          const target=bound??actor
          const amount=effect.amount
          if (typeof amount==='number' || amount && ('column' in amount || 'range' in amount)) {
            switch (effect.op) {
              case 'charge': ctx.charge(modelAmount(amount,base)*multiplier); continue
              case 'pot': ctx.pot(modelAmount(amount,base)*multiplier); continue
              case 'crit': ctx.crit(modelAmount(amount,base)*multiplier); continue
              case 'heal': ctx.heal(target,modelAmount(amount,base)*multiplier*target.factor*modifiers.healing); continue
            }
          }
        } else if (effect.target.kind==='team') {
          if (effect.op==='heal' && (typeof effect.amount==='number' || effect.amount && 'column' in effect.amount)) {
            const amount=modelAmount(effect.amount,base)*multiplier
            for (const member of team) ctx.heal(member,amount*member.factor*modifiers.healing)
            continue
          }
          if (effect.op==='berries' && fixedAmount(effect.selfAmount) && fixedAmount(effect.otherAmount)) {
            for (const member of team) {
              const amount=modelAmount(member===actor ? effect.selfAmount : effect.otherAmount,base)
              ctx.berries(member,Math.floor(amount*multiplier*modifiers.berry))
            }
            continue
          }
        }
      }
      for (const {target, ctx: model} of effectBranches(effect, base, bound, 1, ctx.trace)) {
        const targetActor = target as ScoreActor
        const value = (amount = effect.amount) => modelAmount(amount, model) * multiplier
        switch (effect.op) {
          case 'sequence': execute(effect.effects!, targetActor, multiplier); break
          case 'charge': ctx.charge(value()); break
          case 'currency': break // Currency rewards do not contribute to the score planner.
          case 'giveItem': ctx.giveItem(effect.itemId!, value()); break
          case 'heal': ctx.heal(targetActor, value() * targetActor.factor * modifiers.healing); break
          case 'help': ctx.helps(targetActor, value()); break
          case 'skillOnlyHelp': ctx.helps(targetActor, value(), true); break
          case 'grantSkillActivation': grantActivation(targetActor, effect.bonusTrigger!); break
          case 'pot': ctx.pot(value()); break
          case 'crit': ctx.crit(value()); break
          case 'zone': ctx.zone(value()); break
          case 'drainEnergy': targetActor.energy = Math.max(0, targetActor.energy - value()); break
          case 'firstIngredient': {
            const amount = Math.floor(value() * modifiers.ingredient)
            if (actor.firstFood && amount) ctx.ingredient(actor.firstFood, amount)
            break
          }
          case 'ingredients': {
            const bonus = modelAmount(effect.roundingBonus, model)
            const amount = effect.roundingBonus ? Math.floor((value() + bonus) * modifiers.ingredient) - Math.floor(bonus * modifiers.ingredient) : Math.floor(value() * modifiers.ingredient)
            const pool = modelIngredientPool(effect.pool)
            if (effect.pool) { ctx.ingredient(String(pick(pool).id), amount); break }
            const available = [...pool], draws = effect.draws!
            for (let i = 0; i < Math.min(draws, pool.length); i++) {
              const index = Math.floor(ctx.random() * available.length), item = available.splice(index, 1)[0]!
              ctx.ingredient(String(item.id), Math.floor(amount / draws) + Number(i < amount % draws))
            }
            break
          }
          case 'berries': ctx.berries(targetActor, Math.floor(value(target === actor ? effect.selfAmount : effect.otherAmount) * modifiers.berry)); break
          case 'onceBonus': {
            const hit = consumeOnce(actor, effect.releaseChance!, 1, () => ctx.random())
            execute(effect.effects!, bound, multiplier * (hit ? 1 + effect.bonus! : 1))
            break
          }
          case 'accumulateRelease': {
            const row = selected.extra![effect.extraTable!]!.levels[level - 1]!
            const released = advanceStockpile(actor, effect.maxStacks!, effect.releaseChance!, row, 1, () => ctx.random())
            if (released !== undefined) ctx.charge(released)
            break
          }
        }
      }
    }
  }
  execute(selected.model.effects)
  const selection = selected.model.selection
  if (selection?.kind === 'random') { scoreSkill(actor, team, ctx, pick(selection.pool!), depth + 1); return }
  if (selection?.kind === 'choose') { scoreSkill(actor, team, ctx, selection.fallbackSkillId, depth + 1); return }
  if (selection?.kind === 'copy') {
    const targets = team.filter(target => target !== actor), target = targets.length ? pick(targets) : undefined
    const copied = target ? actorSkill(target.skill, target.pokeId, target.skillId) : undefined
    const failed = !target || !copied?.model.copyable || selection.blockedPokemon!.includes(target.pokeId)
    scoreSkill(actor, team, ctx, failed ? selection.fallbackSkillId : copied!.id, depth + 1)
    return
  }
}
