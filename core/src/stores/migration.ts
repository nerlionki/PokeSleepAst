import { clearKey, loadJson, saveJson } from '../storage'
import { sha256, utf8 } from '../resources/sha256'

type StoreKey = 'box' | 'roster' | 'plans' | 'settings'
interface Journal { before: string, after: string }
const digest = (data: unknown) => sha256(utf8(JSON.stringify(data)))
const read = <T>(key: string) => loadJson<T | null>(key, null, true)

export async function verifiedWrite(key: string, data: unknown) {
  const expected = digest(data)
  await saveJson(key, data)
  if (digest(await read(key)) !== expected) throw new Error('Storage verification failed: ' + key)
}

// Only recover while a verified migration is in progress. Never restore a
// historical backup over later edits, a deliberate reset or an unknown version.
export async function loadMigratable<T>(key: StoreKey): Promise<T | null> {
  const marker = key + '-migration-v2'
  const journal = await read<Journal>(marker)
  if (!journal) return read<T>(key)
  const backup = await read<T>(key + '-before-v2')
  if (!backup || digest(backup) !== journal.before) throw new Error('Invalid migration backup: ' + key)
  let current: T | null
  try { current = await read<T>(key) }
  catch (error) {
    if (!(error instanceof SyntaxError)) throw error
    current = null
  }
  if (current === null) {
    await verifiedWrite(key, backup)
    current = backup
  }
  const hash = digest(current)
  if (hash !== journal.before && hash !== journal.after) throw new Error('Migration conflict: ' + key)
  await clearKey(marker)
  return current
}

export async function migrateStore(key: StoreKey, original: unknown, next: unknown) {
  const marker = key + '-migration-v2'
  const journal = { before: digest(original), after: digest(next) }
  if (digest(await read(key)) !== journal.before) throw new Error('Storage changed: ' + key)
  await verifiedWrite(key + '-before-v2', original)
  await verifiedWrite(marker, journal)
  await verifiedWrite(key, next)
  await clearKey(marker)
}
