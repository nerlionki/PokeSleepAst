import { activeSnapshot, remoteImage, RESOURCE_ORIGIN, type ResourceFile } from './runtime'
import { sha256 } from './sha256'

// Keep the existing adapter API. Both platforms only use the selected manifest.
export function localImage(file: string) { return remoteImage('images/' + file) }
export const publicImage = remoteImage

let indexed: ReturnType<typeof activeSnapshot>
const byUrl = new Map<string, ResourceFile>()
export function imageAsset(url: string) {
  const snapshot = activeSnapshot()
  if (snapshot !== indexed) {
    byUrl.clear()
    for (const item of Object.values(snapshot?.manifest.assets ?? {})) byUrl.set(RESOURCE_ORIGIN + item.path, item)
    indexed = snapshot
  }
  return byUrl.get(url)
}

export function verifiedImage(item: ResourceFile, bytes: Uint8Array) {
  return bytes.length === item.bytes && sha256(bytes) === item.sha256
}
