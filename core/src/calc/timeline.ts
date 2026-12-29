import { gameParameter } from '../resources/gameParameters'
import { adjustedSkill, rewardModifiers, resetSkillModelState, grantExpectedActivation, takeExpectedActivation } from './skillModel'
import { ownedSelectionSkill } from './skillModel'
import runtimeParameters from '../data/runtime-parameters.resource'
import ruleParameters from '../data/rule-parameters.resource'
import { applyMainSkill, applySkillModelEffects, type EffectActor, type EffectContext } from './skillEffects'
import { activityBerrySettings, activityDate, activityValues, snapshotActivity, assertActivitySupported, type ActivityValues } from './activities'
import { CookingSkillState } from './cookingSkillState'
import { teamRestrictionError } from './teamRestrictions'
import { resolveMemberSkill } from './mew'
import type { BoxPokemon, EnergyPoint, ProduceInput, ProduceResult, Settings, TeamProduceResult } from '../types'
import { exEffects } from './exEffects'
import { skillMaxFor } from './mainSkills'
import { berryUnitEnergy } from './berry'
import { pokeById } from './data'
import { cookMeals } from './cook'
import { mealRecover, sleepRecoveredEnergy } from './energy'
import { energyMultiplier, instantInterval } from './helpSpeed'
import { berriesPerHelp, findingChance, selectedIngredientDrops, slotDrop, unlockedIngredientSlots } from './ingredients'
import { expectedLoad, trainingInventory, trainingWindow } from './trainingInventory'
import { addIngredient } from './catalogIds'
import { effectiveSkillLevel, unlockedSubskills } from './member'
import { natureStatFactor, withEffectiveNature } from './natureLabels'
import { ribbonBonus, stagesLeft } from './ribbon'
import { FULL_INVENTORY_SKILL_HELPS, skillStorageLimit } from './specialty'
import { ACCEL_FACTOR, ACCEL_MINUTES, chargeStrength, skillKind, skillValue } from './skills'
const timeline_teamHelpingBonus_ruleParameters = ruleParameters.modules.timeline.teamHelpingBonus
const timeline_clockOf_runtimeParameters = runtimeParameters.modules.timeline.clockOf.values
const timeline_carryLimit_ruleParameters = ruleParameters.modules.timeline.carryLimit
const timeline_berryCount_ruleParameters = ruleParameters.modules.timeline.berryCount
const timeline_simulateTeam_ruleParameters = ruleParameters.modules.timeline.simulateTeam
const timeline_dispatchSkill_runtimeParameters = runtimeParameters.modules.timeline.dispatchSkill.values
const timeline_dispatchSkill_ruleParameters = ruleParameters.modules.timeline.dispatchSkill
const timeline_applyHelp_runtimeParameters = runtimeParameters.modules.timeline.applyHelp.values
const timeline_applyHelp_ruleParameters = ruleParameters.modules.timeline.applyHelp
const timeline_completeHelps_runtimeParameters = runtimeParameters.modules.timeline.completeHelps.values
const timeline_simulateTeam_runtimeParameters = runtimeParameters.modules.timeline.simulateTeam.values
const timeline_teamTimeline_ruleParameters = ruleParameters.modules.timeline.teamTimeline


export function teamHelpingBonus(roster: BoxPokemon[], fallback: number): number {
  const n = roster.filter((p) => unlockedSubskills(p.level, p.subskills).includes('helpingBonus')).length
  return Math.min(timeline_teamHelpingBonus_ruleParameters.teamSize, n + Math.max(0, Math.floor(Number(fallback) || 0)))
}

export function clockOf(minute: number): string {
  const m = Math.floor(((minute % 1440) + (timeline_clockOf_runtimeParameters.p001 as 1440)) % 1440)
  const hh = String(Math.floor(m / 60)).padStart(2, '0')
  const mm = String(m % 60).padStart(2, '0')
  return `${hh}:${mm}`
}

export function parseHm(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number)
  return (h % 24) * 60 + (m || 0)
}

function inSleep(minute: number, start: number, end: number): boolean {
  if (start === end) return false
  if (start < end) return minute >= start && minute < end
  return minute >= start || minute < end
}

