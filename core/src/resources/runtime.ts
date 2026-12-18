import { bundledRevision } from './bundledRevision'
export const RESOURCE_ORIGIN = 'https://pokepokeshock.cn'
export type ResourceContext = 'prod' | 'test'
let context: ResourceContext = (globalThis as { __sleepastContext?: ResourceContext }).__sleepastContext ?? 'prod'
export function setResourceContext(value: ResourceContext) { context = value }
export function resourceContext() { return context }
export interface ResourceFile { path: string; bytes: number; sha256: string }
export interface ResourceManifest {
  schemaVersion: 1; contract: 'sleepast-data-v2' | 'sleepast-data-v3'; clientMajor: 2; version: string
  activityModelVersion: 2; requiredCapabilities: string[]
  mainSkillModelVersion?: 1 | 2
  data: ResourceFile; files: string[]; assets: Record<string, ResourceFile>
}
export interface ResourceSnapshot { manifest: ResourceManifest; data: Record<string, unknown> }
type ResourceGlobal = typeof globalThis & { __sleepastResources?: ResourceSnapshot }
let snapshotSource: 'remote' | 'cache' | undefined
export function installSnapshot(snapshot?: ResourceSnapshot, source?: typeof snapshotSource) {
  (globalThis as ResourceGlobal).__sleepastResources = snapshot
  snapshotSource = snapshot ? source : undefined
}
export function activeSnapshot() { return (globalThis as ResourceGlobal).__sleepastResources }
export function resourceLoadSource() { return activeSnapshot() ? snapshotSource : 'bundled' }
export function resourceRevision() {
  const manifest = activeSnapshot()?.manifest
  return [context, manifest?.contract ?? 'bundled', manifest?.data?.sha256 ?? bundledRevision].join('/')
}
type Domain = 'production' | 'skill' | 'research' | 'cooking' | 'activity'
export function computationRevision(...domains: Domain[]) {
  const snapshot = activeSnapshot()
  const meta = snapshot?.data['meta.json'] as {modelV3?: {revisions: Record<string,string>}} | undefined
  const hashes = meta?.modelV3?.revisions
  if (!domains.length || snapshot?.manifest.contract !== 'sleepast-data-v3' || !hashes?.shared) return resourceRevision()
  return [context, snapshot.manifest.contract, hashes.shared, ...domains.map(name => name + '=' + hashes[name])].join('/')
}
export function compatibleCheckpoint(value: { resourceRevision?: string }) { return value.resourceRevision === resourceRevision() }
export function resourceData<T>(name: string, bundled: T): T {
  const snapshot = activeSnapshot()
  return snapshot ? snapshot.data[name] as T : bundled
}
export interface ResourceEnvelope {
  __sleepastResources?: ResourceSnapshot
  __sleepastContext?: ResourceContext
  __sleepastRevision?: string
  __sleepastHandshake?: boolean
}
export function withResources<T>(request: T): T & ResourceEnvelope {
  return { ...request, __sleepastResources: activeSnapshot(), __sleepastContext: context, __sleepastRevision: resourceRevision() }
}
export function receiveResources(request: ResourceEnvelope) {
  if (request.__sleepastContext) setResourceContext(request.__sleepastContext)
  installSnapshot(request.__sleepastResources)
  if (request.__sleepastRevision && request.__sleepastRevision !== resourceRevision()) throw new Error('Resource revision mismatch')
}
// Keep snapshot transmission scoped to the lifetime of a single Worker.
const initialized = new WeakMap<object,string>()
export function postResourceTask<T>(worker: object, request: T, send: (message: T & ResourceEnvelope) => void) {
  const revision = resourceRevision()
  const previous = initialized.get(worker)
  if (previous && previous !== revision) throw new Error('Resource revision mismatch')
  send(previous ? { ...request, __sleepastRevision: revision } : { ...withResources(request), __sleepastHandshake: true })
  initialized.set(worker, revision)
}
export function workerReady(worker: object, message: unknown) {
  if (!message || typeof message !== 'object' || !('type' in message) || message.type !== 'resourceReady') return false
  const revision = initialized.get(worker)
  if (!revision || !('revision' in message) || message.revision !== revision || revision !== resourceRevision()) {
    throw new Error('Resource revision mismatch')
  }
  return true
}
export function remoteImage(file: string): string {
  const item = activeSnapshot()?.manifest.assets[file]
  return item ? RESOURCE_ORIGIN + item.path : ''
}
