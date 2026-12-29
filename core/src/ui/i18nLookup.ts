import { v6UiMessages } from './v6UiMessages'
import { planningV3Messages } from './planningV3Messages'
import { miniProgramUpdateMessages } from './miniProgramUpdateMessages'
import { itemMessages } from './itemMessages'
import { encounterMessages } from './encounterMessages'
import { scorePlanMessages } from './scorePlanMessages'
import { recipeCoverageMessages } from './recipeCoverageMessages'
import { mealPlanMessages } from './mealPlanMessages'
import { panelProbabilityMessages } from './panelProbabilityMessages'
import { eventExchangeMessages } from './eventExchangeMessages'
import { creditsMessages } from './creditsMessages'
import { friendshipMilesMessages } from './friendshipMilesMessages'
import { pokedexMessages } from './pokedexMessages'
import { boxPlanningMessages } from './boxPlanningMessages'

const settingsSummary = '{island} · 营地 {bonus}% · {start}–{end} / {score}分';

const candyCountError = '使用糖果需为非负整数';

const updatedLabels: Record<string, Record<string, string>> = {
  'zh-TW': { '总能量': '總能量', ...{"额外捡糖概率":"額外撿糖機率","初始习得主技能":"初始習得主技能","可习得的主技能":"可習得的主技能","技能发动判定次数":"技能發動判定次數","主技能发动率":"主技能發動機率","技能":"技能"}, "帮忙次数": "幫忙次數", "帮手照应S": "幫手照應S", "Skillful Help S": "幫手照應S", "立即让一只帮手宝可梦完成帮忙，并有机会让它额外发动一次主技能。该奖励无法叠加，会在睡眠研究或移动营地后消失。": "立即讓一隻幫手寶可夢完成幫忙，並有機會讓牠額外發動一次主技能。此獎勵無法疊加，會在睡眠研究或移動營地後消失。", "好眠日": "好眠日", "新月日": "新月日", "好眠日的睡意之力倍率随阶段变化，可在这里手动调整。": "好眠日的睡意之力倍率會隨階段變化，可在這裡手動調整。", "活动加成": "活動加成", "UP 设置": "出現率設定", "活动预设": "活動預設", "仅使用自定义加成": "僅使用自訂加成", "按日期自动选择": "依日期自動選擇", "活动阶段": "活動階段", "自定义宝可梦 UP": "自訂寶可夢出現率", "UP 档位": "提升幅度", '活动加成自定义': '自訂活動加成', [candyCountError]: "使用糖果需為非負整數", '卡蒂狗（洗翠的样子）': '卡蒂狗（洗翠的樣子）', '风速狗（洗翠的样子）': '風速狗（洗翠的樣子）', "全局食谱等级": "全域食譜等級", "单独设置食谱等级": "個別設定食譜等級", "未单独设置的食谱跟随全局食谱等级。": "未個別設定的食譜會套用全域食譜等級。", 全部料理: '全部料理', 露营券: '露營券', 跟随全局设置: '跟隨全域設定', "可以遇见全部类型的宝可梦": "可以遇見全部類型的寶可夢", 睡眠规划: '睡眠規劃', '没有匹配的活动。': '沒有匹配的活動。', [settingsSummary]: '{island} · 營地 {bonus}% · {start}–{end} / {score}分' },
  ja: { '总能量': '総エナジー', ...{"额外捡糖概率":"追加のアメ獲得確率","初始习得主技能":"初期メインスキル","可习得的主技能":"習得できるメインスキル","技能发动判定次数":"スキル発動抽選回数","主技能发动率":"メインスキル発生確率","技能":"スキル"}, "帮忙次数": "おてつだい回数", "帮手照应S": "おてつだいカバーS", "Skillful Help S": "おてつだいカバーS", "立即让一只帮手宝可梦完成帮忙，并有机会让它额外发动一次主技能。该奖励无法叠加，会在睡眠研究或移动营地后消失。": "おてつだいポケモン1匹がすぐにおてつだいを行い、追加でメインスキルを1回発動できることがあります。ボーナスは重複せず、睡眠リサーチやフィールド移動でなくなります。", "好眠日": "グッドスリープデー", "新月日": "ニュームーンデー", "好眠日的睡意之力倍率随阶段变化，可在这里手动调整。": "グッドスリープデーのねむけパワー倍率は期間によって変わります。ここで手動調整できます。", "活动加成": "イベントボーナス", "UP 设置": "出現率アップ設定", "活动预设": "イベントプリセット", "仅使用自定义加成": "カスタムボーナスのみ", "按日期自动选择": "日付に基づいて自動選択", "活动阶段": "イベント段階", "自定义宝可梦 UP": "ポケモンの出現率設定", "UP 档位": "出現率アップの段階", '活动加成自定义': 'イベントボーナスのカスタマイズ', [candyCountError]: "アメの使用数は0以上の整数で入力してください", '卡蒂狗（洗翠的样子）': 'ガーディ（ヒスイのすがた）', '风速狗（洗翠的样子）': 'ウインディ（ヒスイのすがた）', "全局食谱等级": "共通レシピレベル", "单独设置食谱等级": "レシピレベルを個別設定", "未单独设置的食谱跟随全局食谱等级。": "個別設定のないレシピには共通レベルが適用されます。", 全部料理: 'すべての料理', 露营券: 'グッドキャンプチケット', 跟随全局设置: '全体設定に従う', "可以遇见全部类型的宝可梦": "すべての睡眠タイプのポケモンに出会えます", 睡眠规划: '睡眠計画', '没有匹配的活动。': '該当するイベントはありません。', [settingsSummary]: '{island} · フィールドボーナス {bonus}% · {start}–{end} / {score}点' },
  en: { '总能量': 'Total Strength', ...{"额外捡糖概率":"Extra candy chance","初始习得主技能":"Initial Main Skill","可习得的主技能":"Learnable Main Skills","技能发动判定次数":"Skill activation rolls","主技能发动率":"Main skill chance","技能":"Skills"}, "帮忙次数": "Helps", "帮手照应S": "Skillful Help S", "Skillful Help S": "Skillful Help S", "立即让一只帮手宝可梦完成帮忙，并有机会让它额外发动一次主技能。该奖励无法叠加，会在睡眠研究或移动营地后消失。": "One helper Pokémon immediately provides help and may gain one extra main skill activation. The bonus does not stack and is cleared by sleep research or moving to another site.", "好眠日": "Good Sleep Day", "新月日": "New Moon Day", "好眠日的睡意之力倍率随阶段变化，可在这里手动调整。": "The Good Sleep Day Drowsy Power multiplier varies by phase. Adjust it here if needed.", "活动加成": "Event Bonuses", "UP 设置": "Encounter Boosts", "活动预设": "Event preset", "仅使用自定义加成": "Custom bonuses only", "按日期自动选择": "Select automatically by date", "活动阶段": "Event phase", "自定义宝可梦 UP": "Custom Pokémon encounter boosts", "UP 档位": "Boost tier", '活动加成自定义': 'Custom event bonuses', [candyCountError]: "Enter a nonnegative whole number of candies", '卡蒂狗（洗翠的样子）': 'Growlithe (Hisuian Form)', '风速狗（洗翠的样子）': 'Arcanine (Hisuian Form)', "全局食谱等级": "Default recipe level", "单独设置食谱等级": "Set individual recipe levels", "未单独设置的食谱跟随全局食谱等级。": "Recipes without an individual level use the default.", 全部料理: 'All dishes', 露营券: 'Good Camp Ticket', 跟随全局设置: 'Use global setting', "可以遇见全部类型的宝可梦": "Pokémon of all sleep types can appear", 睡眠规划: 'Sleep Planner', '没有匹配的活动。': 'No matching events.', [settingsSummary]: '{island} · Area bonus {bonus}% · {start}–{end} / {score} pts' },
};

