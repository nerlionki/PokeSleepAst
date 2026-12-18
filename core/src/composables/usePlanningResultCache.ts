import { computed, onScopeDispose, shallowRef, toRaw, type Ref, type ShallowRef } from 'vue'
import { ACTIVITY_CATALOG, researchActivity, type ResearchActivitySelection } from '../calc/activities'
import { pendingResearchPokemon } from '../calc/researchAvailability'
import { resourceContext, computationRevision } from '../resources/runtime'
import { sha256, utf8 } from '../resources/sha256'

export interface PlanningResultStorage {
  read(key: string): Promise<string | undefined>
  write(key: string, text: string): Promise<void>
}

type PlanningOptions = { activity?: ResearchActivitySelection }
type Entry<R> = { key: string, value: R, applied?: string }
interface ResultCodec<R> {
  encode?(value: R): unknown
  decode?(value: unknown): R
  fits?(value: R): boolean
}
// One record per planner. Empty or oversized records remain usable in memory.
const MAX_CHARS = 240_000
const slotWrites = new Map<string, Promise<void>>()
const clientVersion = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'development'
const catalogHashes = new WeakMap<object, string>()

function catalogHash(value: object) {
  const catalog = toRaw(value)
  let key = catalogHashes.get(catalog)
  if (key === undefined) {
    key = sha256(utf8(JSON.stringify(catalog)))
    catalogHashes.set(catalog, key)
  }
  return key
}

export function planningResultKey(options: PlanningOptions, version: number) {
  const pending = pendingResearchPokemon()
  const { catalog, clock: _clock, ...activity } = researchActivity(options.activity, options.activity?.pendingPokemon ?? pending)
  const catalogKey = toRaw(catalog) === ACTIVITY_CATALOG || catalogHash(catalog) === catalogHash(ACTIVITY_CATALOG) ? null : catalogHash(catalog)
  return JSON.stringify([clientVersion, resourceContext(), computationRevision('production', 'skill', 'research', 'activity', 'cooking'), version, { ...options, activity }, catalogKey, pending],
    (_key, value: unknown) => value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0))
      : value)
}

export function usePlanningResultCache<O extends PlanningOptions, R extends { options: O }>(
  slot: string, version: number, options: Ref<O>, busy: Ref<boolean>, storage: PlanningResultStorage,
  valid: (value: R) => boolean,
  { drawOptions, rescore, codec }: {
    drawOptions?: (value: O) => O
    rescore?: (value: R, input: O) => R
    codec?: ResultCodec<R>
  } = {},
) {
  const storageKey = slot + ':' + resourceContext()
  const result: ShallowRef<R | null> = shallowRef(null)
  const applied = shallowRef('')
  const dirty = computed(() => result.value !== null && applied.value !== planningResultKey(options.value, version))
  let entry: Entry<R> | undefined
  let disposed = false
  onScopeDispose(() => { disposed = true })

  function key(input: O) { return planningResultKey(drawOptions?.(input) ?? input, version) }
  function reuse(input: O): boolean {
    if (!entry || entry.key !== key(input)) return false
    const { activity } = entry.value.options
    const hydrated = activity && !activity.catalog
      ? { ...entry.value, options: { ...entry.value.options, activity: { ...activity, catalog: researchActivity(input.activity).catalog } } }
      : entry.value
    const appliedKey = planningResultKey(input, version)
    applied.value = appliedKey
    result.value = rescore && entry.applied !== appliedKey ? rescore(hydrated, input) : hydrated
    return true
  }
  async function restore(available: () => boolean) {
    try {
      await slotWrites.get(storageKey)
      const text = await storage.read(storageKey)
      if (disposed || entry || !text || text.length > MAX_CHARS) return
      const parsed = JSON.parse(text) as Entry<unknown> | null
      if (typeof parsed?.key !== 'string') return
      const value = codec?.decode ? codec.decode(parsed.value) : parsed.value as R
      if (!valid(value)) return
      entry = { key: parsed.key, applied: parsed.applied, value }
      if (!busy.value && !result.value && entry.key === key(options.value) && available()) reuse(options.value)
    } catch { /* Missing, corrupt or unavailable cache does not interrupt planning. */ }
  }
  function prepare(input: O) { return { key: key(input), applied: planningResultKey(input, version) } }
  function complete(value: R, request: ReturnType<typeof prepare>) {
    applied.value = request.applied
    result.value = value
    if (!valid(value)) return
    entry = { ...request, value }
    if (codec?.fits && !codec.fits(value)) return
    const persist = slotWrites.get(storageKey) ?? Promise.resolve()
    const write = persist.then(() => new Promise<void>(resolve => setTimeout(resolve, 0))).then(async () => {
      const { activity } = value.options
      const compact = { ...value, options: { ...value.options, ...(activity && { activity: { ...activity, catalog: undefined } }) } }
      const text = JSON.stringify({ ...request, value: codec?.encode ? codec.encode(compact) : compact })
      if (text.length <= MAX_CHARS) await storage.write(storageKey, text)
    }).catch(() => {})
    slotWrites.set(storageKey, write)
    void write.then(() => { if (slotWrites.get(storageKey) === write) slotWrites.delete(storageKey) })
  }
  return { result, dirty, reuse, restore, prepare, complete }
}