export function carryLimit(base: number, subskills: string[], goodCamp: boolean, mode?: string, ribbonCarry = 0, exCarry = 0, activityMultiplier = 1): number {
  if (mode === 'unlimited') return timeline_carryLimit_ruleParameters.unlimitedCarry
  if (mode === 'full') return 0
  let extra = ribbonCarry + exCarry
  if (subskills.includes('invS')) extra += timeline_carryLimit_ruleParameters.inventoryS
  if (subskills.includes('invM')) extra += timeline_carryLimit_ruleParameters.inventoryM
  if (subskills.includes('invL')) extra += timeline_carryLimit_ruleParameters.inventoryL
  const camp = mode === 'normal' ? false : goodCamp
  return Math.ceil((base + extra) * activityMultiplier * (camp ? timeline_carryLimit_ruleParameters.campCarryMultiplier : 1))
}

export interface SkillEvent {
  minute: number
  name: string
  kind: string
  actor: number
  note: string
}

export interface SimOpts {
  /** 培养预演按连续帮忙期望分配自然产物，复用时间线结算技能与料理。 */
  training?: boolean
  /** 产量估算按期望分配自然产物，避免帮速改变抽样结果。 */
  expectedNaturalYield?: boolean
  /** Fixed-energy yield rankings do not need the independent cooking optimizer. */
  skipCooking?: boolean
  alwaysProc?: boolean
  /** 个体排行使用发动次数期望，不因确定性伪随机采样把低概率技能收益变为 0。 */
  expectedProcs?: boolean
  excludeSkillFoodFromCooking?: boolean
  /** 个体对比固定活力，不使用回复或衰减改变生产速度。 */
  fixedEnergy?: number
}

interface Member {
  activity: ActivityValues
  subs: string[]
  ribbon: ReturnType<typeof ribbonBonus>
  intervals: Map<number, number>
  modifiers: Map<string, ReturnType<typeof rewardModifiers>>
  disguiseReady?: number
  expectedActivationBonus?: number
  stockpile?: number[]
  input: ProduceInput
  poke: NonNullable<ReturnType<typeof pokeById>>
  energy: number
  lastDecay: number
  next: number
  held: number
  naturalHelpCount: number
  bonusHelpCount: number
  stock: number
  fullSkillHelps: number
  accelUntil: number
  typeAccelUntil: number
  factor: number
  favored: boolean
  carry: number
  perHelp: number
  ingRate: number
  skillRate: number
  skillLv: number
  fill: number
  unitBerry: number
  result: ProduceResult
  curve: EnergyPoint[]
}

function roll(seed: number) {
  const x = Math.sin(seed * 12.9898) * 43758.5453
  return x - Math.floor(x)
}

