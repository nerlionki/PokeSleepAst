import type { PixelImage } from '../../../core/src/calc/ocrVision'
import { imageAsset, verifiedImage } from '../../../core/src/resources/imagePolicy'
import { resourceContext } from '../../../core/src/resources/runtime'
export async function fileToImage(file: File | string): Promise<PixelImage> {
  const bitmap = await createImageBitmap(file as File)
  const canvas = document.createElement('canvas')
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('canvas')
  ctx.drawImage(bitmap, 0, 0)
  const image = ctx.getImageData(0, 0, bitmap.width, bitmap.height)
  bitmap.close()
  return image
}

// Only decode bytes matching the current manifest. Cache storage is optional in WebViews.
export async function loadUrl(url: string): Promise<PixelImage | null> {
  const item = imageAsset(url)
  if (!item) return null
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 5000)
  try {
    const cache = await globalThis.caches?.open('sleepast-ocr-' + resourceContext()).catch(() => undefined)
    const stored = await cache?.match(url).catch(() => undefined)
    let bytes = await stored?.arrayBuffer().catch(() => undefined)
    if (!bytes || !verifiedImage(item, new Uint8Array(bytes))) {
      const res = await fetch(url, { signal: controller.signal, cache: 'no-store' })
      if (!res.ok) return null
      bytes = await res.arrayBuffer()
      if (!verifiedImage(item, new Uint8Array(bytes))) return null
      await cache?.put(url, new Response(bytes)).catch(() => {})
    }
    return await fileToImage(new File([bytes], 'template.webp', { type: 'image/webp' }))
  } catch { return null }
  finally { clearTimeout(timer) }
}
