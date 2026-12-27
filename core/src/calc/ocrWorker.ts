import { OCR_SOURCE_ERROR } from './ocrResources'
import { createScreenshotImporter, type ImportProgress, type ScreenshotDiagnostic } from './ocrImportCore'
import type { OcrSessions, PixelImage } from './ocrPipeline'
import type { BoxPokemon } from '../types'
import { importIngredientBag, type BagImportOptions, type BagImportResult } from './ocrIngredientBag'

export interface ImportAssets { ingredients: Record<number, string>; portraits: Record<number, string>; shiny: Record<number, string> }
export type ImportResult = ReturnType<typeof import('./ocrBox').planImports>
type BoxRequest = { type: 'start'; files: Array<File | string>; existing: BoxPokemon[]; assets: ImportAssets; panelRpc?: boolean }
type BagRequest = { type: 'start-bag'; files: Array<File | string>; options: BagImportOptions }
type Request = BoxRequest | BagRequest
type Rpc = { type: 'rpc'; id: number; method: string; args: unknown[] }
type Reply = { type: 'reply'; id: number; value?: unknown; error?: string }
type Message = Request | Rpc | Reply | { type: 'progress'; progress: ImportProgress }
  | { type: 'diagnostic'; diagnostic: ScreenshotDiagnostic }
  | { type: 'result'; result: ImportResult } | { type: 'bag-result'; result: BagImportResult } | { type: 'error'; message: string }
interface WireImage { width: number; height: number; data: ArrayBuffer }
interface WireTensor { dims: readonly number[]; data: ArrayBuffer }
const panelChunkBytes = 960 * 1024
export interface ImportPort { postMessage(message: Message): void }

/** Pure CPU work runs here. WeChat's native inference and image APIs are bridged via RPC. */
export function installImportWorker(port: ImportPort, listen: (handler: (message: Message) => void) => void, localOcr?: () => Promise<OcrSessions>) {
  let nextId = 0, started = false
  const pending = new Map<number, { resolve(value: unknown): void; reject(error: Error): void }>()
  function rpc<T>(method: string, ...args: unknown[]): Promise<T> {
    return new Promise((resolve, reject) => {
      const id = ++nextId
      pending.set(id, { resolve: value => resolve(value as T), reject })
      port.postMessage({ type: 'rpc', id, method, args })
    })
  }
  listen(message => {
    if (message.type === 'reply') {
      const request = pending.get(message.id)
      pending.delete(message.id)
      if (message.error) request?.reject(new Error(message.error))
      else request?.resolve(message.value)
    } else if ((message.type === 'start' || message.type === 'start-bag') && !started) {
      started = true
      const fileToImage = async (file: File | string) => {
        const image = await rpc<WireImage>('file', file)
        return { width: image.width, height: image.height, data: new Uint8ClampedArray(image.data) }
      }
      const loadUrl = async (url: string) => {
        const image = await rpc<WireImage | null>('image', url)
        return image ? { width: image.width, height: image.height, data: new Uint8ClampedArray(image.data) } : null
      }
      const loadOcr = localOcr ?? (async () => {
        const dict = await rpc<string[]>('models')
        const model = (name: 'det' | 'rec') => ({ async run(data: Float32Array, dims: number[]) {
          const result = await rpc<WireTensor>('run', name, data.buffer, dims)
          return { ...result, data: new Float32Array(result.data) }
        } })
        return { dict, det: model('det'), rec: model('rec') }
      })
      const progress = (progress: ImportProgress) => port.postMessage({ type: 'progress', progress })
      const failed = (error: unknown) => port.postMessage({ type: 'error', message: error instanceof Error ? error.message : '截图识别失败' })
      if (message.type === 'start-bag') {
        void importIngredientBag(message.files, message.options, fileToImage, loadOcr, progress, loadUrl)
          .then(result => port.postMessage({ type: 'bag-result', result })).catch(failed)
        return
      }
      const importer = createScreenshotImporter({
        fileToImage,
        ...(message.panelRpc ? {
          async fileToPanels(file: File | string) {
            const sizes = await rpc<Array<Pick<PixelImage, 'width' | 'height'>>>('open-panels', file)
            return {
              count: sizes.length,
              async read(index: number) {
                const panel = sizes[index]!
                const data = new Uint8ClampedArray(panel.width * panel.height * 4)
                for (let offset = 0; offset < data.length; offset += panelChunkBytes) {
                  const bytes = new Uint8ClampedArray(await rpc<ArrayBuffer>('panel-bytes', index, offset))
                  if (bytes.length !== Math.min(panelChunkBytes, data.length - offset)) throw new Error('截图像素数据不完整')
                  data.set(bytes, offset)
                }
                return { ...panel, data }
              },
            }
          },
          diagnostic: (diagnostic: ScreenshotDiagnostic) => port.postMessage({ type: 'diagnostic', diagnostic }),
        } : {}),
        loadUrl,
        ingredientImageUrl: id => message.assets.ingredients[id] ?? '',
        pokemonPortraitUrl: id => message.assets.portraits[id] ?? '',
        pokemonShinyPortraitUrl: id => message.assets.shiny[id] ?? '',
        loadOcr,
      })
      void importer.importScreenshotFiles(message.files, message.existing, progress)
        .then(result => port.postMessage({ type: 'result', result })).catch(failed)
    }
  })
}

