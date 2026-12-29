import { i18nPack, type I18nPack } from './i18nRuntime'
import { ingredientTraditionalFallback } from '../generated/ui/ingredientTraditionalFallback'

type Catalog = NonNullable<Parameters<I18nPack['translate']>[0]>

// Only OCR's traditional ingredient aliases use this facade. The interface
// continues through the full native i18n subpackage, never this fallback map.
export function readCatalog(meta: unknown): Catalog | undefined {
  if (!meta || typeof meta !== 'object' || !('i18n' in meta)) return
  const i18n = (meta as { i18n?: Catalog }).i18n
  return i18n?.schemaVersion === 1 ? i18n : undefined
}

export function translate(data: Catalog | undefined, language: 'zh-TW', key: string): string {
  const pack = i18nPack()
  if (pack) return pack.translate(data, language, key)
  if (language !== 'zh-TW') throw new Error('OCR ingredient lookup requires traditional Chinese')
  const aliases = data?.aliases
  const alias = aliases && Object.hasOwn(aliases, key) ? aliases[key] : undefined
  const source = typeof alias === 'string' ? alias : key
  const messages = data?.locales?.[language]?.messages
  const catalogKey = /^(?:活动标题|活动礼包)#/
  if (catalogKey.test(source) && !catalogKey.test(key)) {
    const via = messages?.[source]
    return typeof via === 'string' && via.trim() ? via : key
  }
  const lookup = source.includes('\n') ? source.replace(/\s+/g, ' ').trim() : source
  const entry = messages && Object.hasOwn(messages, lookup) ? messages[lookup] : undefined
  return typeof entry === 'string' && entry.trim() ? entry : (Object.hasOwn(ingredientTraditionalFallback, lookup) ? ingredientTraditionalFallback[lookup]! : source)
}
