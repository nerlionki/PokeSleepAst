// node app/scripts/verify-resource-pair.mjs <dist> <test|prod> <2.0.9 checkout> [required event IDs...]
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { createServer, normalizePath } from 'vite'

const [dist, context, legacy, ...required] = process.argv.slice(2)
if (!dist || !['prod', 'test'].includes(context) || !legacy) {
  throw Error('Expected <dist> <test|prod> <2.0.9 checkout>')
}
const root = resolve(import.meta.dirname, '../..')
const server = await createServer({
  root, configFile: false, server: { middlewareMode: true, watch: null, hmr: false },
  optimizeDeps: { noDiscovery: true },
})
const read = path => readFileSync(path, 'utf8')
const load = async dir => {
  const path = normalizePath(resolve(dir, 'core/src/resources/loader.ts'))
  return (await server.ssrLoadModule('/@fs/' + path)).decodeSnapshot
}

// The only permitted research difference is the V2 projection documented
// in SleepAstCore/scripts/model-v3.mjs. Preserve unrelated domain gates.
function forLegacy(feature) {
  if (!feature.domains.includes('research') || feature.status === 'informational') return feature
  const domains = feature.domains.filter(domain => domain !== 'research')
  return domains.length ? { ...feature, domains } : { ...feature, status: 'informational' }
}

try {
  const current = await load(root)
  const previous = await load(legacy)
  if (previous === current) throw Error('Expected a separate legacy checkout')
  const failures = []
  function catalog(api) {
    const base = join(dist, context, 'resources', 'v' + api)
    const manifest = JSON.parse(read(join(base, 'manifest.json')))
    const version = manifest.version
    if (manifest.contract !== 'sleepast-data-v' + api || !currentContext(manifest, api)) {
      throw Error('Unexpected manifest for ' + base)
    }
    const payload = read(join(base, 'releases', version, 'data.json'))
    const { data } = current(manifest, payload, context)
    if (api === 2) previous(manifest, payload, context)
    const events = new Map()
    for (const event of data['activities.json'].activities) {
      if (events.has(event.id)) failures.push('Duplicate V' + api + ' event ' + event.id)
      events.set(event.id, event)
    }
    console.log(context, 'V' + api, version, events.size, 'events decoded by', api === 2 ? 'current + legacy' : 'current')
    return { events, weights: data['event-parameters.json'].sleep.upWeights }
  }
  function currentContext(manifest, api) {
    return /^\d+\.\d+\.\d+(?:\.\d+)?$/.test(manifest.version) &&
      manifest.data.path === '/' + context + '/resources/v' + api + '/releases/' + manifest.version + '/data.json'
  }
  const { events: v2, weights: oldWeights } = catalog(2)
  const { events: v3, weights } = catalog(3)
  if (!weights || !isDeepStrictEqual(oldWeights, weights)) failures.push('Different or absent sleep UP weights')
  for (const id of required) {
    if (!v2.has(id) && !v3.has(id)) failures.push(id + ' missing from both protocols')
  }
  for (const [id, event] of v2) {
    if (!v3.has(id)) failures.push(id + ' missing from V3')
    for (const feature of event.features ?? []) {
      if (!isDeepStrictEqual(feature, forLegacy(feature))) failures.push(id + '/' + feature.id + ' blocks V2 research')
    }
  }
  for (const [id, event] of v3) {
    const actual = v2.get(id)
    if (!actual) {
      failures.push(id + ' missing from V2')
      continue
    }
    for (const field of ['startsOn', 'endsOn', 'priority', 'stacking', 'rules', 'phases', 'spawns',
      'features', 'tutorialEligible', 'favoriteBerries', 'miniCandyBoost']) {
      const expected = field === 'features' ? event.features?.map(forLegacy) : event[field]
      if (!isDeepStrictEqual(actual[field], expected)) failures.push(id + ' differs in ' + field)
    }
  }
  if (failures.length) throw Error(failures.join('\n'))
} finally {
  await server.close()
}