export interface ImportWorker extends ImportPort {
  onmessage: ((event: { data: Message }) => void) | null
  onerror: (() => void) | null
  terminate(): void
}
export interface ImportHost {
  fileToImage(file: File | string): Promise<PixelImage>
  fileToPanels?(file: File | string): Promise<PixelImage[]>
  loadUrl(url: string): Promise<PixelImage | null>
  loadOcr?(): Promise<OcrSessions>
  diagnostic?(value: ScreenshotDiagnostic): void
}
export function runImportWorker(worker: ImportWorker, files: Array<File | string>, existing: BoxPokemon[], assets: ImportAssets,
  host: ImportHost, progress: (value: ImportProgress) => void): Promise<ImportResult> {
  if (!Object.values(assets.ingredients).every(Boolean) || !Object.values(assets.portraits).some(Boolean)) {
    return Promise.reject(new Error(OCR_SOURCE_ERROR))
  }
  return runScreenshotWorker(worker, { type: 'start', files, existing, assets, ...(host.fileToPanels ? { panelRpc: true } : {}) }, host, progress)
}

export function runBagImportWorker(worker: ImportWorker, files: Array<File | string>, options: BagImportOptions,
  host: ImportHost, progress: (value: ImportProgress) => void): Promise<BagImportResult> {
  if (options.ingredients.some(item => !item.imageUrl)) return Promise.reject(new Error(OCR_SOURCE_ERROR))
  return runScreenshotWorker(worker, { type: 'start-bag', files, options }, host, progress)
}

function runScreenshotWorker(worker: ImportWorker, request: BoxRequest, host: ImportHost, progress: (value: ImportProgress) => void): Promise<ImportResult>
function runScreenshotWorker(worker: ImportWorker, request: BagRequest, host: ImportHost, progress: (value: ImportProgress) => void): Promise<BagImportResult>
function runScreenshotWorker(worker: ImportWorker, request: Request, host: ImportHost, progress: (value: ImportProgress) => void): Promise<ImportResult | BagImportResult> {
  return new Promise((resolve, reject) => {
    let finished = false
    let panels: PixelImage[] = []
    const finish = (error?: Error, result?: ImportResult | BagImportResult) => {
      if (finished) return
      finished = true
      panels = []
      clearTimeout(timer)
      worker.onmessage = null; worker.onerror = null
      try { worker.terminate() } catch { /* Termination may already have been performed by the platform. */ }
      if (error) reject(error)
      else resolve(result!)
    }
    // A killed or stalled worker must not leave navigation locked indefinitely.
    let timer = setTimeout(() => finish(new Error('截图识别没有响应，请重试')), 120_000)
    const heartbeat = () => { clearTimeout(timer); timer = setTimeout(() => finish(new Error('截图识别没有响应，请重试')), 120_000) }
    worker.onerror = () => finish(new Error('截图识别线程中断，请重试'))
    worker.onmessage = ({ data }) => {
      if (finished) return
      heartbeat()
      if (data.type === 'progress') progress(data.progress)
      else if (data.type === 'diagnostic') host.diagnostic?.(data.diagnostic)
      else if (data.type === 'result' && request.type === 'start') finish(undefined, data.result)
      else if (data.type === 'bag-result' && request.type === 'start-bag') finish(undefined, data.result)
      else if (data.type === 'error') finish(new Error(data.message))
      else if (data.type === 'rpc') {
        const request = data
        const imagePayload = (image: PixelImage | null): WireImage | null => image ? {
          width: image.width, height: image.height, data: new Uint8ClampedArray(image.data).buffer,
        } : null
        const execute = async () => {
          if (request.method === 'file') return imagePayload(await host.fileToImage(request.args[0] as File | string))
          if (request.method === 'open-panels' && host.fileToPanels) {
            panels = []
            const decoded = await host.fileToPanels(request.args[0] as File | string)
            if (!finished) panels = decoded
            return decoded.map(({ width, height }) => ({ width, height }))
          }
          if (request.method === 'panel-bytes') {
            const panel = panels[request.args[0] as number]
            if (!panel) throw new Error('截图栏位不存在')
            const offset = request.args[1] as number
            const bytes = panel.data.slice(offset, offset + panelChunkBytes).buffer
            if (request.args[0] === panels.length - 1 && offset + bytes.byteLength === panel.data.length) panels = []
            return bytes
          }
          if (request.method === 'image') {
            // Abort before either importer can treat missing templates as unreadable screenshots.
            const image = await host.loadUrl(request.args[0] as string).catch(() => null)
            if (!image) finish(new Error(OCR_SOURCE_ERROR))
            return imagePayload(image)
          }
          const sessions = await host.loadOcr!()
          if (request.method === 'models') return sessions.dict
          if (request.method === 'run') {
            const result = await sessions[request.args[0] as 'det' | 'rec'].run(new Float32Array(request.args[1] as ArrayBuffer), request.args[2] as number[])
            return { dims: result.dims, data: new Float32Array(result.data).buffer }
          }
          throw new Error('未知识别请求')
        }
        void execute().then(value => {
          if (!finished) worker.postMessage({ type: 'reply', id: request.id, value })
        }).catch(error => {
          if (error instanceof Error && error.message === OCR_SOURCE_ERROR) { finish(error); return }
          if (!finished) {
            try { worker.postMessage({ type: 'reply', id: request.id, error: error instanceof Error ? error.message : '读取失败' }) }
            catch { finish(new Error('截图识别线程中断，请重试')) }
          }
        })
      }
    }
    try {
      worker.postMessage(request.type === 'start' ? { ...request, existing: JSON.parse(JSON.stringify(request.existing)) } : request)
    } catch (error) { finish(error instanceof Error ? error : new Error('无法启动截图识别')) }
  })
}
