export type GuidePage = 'pokemon' | 'plan' | 'team' | 'data'

interface GuideAction { label: string; tab: string }
interface GuideSection { title: string; text: string; tab: string }
interface PageGuide {
  title: string
  intro?: string
  sections: GuideSection[]
  steps?: string[]
  note?: string
  actions: GuideAction[]
}

// Overview and page guides share the same instructions on both platforms.
const more = '点顶部「更多」展开全部栏目。选择后自动收起，当前栏目会留在顶栏。'
const box = '点「新增」录入伙伴，或点「导入」识别截图。多选时可以分批搜索，点隐藏数量查看已选伙伴。'
const dex = '点「专长」选择一个或多个专长。所有专长都能按主技能筛选。'
const wall = '点「普通」切换闪光，点睡姿卡片标记收集。普通和闪光共用收集记录。'
const encounter = '添加捕捉、刷糖或睡姿目标。点目标打开设置，点「我的遇见目标」返回列表。宽屏可直接在右侧调整。'
const sleep = '在「本次模拟」填写睡眠分数和能量。点特殊加成旁的「更多」查看其他倍率。'
const pick = '培养规划、SP 计算和面板概率都能从 Box 选伙伴。先选专长，再搜昵称。'
const meal = '在「料理规划」中选择食谱，查看 Box 个体的备料耗时，再自行组成队伍。'
const team = '在队伍详情点选槽位。点空位的「＋」添加伙伴，选中已有成员可编辑、复制或移除。'
const recipe = '点食谱查看每份食材的基础能量。筛选和排序都要点「完成」才会生效。'
const calendar = '在活动日历点开两周活动，选择周次。切换「活动加成」和「出没提升」时会保留所选周次。'
const help = '到「我的 → 重新查看引导」可重看总览。'

export const OVERVIEW_STEPS = [
  { page: 'pokemon', label: '宝可梦', title: '先把伙伴放进 Box', paragraphs: [box, dex, wall] },
  { page: 'plan', label: '规划', title: '遇见规划', paragraphs: [more, encounter, sleep, pick] },
  { page: 'team', label: '配队', title: '料理规划', paragraphs: [meal, team, '选固定或排除成员时，可以按专长和名称缩小范围。'] },
  { page: 'data', label: '资料', title: '食谱与活动日历', paragraphs: [recipe, calendar], note: help },
] as const

export const PAGE_GUIDES: Record<GuidePage, PageGuide> = {
  pokemon: {
    title: '宝可梦', intro: more,
    sections: [
      { tab: 'dex', title: '图鉴', text: dex },
      { tab: 'box', title: 'Box', text: box },
      { tab: 'wall', title: '睡姿图鉴', text: wall },
    ],
    actions: [{ label: '图鉴', tab: 'dex' }, { label: '打开 Box', tab: 'box' }, { label: '睡姿图鉴', tab: 'wall' }],
  },
  plan: {
    title: '规划', intro: more,
    sections: [
      { tab: 'encounter', title: '遇见规划', text: encounter },
      { tab: 'sleep', title: '睡眠规划', text: sleep },
      { tab: 'train', title: '从 Box 选择', text: pick },
      { tab: 'exchange', title: '活动兑换', text: '先填写当前持有量和收入设置，再查看任务与收支汇总。' },
    ],
    actions: [{ label: '遇见规划', tab: 'encounter' }, { label: '睡眠规划', tab: 'sleep' }, { label: '糖果增强', tab: 'candy' }],
  },
  team: {
    title: '配队', intro: more,
    sections: [
      { tab: 'team', title: '我的队伍', text: team },
      { tab: 'meal', title: '料理规划', text: meal },
      { tab: 'score', title: '冲分规划', text: '选固定或排除成员时，可以按专长和名称缩小范围。' },
    ],
    actions: [{ label: '我的队伍', tab: 'team' }, { label: '打开料理规划', tab: 'meal' }, { label: '冲分规划', tab: 'score' }],
  },
  data: {
    title: '资料', intro: more,
    sections: [
      { tab: 'recipe', title: '食谱', text: recipe },
      { tab: 'calendar', title: '活动日历', text: calendar },
      { tab: 'bundles', title: '活动礼包', text: '查看活动礼包内容，结合自己的需求比较选择。' },
    ],
    actions: [{ label: '查看食谱', tab: 'recipe' }, { label: '活动日历', tab: 'calendar' }, { label: '查看活动礼包', tab: 'bundles' }],
  },
}