export function simulateTeam(
  settings: Settings,
  roster: ProduceInput[],
  helpingBonus: number,
  opts: SimOpts = {},
): { members: ProduceResult[], events: SkillEvent[], meals: ReturnType<typeof cookMeals>['meals'], bag: Record<string, number>, remain: Record<string, number> } {
  const snapshot = snapshotActivity(settings)
  snapshot.activity = { ...snapshot.activity, teamPokemonIds: roster.map(input => input.pokeId) }
  settings = activityBerrySettings(snapshot, snapshot.activity, 0)
  const restriction = teamRestrictionError(roster)
  if (restriction) throw new Error(restriction)
  const days = settings.period === 'week' ? timeline_simulateTeam_ruleParameters.weeklyDays : 1
  const sleepStart = parseHm(settings.sleepStart)
  const sleepEnd = parseHm(settings.sleepEnd)
  const expectedNaturalYield = opts.training || opts.expectedNaturalYield
  // 跨午夜的睡眠从起床算到次日起床，避免把同一晚分成两个空背包。
  const startMin = opts.training ? trainingWindow(sleepStart, sleepEnd).firstMinute : 0
  const endMin = startMin + days * 1440
  const events: SkillEvent[] = []
  const meals: ReturnType<typeof cookMeals>['meals'] = []
  const cooking = new CookingSkillState()
  const bag: Record<string, number> = {}
  const produced: Record<string, number> = {}
  const heldFood = new Map<Member, Record<string, number>>()
  function creditFood(actor: EffectActor, name: string, amount: number, fromSkill = false) {
    addIngredient(actor.result.ingredients, name, amount)
    if (fromSkill) {
      actor.result.skillIngredients ??= {}
      actor.result.skillIngredients[name] = (actor.result.skillIngredients[name] ?? 0) + amount
    }
    if (!fromSkill || !opts.excludeSkillFoodFromCooking) bag[name] = (bag[name] ?? 0) + amount
    produced[name] = (produced[name] ?? 0) + amount
  }
  function creditSkillFood(actor: EffectActor, name: string, amount: number) { creditFood(actor, name, amount, true) }

  const members: Member[] = []
  for (const original of roster) {
    const input = withEffectiveNature(original)
    const species = pokeById(input.pokeId)
    const selected = species ? resolveMemberSkill(species, input) : null
    const poke = species && selected ? { ...species, mainSkillId: selected.id, mainSkill: selected.name, skillRate: selected.rate } : undefined
    if (!poke) continue
    const favored = settings.berries.includes(poke.berry)
    const ex = exEffects(settings, poke.berry, poke.specialty)
    const subs = unlockedSubskills(input.level, input.subskills)
    const ribbon = ribbonBonus(input.ribbonHours ?? 0, stagesLeft(poke.id))
    const skillLv = Math.min(skillMaxFor(poke.mainSkill), effectiveSkillLevel(input.level, input.skillLevel, input.subskills, poke.mainSkill) + ex.skillLevels)
    const activity = activityValues(snapshot.activity, settings.island, poke, 0)
    members.push({
      activity, subs, ribbon, intervals: new Map(), modifiers: new Map(),
      input,
      poke,
      energy: Math.min(timeline_simulateTeam_ruleParameters.energyCap, Math.max(0, opts.fixedEnergy ?? input.wakeEnergy ?? settings.sleepScore)),
      lastDecay: 0,
      next: startMin,
      held: 0,
      naturalHelpCount: 0,
      bonusHelpCount: 0,
      stock: 0,
      // “全时满包”是持续偷吃的对比口径，不模拟刚进入满包的过渡窗口。
      fullSkillHelps: input.carryMode === 'full' ? FULL_INVENTORY_SKILL_HELPS : 0,
      accelUntil: -1,
      typeAccelUntil: -1,
      factor: natureStatFactor(input.nature, 'energy'),
      favored,
      carry: carryLimit(poke.carry, subs, settings.goodCamp, input.carryMode, ribbon.carry, ex.carryExtra + activity.carryCapacityBonus, activity.carryCapacityMultiplier),
      perHelp: berriesPerHelp(poke.specialty, subs, timeline_berryCount_ruleParameters.berrySFruitBonus),
      ingRate: findingChance(poke.ingredientRate, input.nature, 'ingredient', subs.includes('ingS'), subs.includes('ingM'),
        timeline_simulateTeam_ruleParameters.findingS, timeline_simulateTeam_ruleParameters.findingM),
      skillRate: poke.skillRate * natureStatFactor(input.nature, 'skill')
        * (1 + (subs.includes('skillS') ? timeline_simulateTeam_ruleParameters.findingS : 0) + (subs.includes('skillM') ? timeline_simulateTeam_ruleParameters.findingM : 0)) * ex.skillMultiplier,
      skillLv,
      fill: chargeStrength(poke.mainSkill, skillLv),
      unitBerry: berryUnitEnergy(poke.berry, input.level, settings.areaBonus, ex.berryMultiplier),
      result: { helps: 0, berries: 0, berryEnergy: 0, ingredients: {}, skillProcs: 0, skillEnergy: 0, sneaky: 0, curve: [] },
      curve: [],
    })
  }

  const extraQueue: { minute: number, index: number }[] = []
  // 每次独立模拟从迁岛后的空领域开始；睡眠与每天切换不重置。
  let berryZone = 0
  const baseBerryUnits = members.map(member => member.unitBerry)
  const bases = members.map(member => ({ perHelp: member.perHelp, skillRate: member.skillRate / exEffects(settings, member.poke.berry, member.poke.specialty).skillMultiplier, skillLv: effectiveSkillLevel(member.input.level, member.input.skillLevel, member.input.subskills, member.poke.mainSkill) }))
  function refreshActivities(minute: number) {
    assertActivitySupported(snapshot.activity, 'production', minute, settings.island)
    const before = members.map(member => intervalOf(member, minute))
    settings = activityBerrySettings(snapshot, snapshot.activity, minute)
    members.forEach((member, index) => {
      const ex = exEffects(settings, member.poke.berry, member.poke.specialty)
      member.favored = settings.berries.includes(member.poke.berry)
      member.intervals.clear()
      member.modifiers.clear()
      member.activity = activityValues(snapshot.activity, settings.island, member.poke, minute)
      member.perHelp = bases[index]!.perHelp + member.activity.berryCountBonus
      const adjusted = adjustedSkill(bases[index]!.skillRate, bases[index]!.skillLv, skillMaxFor(member.poke.mainSkill), ex, member.activity)
      member.skillRate = adjusted.rate
      member.skillLv = adjusted.level
      member.carry = carryLimit(member.poke.carry, member.subs, settings.goodCamp,
        member.input.carryMode, member.ribbon.carry, ex.carryExtra + member.activity.carryCapacityBonus, member.activity.carryCapacityMultiplier)
      member.fill = chargeStrength(member.poke.mainSkill, member.skillLv)
      baseBerryUnits[index] = berryUnitEnergy(member.poke.berry, member.input.level, settings.areaBonus, ex.berryMultiplier)
      member.unitBerry = baseBerryUnits[index]! * member.activity.berryEnergyMultiplier * (member.poke.berryType === '超能' ? 1 + berryZone : 1)
      if (member.next > minute) member.next = minute + (member.next - minute) * intervalOf(member, minute) / before[index]!
    })
  }
  refreshActivities(startMin)
  if (settings.whistleHelps) {
    for (let i = 0; i < members.length; i++) {
      for (let w = 0; w < settings.whistleHelps; w++) extraQueue.push({ minute: startMin + 1 + w, index: i })
    }
  }

  function asleepAt(min: number) {
    return inSleep(min % 1440, sleepStart, sleepEnd)
  }

  function intervalOf(m: Member, minute: number) {
    let accel = 1
    if (minute <= m.accelUntil || minute <= m.typeAccelUntil) accel *= ACCEL_FACTOR
    // Only the energy tier affects the rounded base interval. Timed buffs apply afterwards.
    const energy = opts.fixedEnergy ?? m.energy
    const tier = energyMultiplier(energy)
    let interval = m.intervals.get(tier)
    if (interval == null) {
      interval = instantInterval(m.poke.interval, m.input.level, m.input.nature, m.subs, helpingBonus,
        energy, settings.goodCamp, settings.island, m.favored, m.ribbon.speedCut, exEffects(settings, m.poke.berry).speed)
      m.intervals.set(tier, interval)
    }
    return interval * accel * m.activity.helpIntervalMultiplier
  }

  function expectedHelp(target: EffectActor, amount: number) {
    const m = target as Member
    const slots = m.input.ingredientSlots.slice(0, unlockedIngredientSlots(m.input.level))
    const drops = slots.map((index, slot) => index == null ? null : slotDrop(m.poke.ingredients, slot, index))
    const foodRate = drops.length ? Math.min(1, m.ingRate) : 0
    let foodChance = 0
    for (const drop of drops) {
      if (!drop) continue
      const chance = foodRate / drops.length
      foodChance += chance
      creditSkillFood(m, String(drop.id), amount * chance * drop.amount)
    }
    const berries = amount * (1 - foodChance) * m.perHelp
    m.result.helps += amount
    m.result.berries += berries
    m.result.skillBerries = (m.result.skillBerries ?? 0) + berries
    m.result.berryEnergy += berries * m.unitBerry
  }

  function dispatchSkill(m: Member, minute: number, weight = 1, depth = 0) {
    if (weight < 1e-8 || depth > (timeline_dispatchSkill_runtimeParameters.p001 as 12)) return
    const previousEnergy = members.map(member => member.energy)
    m.result.skillProcs += weight
    const kind = skillKind(m.poke.mainSkill)
    const value = skillValue(m.poke.mainSkill, m.skillLv)
    const skillContext: EffectContext = {
      modifiers: (actor, skillName) => {
        const member = actor as Member
        const key = activityDate(snapshot.activity, minute) + '/' + skillName
        const cached = member.modifiers.get(key)
        if (cached) return cached
        const effects = activityValues(snapshot.activity, settings.island, { ...member.poke, mainSkill: skillName }, minute)
        const modifiers = rewardModifiers(effects)
        member.modifiers.set(key, modifiers)
        return modifiers
      },
      ingredient: creditSkillFood,
      help: expectedHelp,
      pot: amount => cooking.addPot(amount),
      crit: choices => cooking.addCrit(choices),
      charge: (actor, amount) => { actor.result.skillEnergy += amount * (1 + settings.areaBonus) * (actor as Member).activity.skillStrengthMultiplier },
      zone: amount => {
        berryZone = Math.min(timeline_dispatchSkill_ruleParameters.berryZoneCap, berryZone + amount)
        members.forEach((member, index) => {
          if (member.poke.berryType === '超能') member.unitBerry = baseBerryUnits[index]! * member.activity.berryEnergyMultiplier * (1 + berryZone)
        })
      },
      grantCollectionActivation: (target, probability) => grantExpectedActivation(target as Member, probability),
      skillOnly: (target, helps, probability) => {
        // n 次仅技能帮忙至少触发一次的概率；不产生食材/树果。
        const chance = 1 - (1 - Math.min(1, target.skillRate)) ** helps
        dispatchSkill(target as Member, minute, chance * probability, depth + 1)
      },
    }
    const owner = ownedSelectionSkill(m.input.pokeId)
    if (owner) {
      const ex = exEffects(settings, m.poke.berry, m.poke.specialty)
      const level = Math.min(owner.maxLevel, effectiveSkillLevel(m.input.level, m.input.skillLevel, m.input.subskills, owner.name) + ex.skillLevels)
      applySkillModelEffects(m, members, skillContext, owner, level, weight)
    }
    const applied = applyMainSkill(m, members, skillContext, weight)
    if (!applied) {
      if (kind === 'charge') m.result.skillEnergy += m.fill * m.activity.skillStrengthMultiplier
      if (kind === 'healSelf') m.energy = Math.min(timeline_dispatchSkill_ruleParameters.energyCap, m.energy + value * m.factor)
      if (kind === 'healAll') {
        for (const other of members) other.energy = Math.min(timeline_dispatchSkill_ruleParameters.energyCap, other.energy + value * other.factor)
      }
      // Single-target recovery requires the catalog's target model; an unknown
      // skill must not silently become guaranteed recovery of the lowest member.
      if (kind === 'helpAccel') {
        for (const other of members) other.accelUntil = minute + ACCEL_MINUTES
      }
      if (kind === 'typeAccel') {
        for (const other of members) {
          if (other.poke.berry === m.poke.berry) other.typeAccelUntil = minute + ACCEL_MINUTES
        }
      }
      if (kind === 'support') {
        const others = members.map((_, j) => j).filter((j) => members[j] !== m)
        const n = Math.max(1, value)
        for (let k = 0; k < n; k++) {
          const j = others.length ? others[k % others.length]! : 0
          extraQueue.push({ minute: minute + 1 + k, index: j })
        }
      }
    }
    members.forEach((member, index) => {
      if (member.energy > previousEnergy[index]!) member.lastDecay = minute
    })
    if (depth === 0) events.push({ minute, name: m.input.displayName || m.poke.name, kind, actor: m.input.pokeId, note: `${kind} +${value}` })
  }

  function triggerSkill(m: Member, minute: number) {
    const weight = Math.min(1, m.stock)
    m.stock -= weight
    dispatchSkill(m, minute, weight)
  }

  function collect(m: Member, minute: number) {
    const held = heldFood.get(m)
    if (held) {
      for (const [name, amount] of Object.entries(held)) creditFood(m, name, amount)
      heldFood.delete(m)
    }
    m.held = 0
    if (m.input.carryMode !== 'full') m.fullSkillHelps = 0
    const pending = m.expectedActivationBonus ?? 0
    while (m.stock > 0) triggerSkill(m, minute)
    const bonus = takeExpectedActivation(m, pending)
    if (bonus > 0) dispatchSkill(m, minute, bonus)
  }

  function applyExpectedNaturalHelp(m: Member, minute: number, helps: number, fromSupport = false) {
    const asleep = asleepAt(minute)
    const ex = exEffects(settings, m.poke.berry, m.poke.specialty)
    const drops = selectedIngredientDrops(m.poke.ingredients, m.input.ingredientSlots, m.input.level)
      .map(drop => ({ id: drop.id, amount: drop.amount + (fromSupport ? 0 : ex.ingredientExtra + m.activity.ingredientCountBonus) }))
    // 未填写的解锁槽位在普通产量估算中仍按树果帮忙处理。
    const slotCount = opts.training ? drops.length : unlockedIngredientSlots(m.input.level)
    const rate = slotCount ? Math.min(1, m.ingRate) * drops.length / slotCount : 0
    const fixedDrops = fromSupport ? {} : m.activity.fixedIngredientDrops
    const load = expectedLoad(m.perHelp, rate, drops, fixedDrops)
    const space = asleep || m.held >= m.carry ? m.carry - m.held : Infinity
    const { normal, sneaky, rolls } = trainingInventory(helps, load, space, m.fullSkillHelps)
    const foodHelps = normal * rate
    const berries = (helps - foodHelps) * m.perHelp
    m.result.helps += helps
    m.result.sneaky += sneaky
    m.result.berries += berries
    m.result.berryEnergy += berries * m.unitBerry
    const food = (name: string, amount: number) => {
      if (!asleep) return creditFood(m, name, amount)
      const held = heldFood.get(m) ?? {}
      held[name] = (held[name] ?? 0) + amount
      heldFood.set(m, held)
    }
    if (foodHelps > 0) {
      for (const drop of drops) food(String(drop.id), drop.amount * foodHelps / drops.length)
      for (const [name, extra] of Object.entries(fixedDrops)) food(name, extra * foodHelps)
    }
    m.held += normal * load
    if (fromSupport) return
    m.fullSkillHelps += sneaky
    m.stock = Math.min(skillStorageLimit(m.poke.specialty), m.stock + rolls * m.skillRate)
    if (!asleep) collect(m, minute)
  }

  function applyHelp(m: Member, minute: number, index: number, fromSupport = false) {
    if (fromSupport && expectedNaturalYield) {
      applyExpectedNaturalHelp(m, minute, 1, true)
      return
    }
    // 每位队员的同序自然帮忙使用同一组抽样。额外帮忙使用独立序列。
    const ordinal = fromSupport ? -(++m.bonusHelpCount) : ++m.naturalHelpCount
    const seed = (ordinal * timeline_teamHelpingBonus_ruleParameters.teamSize + index) * (timeline_completeHelps_runtimeParameters.p001 as 31)
    m.result.helps += 1
    const full = m.held >= m.carry
    const canRollSkill = !full || m.fullSkillHelps < FULL_INVENTORY_SKILL_HELPS
    if (!fromSupport && full) m.fullSkillHelps = Math.min(FULL_INVENTORY_SKILL_HELPS, m.fullSkillHelps + 1)
    if (full) {
      m.result.berries += m.perHelp
      m.result.berryEnergy += m.perHelp * m.unitBerry
      m.result.sneaky += 1
    }
    else if (roll(seed) < m.ingRate && m.poke.ingredients.length) {
      const unlocked = unlockedIngredientSlots(m.input.level)
      const slot = Math.floor(roll(seed + 3) * unlocked)
      const lineIndex = m.input.ingredientSlots[slot]
      const drop = lineIndex == null ? null : slotDrop(m.poke.ingredients, slot, lineIndex)
      if (drop) {
        const ex = exEffects(settings, m.poke.berry, m.poke.specialty)
        const extra = fromSupport ? 0 : ex.ingredientExtra > 0 ? 1 + (ex.ingredientExtra > 1 && roll(seed + (timeline_applyHelp_runtimeParameters.p003 as 13)) < timeline_applyHelp_ruleParameters.fractionalExExtraChance ? 1 : 0) : 0
        const amount = fromSupport ? drop.amount + extra : Math.min(drop.amount + extra + m.activity.ingredientCountBonus, Math.max(0, m.carry - m.held))
        if (asleepAt(minute)) {
          const held = heldFood.get(m) ?? {}
          held[String(drop.id)] = (held[String(drop.id)] ?? 0) + amount
          heldFood.set(m, held)
        } else creditFood(m, String(drop.id), amount)
        m.held += amount
        for (const [name, bonus] of Object.entries(fromSupport ? {} : m.activity.fixedIngredientDrops)) {
          const amount = Math.min(bonus, Math.max(0, m.carry - m.held))
          if (amount <= 0) continue
          if (asleepAt(minute)) {
            const held = heldFood.get(m) ?? {}
            held[name] = (held[name] ?? 0) + amount
            heldFood.set(m, held)
          } else creditFood(m, name, amount)
          m.held += amount
        }
      }
      else {
        m.result.berries += m.perHelp
        m.result.berryEnergy += m.perHelp * m.unitBerry
        m.held += m.perHelp
      }
    }
    else {
      m.result.berries += m.perHelp
      m.result.berryEnergy += m.perHelp * m.unitBerry
      m.held += m.perHelp
    }
    if (!fromSupport && canRollSkill && (opts.expectedProcs || opts.alwaysProc || roll(seed + (timeline_applyHelp_runtimeParameters.p004 as 7)) < m.skillRate)) {
      m.stock = Math.min(skillStorageLimit(m.poke.specialty), m.stock + (opts.expectedProcs && !opts.alwaysProc ? Math.min(1, m.skillRate) : 1))
    }
    if (!asleepAt(minute) && !fromSupport) collect(m, minute)
  }

  // 活力、睡眠与料理仍在分钟边界更新；两次边界间按真实完成时刻依序结算。
  // 保留小数分钟，避免每次帮忙都被向上延迟而累积损失。
  function completeHelps(until: number, inclusive: boolean) {
    while (true) {
      let index = -1
      members.forEach((member, i) => {
        if ((inclusive ? member.next <= until : member.next < until) && (index < 0 || member.next < members[index]!.next)) index = i
      })
      if (index < 0) break
      const member = members[index]!
      const minute = member.next
      if (expectedNaturalYield) {
        // 在入睡、起床、活动切换处拆分一次帮忙，保留跨边界的小数部分。
        const interval = intervalOf(member, minute) / 60
        const boundary = (clock: number) => (Math.floor((minute - clock) / 1440) + 1) * 1440 + clock
        const next = Math.min(minute + interval, endMin, boundary(sleepStart), boundary(sleepEnd),
          boundary(timeline_simulateTeam_runtimeParameters.p001 as 240))
        applyExpectedNaturalHelp(member, minute, (next - minute) / interval)
        member.next = next
        continue
      }
      applyHelp(member, minute, index)
      member.next = minute + intervalOf(member, minute) / 60
    }
  }

  const { breakfastMinute, lunchMinute, dinnerMinute, energyDecayMinutes } = timeline_simulateTeam_ruleParameters
  const dailyBoundaries = [sleepStart, sleepEnd, timeline_simulateTeam_runtimeParameters.p001 as 240]
  if (!opts.skipCooking && settings.meals) dailyBoundaries.push(breakfastMinute, lunchMinute, dinnerMinute)
  let t = startMin
  while (t < endMin) {
    completeHelps(t, false)
    if (t % 1440 === (timeline_simulateTeam_runtimeParameters.p001 as 240)) refreshActivities(t)
    const clock = t % 1440
    const asleep = asleepAt(t)
    if (opts.fixedEnergy == null) {
      for (const m of members) {
        if (t - m.lastDecay < timeline_simulateTeam_ruleParameters.energyDecayMinutes) continue
        m.energy = Math.max(0, m.energy - ruleParameters.modules.timeline.energyDecay.perTick)
        m.lastDecay = t
        if (!asleep && settings.dailySkillHeal) {
          m.energy = Math.min(timeline_simulateTeam_ruleParameters.energyCap, m.energy + (settings.dailySkillHeal / timeline_simulateTeam_ruleParameters.dailyRecoveryTicks) * m.factor)
        }
      }
    }
    if (!asleep && t > startMin && asleepAt(t - 1)) {
      // 模型在睡眠结束时结算研究，先恢复画皮，再发动睡眠期间储存的技能。
      for (const m of members) {
        resetSkillModelState(m, 'sleepResearch')
        resetSkillModelState(m, 'sleepStart')
      }
      const teamBonuses = members.filter(m => m.subs.includes('energyRecover')).length
      for (const m of members) {
        if (opts.fixedEnergy == null) {
          const recovered = sleepRecoveredEnergy(m.energy, settings.sleepScore, m.input, settings.incense, teamBonuses)
          if (recovered > m.energy) m.lastDecay = t
          m.energy = recovered
        }
        collect(m, t)
      }
    }
    if (t % timeline_simulateTeam_ruleParameters.energyDecayMinutes === 0) {
      for (const m of members) {
        const energy = opts.fixedEnergy ?? m.energy
        m.curve.push({ minute: t, energy, multiplier: energyMultiplier(energy), asleep })
      }
    }

    const due = extraQueue.filter((q) => q.minute <= t)
    for (const q of due) {
      const target = members[q.index]
      if (target) applyHelp(target, t, q.index, true)
    }
    extraQueue.splice(0, extraQueue.length, ...extraQueue.filter((q) => q.minute > t))

    completeHelps(t, true)
    if (!opts.skipCooking && settings.meals && !asleep && [timeline_simulateTeam_ruleParameters.breakfastMinute,timeline_simulateTeam_ruleParameters.lunchMinute,timeline_simulateTeam_ruleParameters.dinnerMinute].includes(clock) && meals.length < timeline_simulateTeam_ruleParameters.weeklyMealLimit) {
      const sunday = new Date(activityDate(snapshot.activity, t)).getUTCDay() === 0
      const activity = activityValues(snapshot.activity, settings.island, undefined, t)
      const pot = Math.ceil(cooking.potSize(settings.potSize + activity.potCapacityBonus, sunday, settings.goodCamp) * activity.potSizeMultiplier)
      if (Object.values(bag).some(amount => amount >= 1)) {
        const crit = cooking.cook(sunday, activity.cookingCritBonus, activity.cookingCritMultiplier)
        const cooked = cookMeals(bag, settings, 1, sunday, { minute: t, pot, multiplier: crit.multiplier * activity.cookingEnergyMultiplier })
        meals.push({ ...cooked.meals[0]!, minute: t, critChance: crit.chance, potSize: pot })
        for (const name of Object.keys(bag)) bag[name] = cooked.remain[name] ?? 0
        for (const m of members) {
          const recovered = Math.min(timeline_simulateTeam_ruleParameters.energyCap, m.energy + mealRecover(m.energy, activity.mealRecoveryBonus, activity.mealRecoveryMultiplier))
          if (recovered > m.energy) m.lastDecay = t
          m.energy = recovered
        }
      } else meals.push({ name: '无可用食材', recipeId: null, mix: true, potUsed: 0, energy: 0, minute: t, potSize: pot, critChance: 0 })
    }
    // Skip only empty minutes. Fractional helps still settle before the next integer tick.
    let nextTick = t + energyDecayMinutes - t % energyDecayMinutes
    for (const boundary of dailyBoundaries) {
      nextTick = Math.min(nextTick, t - clock + boundary + (boundary <= clock ? 1440 : 0))
    }
    for (const m of members) {
      nextTick = Math.min(nextTick, Math.ceil(m.next))
      if (opts.fixedEnergy == null) nextTick = Math.min(nextTick, Math.floor(m.lastDecay + energyDecayMinutes))
    }
    for (const q of extraQueue) nextTick = Math.min(nextTick, Math.ceil(q.minute))
    t = Math.max(t + 1, nextTick)
  }

  completeHelps(endMin, false)
  for (const m of members) {
    if (opts.training && asleepAt(endMin - 1)) {
      resetSkillModelState(m, 'sleepResearch')
      resetSkillModelState(m, 'sleepStart')
      collect(m, endMin)
    }
    // A pending grant alone does not create a new collection at the horizon.
    if (m.stock > 0 && !asleepAt(endMin - 1)) collect(m, endMin - 1)
  }
  for (const q of extraQueue) {
    const target = members[q.index]
    if (target) applyHelp(target, Math.min(endMin - 1, q.minute), q.index, true)
  }
  for (const m of members) m.result.curve = m.curve
  return { members: members.map((m) => m.result), events, meals, bag: produced, remain: bag }
}

