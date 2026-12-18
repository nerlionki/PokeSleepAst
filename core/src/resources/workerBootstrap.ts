import { receiveResources, type ResourceEnvelope } from './runtime'
/** Load calculation modules only after receiving the main thread's snapshot. */
export function bootResourceWorker(load: () => Promise<unknown>) {
  type Event = MessageEvent<ResourceEnvelope>
  const scope = globalThis as unknown as { onmessage: ((event: Event) => void) | null; postMessage(message: unknown): void }
  const pending: Event[] = []
  let loading: Promise<void> | undefined
  scope.onmessage = event => {
    pending.push(event)
    loading ??= (async () => {
      try {
        receiveResources(event.data)
        await load()
        const handler = scope.onmessage!
        const revision = event.data.__sleepastRevision
        scope.onmessage = message => {
          if (message.data.__sleepastRevision && revision !== message.data.__sleepastRevision) {
            scope.postMessage({ type: 'error', message: 'Resource revision mismatch' })
            return
          }
          handler(message)
        }
        if (event.data.__sleepastHandshake) scope.postMessage({ type: 'resourceReady', revision })
        for (const message of pending.splice(0)) scope.onmessage(message)
      } catch (cause) { scope.postMessage({ type: 'error', message: cause instanceof Error ? cause.message : '计算资源加载失败' }) }
    })()
  }
}