// Pure catalog lookup. The WeChat build loads this file from its own subpackage.
export type Catalog = {
  schemaVersion?: number;
  aliases?: Record<string, string>;
  locales?: Record<string, { messages?: Record<string, unknown> }>;
};

export function readCatalog(meta: unknown): Catalog | undefined {
  if (!meta || typeof meta !== 'object' || !('i18n' in meta)) return;
  const i18n = (meta as { i18n?: Catalog }).i18n;
  return i18n?.schemaVersion === 1 ? i18n : undefined;
}

type Values = Readonly<Record<string, string | number>>;

export function hasInterfaceTranslations(
  data: Catalog | undefined,
  next: string
): boolean {
  if (next === 'zh-CN') return true;
  const label = data?.locales?.[next]?.messages?.['界面语言'];
  return typeof label === 'string' && !!label.trim();
}

const catalogKey = /^(?:活动标题|活动礼包)#/;

export function fill(result: string, values?: Values): string {
  return values
    ? result.replace(/\{(\w+)\}/g, (token, name: string) =>
        Object.hasOwn(values, name) ? String(values[name]) : token
      )
    : result;
}

export function translate(
  data: Catalog | undefined,
  language: string,
  key = '',
  values?: Values,
  scope?: string
): string {
  const aliases = data?.aliases;
  const alias =
    aliases && Object.hasOwn(aliases, key) ? aliases[key] : undefined;
  let source = typeof alias === 'string' ? alias : key;
  const messages =
    language !== 'zh-CN' ? data?.locales?.[language]?.messages : undefined;
  // A display string can alias back to 活动标题#… / 活动礼包#…. Follow that only when
  // the locale actually has a translation; otherwise the raw key would replace the text.
  if (catalogKey.test(source) && !catalogKey.test(key)) {
    const via = messages?.[source];
    return fill(typeof via === 'string' && via.trim() ? via : key, values);
  }
  const lookup = source.includes('\n')
    ? source.replace(/\s+/g, ' ').trim()
    : source;
  const scopedKey = scope ? lookup + '#' + scope : lookup;
  const entry =
    messages && Object.hasOwn(messages, scopedKey)
      ? messages[scopedKey]
      : messages && Object.hasOwn(messages, lookup)
        ? messages[lookup]
        : undefined;
  const result = typeof entry === 'string' && entry.trim()
    ? entry
    : planningV3Messages[language]?.[lookup] ?? miniProgramUpdateMessages[language]?.[lookup] ?? updatedLabels[language]?.[lookup] ?? encounterMessages[language]?.[lookup] ?? itemMessages[language]?.[lookup] ?? scorePlanMessages[language]?.[lookup] ?? recipeCoverageMessages[language]?.[lookup] ?? mealPlanMessages[language]?.[lookup] ?? panelProbabilityMessages[language]?.[lookup] ?? eventExchangeMessages[language]?.[lookup] ?? creditsMessages[language]?.[lookup] ?? friendshipMilesMessages[language]?.[lookup] ?? pokedexMessages[language]?.[lookup] ?? boxPlanningMessages[language]?.[lookup] ?? v6UiMessages[language]?.[lookup] ?? source;
  return fill(result, values);
}
