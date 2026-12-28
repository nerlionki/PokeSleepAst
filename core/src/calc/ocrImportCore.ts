import { OCR_SOURCE_ERROR } from './ocrResources'
import { INGREDIENTS, pokeById } from './data'
import { recognize, OcrInferenceError, type OcrSessions, type PixelImage } from './ocrPipeline'
import { avatarBox, chooseSimilar, headerTextInfo, ingredientQuantityMarks, ingredientRowMarks, matchIngredientSlot, parseCard, planImports, readCarry, readMainSkill, speciesCandidates, splitCards, type OcrWord, type SpeciesEvidence } from './ocrBox'
import { bestPortraitVariant, crop, diskCrop, ingredientIconCrop, ingredientIconOccluded, ingredientSpriteScores, matchIngredientSprite, portraitScores, resizeRgba, speciesScores, splitDetailCollage, trimOpaque } from './ocrVision'
import { ocrFold } from './text'
import { slotDrop } from './ingredients'
import { isAllRounder } from './specialty'
import type { BoxPokemon } from '../types'

export interface ImportProgress { stage: string; completed: number; total: number; percent: number }
export interface ScreenshotPanels { count: number; read(index: number): PixelImage | Promise<PixelImage> }
export interface ScreenshotDiagnostic { reason: 'read' | 'card' | 'portrait'; file: number; panel?: number; words?: number }
export interface ScreenshotServices {
  fileToImage(file: File | string): Promise<PixelImage>
  fileToPanels?(file: File | string): Promise<ScreenshotPanels>
  diagnostic?(value: ScreenshotDiagnostic): void
  loadUrl(url: string): Promise<PixelImage | null>
  loadOcr(): Promise<OcrSessions>
  ingredientImageUrl(id: number): string
  pokemonPortraitUrl(id: number): string
  pokemonShinyPortraitUrl(id: number): string
}
export function createScreenshotImporter(services: ScreenshotServices) {
const { fileToImage, loadUrl, loadOcr, ingredientImageUrl, pokemonPortraitUrl, pokemonShinyPortraitUrl } = services
const ingredientCache = new Map<string, PixelImage | null>()

async function cachedIngredient(url: string): Promise<PixelImage | null> {
  if (!url) return null
  if (ingredientCache.has(url)) return ingredientCache.get(url) ?? null
  const image = await loadUrl(url)
  const template = image ? trimOpaque(image) : null
  ingredientCache.set(url, template)
  return template
}

async function bestIngredient(shot: PixelImage, urls: { id: number, url: string }[]): Promise<number | null> {
  const refs = []
  for (const item of urls) {
    const image = await cachedIngredient(item.url)
    if (image) refs.push({ id: item.id, image })
  }
  return matchIngredientSprite(shot, refs)
}

type PortraitTemplate = { id: number, shiny: boolean, image: PixelImage }
const portraitCache = new Map<number, PortraitTemplate[]>()

async function portraitTemplates(allowed: Set<number>): Promise<PortraitTemplate[]> {
  const templates: PortraitTemplate[] = []
  for (const id of allowed) {
    let cached = portraitCache.get(id)
    if (!cached) {
      cached = []
      const normalUrl = pokemonPortraitUrl(id)
      if (!normalUrl) throw new Error(OCR_SOURCE_ERROR)
      const normal = await loadUrl(normalUrl)
      if (normal) cached.push({ id, shiny: false, image: trimOpaque(normal) })
      const shinyUrl = isAllRounder(pokeById(id)) ? '' : pokemonShinyPortraitUrl(id)
      const shiny = shinyUrl ? await loadUrl(shinyUrl) : null
      if (shiny) cached.push({ id, shiny: true, image: trimOpaque(shiny) })
      portraitCache.set(id, cached)
    }
    templates.push(...cached)
  }
  return templates
}

async function readSpeciesEvidence(image: PixelImage, words: OcrWord[]): Promise<SpeciesEvidence> {
  const skill = readMainSkill(words)
  const marks = ingredientRowMarks(words)
  const urls = INGREDIENTS.flatMap((item) => {
    const url = ingredientImageUrl(item.id)
    return url ? [{ id: item.id, url }] : []
  })
  const present = marks.filter((mark) => mark != null)
  const gap = present.length > 1
    ? Math.abs(present[1]!.word.x - present[0]!.word.x)
    : (present[0]?.word.height ?? 24) * 7
  const refs = []
  for (const item of urls) {
    const template = await cachedIngredient(item.url)
    if (template) refs.push({ id: item.id, image: template })
  }
  const lines: Array<number[] | null> = []
  for (const [index, mark] of marks.entries()) {
    // 信息浮层可遮住第一格图标；缺少食材行标题时不把浮层头像当作食材。
    if (!mark || (index === 0 && !words.some(word => word.text.trim() === '食材'))) {
      lines.push(null)
      continue
    }
    const shot = ingredientIconCrop(image, mark.word, gap)
    if (index === 0 && ingredientIconOccluded(shot)) {
      lines.push(null)
      continue
    }
    let ranked = ingredientSpriteScores(shot, refs)
    // 数量框只剩单个数字时，小裁片可能切掉图标边缘。仅在原轮廓有歧义时
    // 复核较大的裁片；新结果必须更强且明确领先，不能合并一批弱候选。
    if (ranked[0] && ranked[1] && ranked[0].score - ranked[1].score <= 15) {
      const wider = ingredientIconCrop(image, mark.word, gap, 0.8)
      if (!ingredientIconOccluded(wider)) {
        const retry = ingredientSpriteScores(wider, refs)
        if (retry[0] && retry[1] && retry[0].score > ranked[0].score
          && retry[0].score - retry[1].score > 15) ranked = retry
      }
    }
    const top = ranked[0]
    // 灰色未解锁图标常有相近轮廓。低分不作为证据；相差 15 分内的候选交给组合/数量核对。
    lines.push(top && top.score >= 20 ? ranked.filter(row => top.score - row.score <= 15).map(row => row.id) : null)
  }
  return {
    skill, carry: readCarry(words),
    ingredients: [null, null],
    ingredientCandidates: [lines[0] ?? null, lines[1] ?? null, lines[2] ?? null],
    quantities: marks.map(mark => mark?.quantity ?? null) as [number | null, number | null, number | null],
  }
}

async function matchPortrait(image: PixelImage, words: OcrWord[], evidence: SpeciesEvidence): Promise<{ id: number, shiny: boolean } | null> {
  const allowed = new Set(speciesCandidates(evidence))
  if (!allowed.size) return null
  const box = avatarBox(words)
  if (!box) return null
  const region = crop(image, box.x, box.y, box.size, box.size)
  const shot = diskCrop(region)
  const templates = await portraitTemplates(allowed)
  const variants = portraitScores(shot, templates)
  const scores = speciesScores(variants)
  const best = scores[0]
  if (!best || best.score > 76) return null
  // 先按资料筛选，再在剩余物种内应用视觉门槛；不放宽明显不相似头像的分数上限。
  const candidates = scores.filter(row => row.score <= 76 && row.score - best.score < 18)
  const id = chooseSimilar(candidates, evidence)
  if (!id) {
    // 浅色角色可能与圆盘背景混在一起。保留原边缘复核，不放宽分数门槛，
    // 不引入原图候选以外的物种，且普通/异色判断必须与圆盘裁片一致。
    const retryVariants = portraitScores(region, templates)
    const retryScores = speciesScores(retryVariants)
    const retryBest = retryScores[0]
    if (!retryBest || retryBest.score > 76) return null
    const retryId = chooseSimilar(retryScores.filter(row => row.score <= 76
      && row.score - retryBest.score < 18 && candidates.some(candidate => candidate.id === row.id)), evidence)
    if (!retryId) return null
    const retry = bestPortraitVariant(retryVariants, retryId)
    const original = bestPortraitVariant(variants, retryId)
    return retry && original && retry.shiny === original.shiny ? { id: retryId, shiny: retry.shiny } : null
  }
  const variant = bestPortraitVariant(variants, id)
  return variant ? { id, shiny: variant.shiny } : null
}

async function refineHeader(sessions: OcrSessions, image: PixelImage, words: OcrWord[]): Promise<string | undefined> {
  const header = headerTextInfo(words)
  if (!header) return
  const region = crop(image, header.box.x, header.box.y, header.box.width, header.box.height)
  const retryWords = await recognize(sessions, resizeRgba(region, region.width * 2, region.height * 2))
  const reread = headerTextInfo(retryWords)
  let confirmedLevel = header.level
  if (header.level == null && header.label) {
    let level = reread?.level ?? null
    if (level == null) {
      // 再用紧凑窗口定位等级；裁切留白不同会改变检测框，避免把粘连的末位读进数字。
      const compact = crop(image, header.levelBox.x, header.levelBox.y, header.levelBox.width, header.levelBox.height)
      level = headerTextInfo(await recognize(sessions, resizeRgba(compact, compact.width * 2, compact.height * 2)))?.level ?? null
    }
    if (level != null) {
      header.label.text = header.label.text.replace(/^[Ll][Vv]\.?\s*\d+/, `Lv.${level}`)
      confirmedLevel = level
    }
  }
  // 昵称只能补回局部复读实际读到的漏字，不能按图鉴物种猜改昵称或覆盖原有字。
  const before = ocrFold(header.nameText)
  const originY = Math.max(0, Math.floor(header.box.y))
  const names = retryWords.filter(word => Math.abs(originY + (word.y + word.height / 2) / 2
    - (header.name.y + header.name.height / 2)) <= header.name.height)
    .map(word => word.text.replace(/^[Ll][Vv]\.?\s*\d+\s*/, '').trim()).filter(text => {
      const after = ocrFold(text)
      // 同框的昵称若被复读出数字前缀，合并后会把该前缀误当作等级尾数。
      if (header.label === header.name && /^\d/.test(after) && !/^\d/.test(before)) return false
      let index = 0
      for (const char of after) if (char === before[index]) index++
      return before.length >= 2 && after.length > before.length && after.length - before.length <= 2 && index === before.length
    })
  const distinct = [...new Set(names)]
  // 复读能分别框住等级和昵称时，保留昵称的双位数字前缀，避免再次黏到等级上。
  if (header.label === header.name && confirmedLevel != null && reread?.level === confirmedLevel && reread.label !== reread.name
    && reread.label && reread.name.x >= reread.label.x + reread.label.width - reread.label.height
    && /^\d{2}\D/.test(reread.nameText) && ocrFold(reread.nameText.slice(2)) === before) return reread.nameText
  if (before === '布' && reread?.level === confirmedLevel && reread.nameText === '布摄') return reread.nameText
  if (distinct.length === 1) {
    header.name.text = header.name.text.replace(header.nameText, distinct[0]!)
  }
}

async function matchSlotLines(image: PixelImage, words: OcrWord[], pokeId: number,
  match: (shot: PixelImage, ids: number[]) => Promise<number | null> = (shot, ids) => bestIngredient(shot, ids.map((id) => ({ id, url: ingredientImageUrl(id) }))),
  evidence?: SpeciesEvidence,
): Promise<[number | null, number | null]> {
  const marks = ingredientQuantityMarks(words)
  const poke = pokeById(pokeId)
  if (!poke) return [null, null]
  const present = marks.filter((mark) => mark != null)
  const gap = present.length > 1
    ? Math.abs(present[1]!.word.x - present[0]!.word.x)
    : (present[0]?.word.height ?? 24) * 7
  const lines: Array<number | null> = []
  for (const [offset, mark] of marks.entries()) {
    const slot = (offset + 1) as 1 | 2
    if (!mark) {
      lines.push(null)
      continue
    }
    const allowed = poke.ingredients.length > 3
      ? poke.ingredients.map((_, index) => index)
      : poke.ingredients.map((_, index) => index).filter((index) => slot === 1 ? index <= 1 : index <= 2)
    const byQuantity = mark.quantity == null
      ? []
      : allowed.filter((index) => slotDrop(poke.ingredients, slot, index)?.amount === mark.quantity)
    const candidates = byQuantity.length ? byQuantity : allowed
    if (candidates.length === 1) {
      lines.push(candidates[0]!)
      continue
    }
    // 数量相同且图标容易混淆时，用另一格独立识别出的同种食材和数量交叉核对。
    const recognized = evidence?.ingredientCandidates?.[slot]
    if (byQuantity.length > 1 && recognized?.length === 1) {
      const matching = byQuantity.filter(index => poke.ingredients[index]!.id === recognized[0])
      const repeated = evidence?.ingredientCandidates?.some((ids, otherSlot) => {
        const quantity = evidence.quantities?.[otherSlot]
        if (otherSlot === slot || ids?.length !== 1 || ids[0] !== recognized[0] || quantity == null) return false
        return poke.ingredients.some((_, index) => {
          const drop = slotDrop(poke.ingredients, otherSlot, index)
          return drop != null && drop.id === recognized[0] && drop.amount === quantity
        })
      })
      if (matching.length === 1 && repeated) {
        lines.push(matching[0]!)
        continue
      }
    }
    const shot = ingredientIconCrop(image, mark.word, gap)
    const unique = [...new Set(candidates.map((index) => poke.ingredients[index]!.id))]
    const ingredientId = await match(shot, unique)
    lines.push(
      matchIngredientSlot(pokeId, slot, ingredientId, mark.quantity)
      ?? matchIngredientSlot(pokeId, slot, null, mark.quantity),
    )
  }
  return [lines[0] ?? null, lines[1] ?? null]
}

async function importScreenshotFiles(files: Array<File | string>, existing: BoxPokemon[], progress: (value: ImportProgress) => void = () => {}) {
  let completed = 0
  const report = (stage: string, fraction = 0) => progress({ stage, completed, total: files.length, percent: Math.round(5 + 90 * (completed + fraction) / Math.max(1, files.length)) })
  progress({ stage: '加载识别模型', completed: 0, total: files.length, percent: 0 })
  const sessions = await loadOcr()
  report('模型已就绪')
  const cards: Array<Omit<BoxPokemon, 'uid'> | null> = []
  for (const file of files) {
    try {
      report('读取截图')
      const source = services.fileToPanels ? await services.fileToPanels(file) : await localPanels(file)
      for (let panel = 0; panel < source.count; panel++) {
        const image = await source.read(panel)
        const reportPanel = (stage: string, fraction: number) => report(stage, (panel + fraction) / source.count)
        reportPanel('识别文字', 0.15)
        const words = await recognize(sessions, image, (stage, fraction) => reportPanel(stage, 0.15 + 0.5 * fraction))
        reportPanel('匹配头像与食材', 0.65)
        const groups = splitCards(words)
        if (!groups.length) {
          services.diagnostic?.({ reason: 'card', file: completed + 1, panel: panel + 1, words: words.length })
          cards.push(null)
          continue
        }
        for (const group of groups) {
          const refinedName = await refineHeader(sessions, image, group)
          const evidence = await readSpeciesEvidence(image, group)
          const portrait = await matchPortrait(image, group, evidence)
          if (!portrait) {
            services.diagnostic?.({ reason: 'portrait', file: completed + 1, panel: panel + 1, words: group.length })
            cards.push(null)
            continue
          }
          const slotLines = await matchSlotLines(image, group, portrait.id, undefined, evidence)
          cards.push(parseCard(group, { portraitId: portrait.id, shiny: portrait.shiny, slotLines, refinedName, characters: new Set(sessions.dict) }))
        }
      }
    }
    catch (error) {
      // 推理引擎故障应结束任务并释放界面，不能伪装成图片未识别后继续复用坏会话。
      if (error instanceof OcrInferenceError || (error instanceof Error && error.message === OCR_SOURCE_ERROR)) throw error
      services.diagnostic?.({ reason: 'read', file: completed + 1 })
      cards.push(null)
    }
    finally { completed++; report('截图处理完成') }
  }
  progress({ stage: '检查重复个体', completed, total: files.length, percent: 97 })
  const result = planImports(existing, cards)
  progress({ stage: '识别完成', completed, total: files.length, percent: 100 })
  return result
}

async function localPanels(file: File | string): Promise<ScreenshotPanels> {
  const images = splitDetailCollage(await fileToImage(file))
  return { count: images.length, read: index => images[index]! }
}

return { matchSlotLines, importScreenshotFiles }
}
