export type IslandId =
  | 'greengrass'
  | 'cyan'
  | 'taupe'
  | 'snowdrop'
  | 'lapis'
  | 'powerplant'
  | 'canyon'
  | 'greenex'
  | 'cyanex'

export type SleepType = '淺淺入夢' | '安然入睡' | '深深入眠' | '没有特征'
export type MealCategory = 'curry' | 'salad' | 'dessert'
export type MealCategorySelection = 'all' | MealCategory
export type Period = 'day' | 'week'
export type Specialty = '树果型' | '食材型' | '技能型' | '全部'

export type NatureStat = 'help' | 'energy' | 'ingredient' | 'skill' | 'exp'

export interface Settings {
  activity?: import('./calc/activities').ActivitySelection
  island: IslandId
  berries: string[]
  areaBonus: number
  islandBonuses?: Partial<Record<IslandId, number>>
  exBuff?: boolean
  exDebuff?: boolean
  exWeeklyBonus?: 'none' | 'berries' | 'ingredients' | 'skills'
  sleepStart: string
  sleepEnd: string
  sleepScore: number
  meals: boolean
  incense: boolean
  dailySkillHeal: number
  goodCamp: boolean
  helpingBonus: number
  mealCategory: MealCategorySelection
  potSize: number
  period: Period
  eventMult: number
  sleepEventMix: import('./calc/sleepRules').EventMix
  defaultRecipeLevel?: number
  recruitmentWishLimit?: number
  recipeLevels: Record<string, number>
  unresolvedRecipeLevels?: Record<string, number>
  whistleHelps: number
  shinyUp: boolean
  sundayPot: boolean
}

export type IngredientSlots = [number | null, number | null, number | null]
export type OcrMissingField = 'level' | 'nature' | 'skillLevel' | 'ingredient0' | 'ingredient1' | 'ingredient2'
  | 'subskill0' | 'subskill1' | 'subskill2' | 'subskill3' | 'subskill4'

export interface BoxPokemon {
  uid: string
  pokeId: number
  level: number
  nature: string
  /** 已使用净白薄荷：保留原性格文字，计算时取消全部性格加减成。 */
  natureMinted?: boolean
  subskills: string[]
  ingredientSlots: IngredientSlots
  skillLevel: number
  /** 梦幻十项全能当前习得技能 ID；缺省为挥指。 */
  mewSkill?: number
  /** 空字符串表示用宝可梦中文名。 */
  name: string
  napping: boolean
  shiny?: boolean
  tune?: MemberTune
  /** OCR 未识别、尚待用户确认的字段；与占位默认值分开保存。 */
  ocrMissing?: OcrMissingField[]
}

export type CarryMode = 'preset' | 'normal' | 'full' | 'unlimited'

export interface MemberTune {
  evolutions: number
  goldSeeds: number
  silverSeeds: number
  /** 新规划的银种子升级记录；旧存档只有次数，不反推历史升级。 */
  silverSeedHistory?: { index: number, from: string, to: string }[]
  sleepHours: number
  carryMode: CarryMode
  exp: number
  ribbonHours: number
}

export interface MemberTune {
  evolutions: number
  goldSeeds: number
  silverSeeds: number
  sleepHours: number
  carryMode: CarryMode
  exp: number
  ribbonHours: number
}

export interface ProduceInput {
  /** 独立产量榜的帮手支援分母；未传时沿用实际队伍人数。 */
  supportTeamSize?: number
  pokeId: number
  level: number
  nature: string
  natureMinted?: boolean
  subskills: string[]
  ingredientSlots: IngredientSlots
  skillLevel: number
  /** 梦幻十项全能当前习得技能 ID；缺省为挥指。 */
  mewSkill?: number
  /** 预设跟随营地票，一般不用票，全时满包，持有无上限。 */
  carryMode?: CarryMode
  /** 覆盖起床活力。不填则用睡眠分数。 */
  wakeEnergy?: number
  /** 一起睡觉的累计小时，用来算睡饱饱勋章。 */
  ribbonHours?: number
  /** 时间记录里显示的个体名称。不填则用宝可梦名。 */
  displayName?: string
}

export interface EnergyPoint {
  minute: number
  energy: number
  multiplier: number
  asleep: boolean
}

export interface ProduceResult {
  /** 已包含在 berries 中的个人技能树果（含技能额外帮忙）。 */
  skillBerries?: number
  /** 技能直接获取及额外帮忙获取的食材，包含在总产物中。 */
  skillIngredients?: Record<string, number>
  /** 梦幻／挥指单只模拟：总分计实际料理，技能食材与剩余食材单列。 */
  cooking?: { energy: number, remain: Record<string, number> }
  rewards?: { dreamShards: number, candies: number, berryJuice: number, items?: Record<number, number> }
  helps: number
  berries: number
  berryEnergy: number
  ingredients: Record<string, number>
  skillProcs: number
  skillEnergy: number
  sneaky: number
  curve: EnergyPoint[]
}

export interface CookMeal {
  recipeId: number | null
  minute?: number
  critChance?: number
  potSize?: number
  name: string
  mix: boolean
  potUsed: number
  energy: number
}

export interface TeamProduceResult {
  members: ProduceResult[]
  helpingBonus: number
  berryEnergy: number
  skillEnergy: number
  cookEnergy: number
  totalEnergy: number
  bag: Record<string, number>
  meals: CookMeal[]
  events: { minute: number, name: string, kind: string, actor: number, note: string }[]
}