export function teamTimeline(settings: Settings, roster: BoxPokemon[]) {
  const restriction = teamRestrictionError(roster.slice(0, gameParameter(1002, timeline_teamTimeline_ruleParameters.teamSize)))
  if (restriction) throw new Error(restriction)
  const active = roster.filter((p) => !p.napping).slice(0, gameParameter(1002, timeline_teamTimeline_ruleParameters.teamSize))
  const hb = teamHelpingBonus(active, settings.helpingBonus)
  const sim = simulateTeam(settings, active, hb)
  const bag: Record<string, number> = {}
  let berryEnergy = 0
  let skillEnergy = 0
  for (const m of sim.members) {
    berryEnergy += m.berryEnergy
    skillEnergy += m.skillEnergy
    for (const [k, v] of Object.entries(m.ingredients)) addIngredient(bag, k, v)
  }
  const cooked = sim.meals
  const cookEnergy = cooked.reduce((sum, meal) => sum + meal.energy, 0)
  const out: TeamProduceResult = {
    members: sim.members,
    helpingBonus: hb,
    berryEnergy,
    skillEnergy,
    cookEnergy,
    totalEnergy: berryEnergy + skillEnergy + cookEnergy,
    bag,
    meals: cooked,
    events: sim.events,
  }
  return out
}
