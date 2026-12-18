import { idleEngines } from '../../../core/src/resources/idleEngines'
import { postResourceTask, resourceRevision, workerReady } from '../../../core/src/resources/runtime'

type Session = {
  message?: (event: unknown) => void
  error?: WechatMiniprogram.WorkerOnErrorCallback
  killed?: WechatMiniprogram.OnProcessKilledCallback
  completed: boolean
  failed: boolean
}
interface Engine {
  worker: WechatMiniprogram.Worker
  revision: string
  ready: boolean
  dead: boolean
  session?: Session
}
function destroy(engine: Engine) {
  if (engine.dead) return
  engine.dead = true
  try { engine.worker.terminate() } catch { /* already reclaimed by WeChat */ }
}
const idle = idleEngines<Engine>(1, 15000, destroy)
let generation = 0
let listening = false
export function releaseIdleCalculation() {
  generation++
  idle.clear()
}

function open(path: string): Engine {
  const worker = wx.createWorker(path, { useExperimentalWorker: true })
  const engine: Engine = { worker, revision: resourceRevision(), ready: false, dead: false }
  worker.onMessage(event => {
    const session = engine.session
    if (!session) { idle.drop(path, engine); return }
    if (engine.dead || session.failed) return
    try {
      if (engine.revision !== resourceRevision()) throw Error()
      if (workerReady(worker, event)) { engine.ready = true; return }
    } catch {
      session.failed = true
      destroy(engine)
      session.message?.({ type: 'error', message: 'Resource revision mismatch' })
      return
    }
    const type = (event as { type?: string })?.type
    session.completed = type === 'result'
    session.failed = type === 'error'
    session.message?.(event)
  })
  worker.onError?.(event => {
    if (engine.dead) return
    const session = engine.session
    if (!session) { idle.drop(path, engine); return }
    session.failed = true
    session.error?.(event)
  })
  worker.onProcessKilled(event => {
    if (engine.dead) return
    engine.dead = true
    idle.drop(path, engine)
    engine.session?.killed?.(event)
  })
  return engine
}

export function checkoutCalculation(path: string) {
  if (!listening) {
    wx.onMemoryWarning?.(releaseIdleCalculation)
    wx.onAppHide?.(releaseIdleCalculation)
    listening = true
  }
  const stamp = generation
  const reused = idle.take(path, resourceRevision())
  // WeChat shares the worker slot with other calculations and OCR.
  idle.clear()
  const engine = reused ?? open(path)
  const session: Session = { completed: false, failed: false }
  engine.session = session
  return {
    onMessage(callback: NonNullable<Session['message']>) { session.message = callback },
    onError(callback: NonNullable<Session['error']>) { session.error = callback },
    onProcessKilled(callback: NonNullable<Session['killed']>) { session.killed = callback },
    postMessage(request: object) {
      if (engine.session !== session || engine.dead) return
      session.completed = false
      try {
        postResourceTask(engine.worker, request, message => engine.worker.postMessage(message))
      } catch (cause) {
        session.failed = true
        destroy(engine)
        throw cause
      }
    },
    terminate() {
      if (engine.session !== session) return
      engine.session = undefined
      if (!engine.dead && engine.ready && session.completed && !session.failed &&
          stamp === generation && engine.revision === resourceRevision()) {
        idle.park(path, engine.revision, engine)
      } else destroy(engine)
    },
  }
}
export type CalculationLease = ReturnType<typeof checkoutCalculation>
