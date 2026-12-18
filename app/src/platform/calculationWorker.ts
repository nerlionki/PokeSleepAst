import { idleEngines } from '../../../core/src/resources/idleEngines'
import { workerReady, resourceRevision, postResourceTask, withResources } from '../../../core/src/resources/runtime'
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { recordAppLog } from './appLogs'
export interface CalculationWorker<Request, Message> {
  onmessage: ((event: { data: Message }) => void) | null
  onerror: ((error?: unknown) => void) | null
  postMessage(request: Request): void
  terminate(): void
}
interface NativeMessage { id: string, sequence: number, message: unknown }
// CalculationService adds this prefix only for native execution failures.
// Errors returned by the calculation itself must remain visible to the caller.
function nativeExecutionFailed(message: unknown): boolean {
  if (!message || typeof message !== 'object') return false
  const error = message as { type?: unknown, message?: unknown }
  return error.type === 'error' && typeof error.message === 'string' && error.message.startsWith('后台计算失败：')
}
interface BackgroundCalculationPlugin {
  start(options: { id: string, kind: 'baby' | 'sleep' | 'score', request: unknown }): Promise<{ cachedRevision?: string, missingSnapshot?: boolean } | undefined>
  cancel(options: { id: string }): Promise<void>
  status(options: { id: string }): Promise<NativeMessage | { id: string }>
  addListener(event: 'calculationMessage', listener: (event: NativeMessage) => void): Promise<PluginListenerHandle>
}
const native = registerPlugin<BackgroundCalculationPlugin>('BackgroundCalculation')
// Only omit a snapshot explicitly acknowledged by the native plugin.
let nativeRevision: string | undefined
async function startNative(id: string, kind: 'baby' | 'sleep' | 'score', request: unknown, cancelled: () => boolean) {
  const full = withResources(request)
  const { __sleepastResources: snapshot, ...light } = full
  const revision = full.__sleepastRevision
  const reuse = !!snapshot && !!revision && nativeRevision === revision
  let reply = await native.start({ id, kind, request: reuse ? light : full })
  if (reuse && reply?.missingSnapshot) {
    nativeRevision = undefined
    if (cancelled()) return
    reply = await native.start({ id, kind, request: full })
  }
  if (reply?.missingSnapshot) throw new Error('Resource revision mismatch')
  nativeRevision = snapshot && reply?.cachedRevision === revision ? revision : undefined
}
const idle = idleEngines<Worker>(2, 30000, worker => worker.terminate())
if (typeof window !== 'undefined') window.addEventListener('pagehide', idle.clear)
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => {
  if (document.hidden) idle.clear()
})
function checkout(kind: string, factory: () => Worker) {
  const worker = idle.take(kind, resourceRevision())
  return worker ? { worker, ready: true } : { worker: factory(), ready: false }
}
function park(kind: string, worker: Worker, revision: string) {
  if (typeof document !== 'undefined' && document.hidden) { worker.terminate(); return }
  const expire = () => idle.drop(kind, worker)
  worker.onmessage = expire
  worker.onerror = expire
  worker.onmessageerror = expire
  idle.park(kind, revision, worker)
}
export function createCalculationWorker<Request, Message>(kind: 'baby' | 'sleep' | 'score', browserWorker: () => Worker, onFallback: (notice: string) => void = () => {}, engineName: string = kind): CalculationWorker<Request, Message> {
  const logMessage = (message: unknown, backend: string) => {
    if (message && typeof message === 'object' && 'type' in message && message.type === 'error') recordAppLog('calculation.result', message, { kind, backend })
  }
  if (Capacitor.getPlatform() !== 'android') {
    const revision = resourceRevision()
    // Split sleep and baby share a native entry but have separate web engines.
    const key = engineName
    const lease = key ? checkout(key, browserWorker) : { worker: browserWorker(), ready: false }
    const worker = lease.worker
    let done = false, closed = false
    const adapter: CalculationWorker<Request, Message> = { onmessage: null, onerror: null,
      postMessage(request) {
        if (closed) return
        done = false
        postResourceTask(worker, request, message => worker.postMessage(message))
      },
      terminate() {
        if (closed) return
        closed = true
        if (key && lease.ready && done && revision === resourceRevision()) park(key, worker, revision)
        else worker.terminate()
      },
    }
    worker.onmessage = event => {
      if (closed) return
      try { if (workerReady(worker, event.data)) { lease.ready = true; return } }
      catch (error) { adapter.terminate(); adapter.onerror?.(error); return }
      if (revision !== resourceRevision()) { adapter.terminate(); adapter.onerror?.(new Error('Resource revision mismatch')); return }
      done = event.data?.type === 'result'
      logMessage(event.data, 'worker')
      adapter.onmessage?.({ data: event.data as Message })
    }
    worker.onmessageerror = event => { done = false; if (!closed) adapter.onerror?.(event) }
    worker.onerror = event => {
      if (closed) return
      done = false
      recordAppLog('calculation.worker', event.error ?? event.message, { kind })
      adapter.onerror?.(event)
    }
    return adapter
  }
  const id = `calc-${Date.now()}-${Math.random().toString(36).slice(2)}`
  let fallback: Worker | null = null
  let usingFallback = false
  let startFallback: ((cause: unknown) => void) | null = null
  let disposed = false, listener: PluginListenerHandle | null = null, sequence = 0
  const receive = (event: NativeMessage) => {
    if (disposed || usingFallback || event.id !== id || event.sequence <= sequence) return
    sequence = event.sequence
    if (nativeExecutionFailed(event.message)) { startFallback?.(event.message); return }
    logMessage(event.message, 'native')
    adapter.onmessage?.({ data: event.message as Message })
  }
  const resume = () => { if (!disposed && !usingFallback) void native.status({ id }).then((event) => { if ('message' in event) receive(event) }).catch((error) => startFallback?.(error)) }
  function stopNative() {
    window.removeEventListener('appCalculationResume', resume)
    const current = listener; listener = null
    void Promise.resolve(current?.remove()).catch(() => {})
    void native.cancel({ id }).catch(() => {})
  }
  const adapter: CalculationWorker<Request, Message> = {
    onmessage: null, onerror: null,
    postMessage(request) {
      if (disposed) return
      startFallback = (cause) => {
        if (disposed || usingFallback) return
        usingFallback = true
        recordAppLog('calculation.native', cause, { kind, request })
        stopNative()
        try {
          fallback = browserWorker()
          fallback.onmessage = (event) => { if (!disposed && fallback) {
            try { if (workerReady(fallback, event.data)) return }
            catch (error) { adapter.terminate(); adapter.onerror?.(error); return }
            logMessage(event.data, 'foreground')
            adapter.onmessage?.({ data: event.data as Message })
          } }
          fallback.onerror = (error) => { if (!disposed) { recordAppLog('calculation.foreground', error.error ?? error.message, { kind }); adapter.onerror?.(error) } }
          onFallback('原生后台计算暂不可用，已改用前台计算并重新开始；请保持应用在前台，息屏或切换应用可能暂停。')
          postResourceTask(fallback, request, message => fallback!.postMessage(message))
          recordAppLog('calculation.fallback', '已使用原参数重新启动前台计算', { kind }, 'warn')
        } catch (error) {
          fallback?.terminate(); fallback = null
          recordAppLog('calculation.foreground.start', error, { kind })
          adapter.onerror?.(error)
        }
      }
      void (async () => {
        try {
          listener = await native.addListener('calculationMessage', receive)
          if (disposed || usingFallback) { await listener.remove(); listener = null; return }
          window.addEventListener('appCalculationResume', resume)
          await startNative(id, kind, request, () => disposed || usingFallback)
          // Cancellation can happen while the native service is being created.
          if (disposed || usingFallback) await native.cancel({ id })
          else resume()
        } catch (error) {
          startFallback?.(error)
        }
      })()
    },
    terminate() {
      if (disposed) return
      disposed = true; fallback?.terminate(); stopNative()
    },
  }
  return adapter
}
