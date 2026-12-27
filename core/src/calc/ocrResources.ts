import { activeSnapshot } from '../resources/runtime'

export const OCR_SOURCE_ERROR = '暂时无法识别，请小红书联系godevil'

export function requireOcrSource(kind: 'box' | 'bag') {
  // A restored, verified resource snapshot is as usable as a fresh download.
  const assets = activeSnapshot()?.manifest.assets
  const keys = Object.keys(assets ?? {})
  const ingredients = keys.some(key => /^images\/ingredient\/[1-9]\d*\.webp$/.test(key))
  const portraits = keys.some(key => /^images\/pokemon\/portrait\/\d+\.webp$/.test(key))
  if (!ingredients || (kind === 'box' && !portraits)) {
    throw new Error(OCR_SOURCE_ERROR)
  }
}
