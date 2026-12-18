// Only completed engines enter this pool. Active tasks remain owned by the caller.
export function idleEngines<T>(capacity: number, ttl: number, destroy: (engine: T) => void) {
  const entries = new Map<string, { engine: T, revision: string, timer: ReturnType<typeof setTimeout>, until: number }>()
  function drop(key: string, expected?: T) {
    const entry = entries.get(key)
    if (!entry || (expected !== undefined && entry.engine !== expected)) return
    entries.delete(key)
    clearTimeout(entry.timer)
    destroy(entry.engine)
  }
  function clear() { for (const key of entries.keys()) drop(key) }
  function take(key: string, revision: string) {
    const now = Date.now()
    for (const [name, item] of entries) if (item.revision !== revision || item.until <= now) drop(name)
    const entry = entries.get(key)
    if (!entry) return
    entries.delete(key)
    clearTimeout(entry.timer)
    return entry.engine
  }
  function park(key: string, revision: string, engine: T) {
    drop(key)
    if (entries.size >= capacity) drop(entries.keys().next().value!)
    const timer = setTimeout(() => drop(key, engine), ttl)
    entries.set(key, { engine, revision, timer, until: Date.now() + ttl })
  }
  return { take, park, drop, clear }
}
