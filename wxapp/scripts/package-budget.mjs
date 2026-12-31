import fs from 'node:fs'
import path from 'node:path'
import packages from '../config/feature-packages.cjs'

const KiB = 1024
const format = bytes => (bytes / KiB).toFixed(1) + ' KiB'
export function packageLimits(name) {
  if (name === 'main') return [1700, 1800, 1900]
  if (name === 'workers') return [1500, 1700, 1850]
  if (name === 'total') return [26 * 1024, 26 * 1024, 30 * 1024]
  return [1800, 1800, 2048]
}
export function classify(bytes, name) {
  const [target, warn, stop] = packageLimits(name)
  return bytes > stop * KiB ? 'stop' : bytes > warn * KiB ? 'warn' : bytes > target * KiB ? 'above target' : 'ok'
}

export function measure(files, roots) {
  const sizes = { main: 0, total: 0 }
  const mainFiles = {}
  const pages = {}
  for (const [file, bytes] of Object.entries(files)) {
    const root = roots.find(dir => file.startsWith(dir + '/'))
    const group = root || 'main'
    sizes[group] = (sizes[group] || 0) + bytes
    sizes.total += bytes
    if (!root) {
      mainFiles[file] = bytes
      const page = file.match(/^pages\/([^/]+)\//)?.[1]
      if (page) pages[page] = (pages[page] || 0) + bytes
    }
  }
  return { sizes, mainFiles, pages }
}

export function verifyPlacement(chunks, sizes, runtime) {
  for (const name of Object.keys(packages.owners)) {
    if (!chunks[name] || !sizes[name + '.js'] || !runtime.includes('./' + name + '.js'))
      throw Error('Missing native asynchronous entry or request: ' + name)
    if (sizes[name + '.wxss']) throw Error('Unattached asynchronous WXSS: ' + name)
  }
  const modules = {}
  const locations = new Map()
  for (const page of ['plan', 'team']) {
    if (!chunks['feature-' + page + '/algorithms'])
      throw Error('Missing page-specific algorithm chunk: ' + page)
  }
  for (const [name, chunk] of Object.entries(chunks)) {
    const lazy = /^(feature-|ocr-pack)/.test(name)
    if (name.endsWith('/algorithms') && (!sizes[name + '.js'] || !runtime.includes('./' + name + '.js')))
      throw Error('Missing native algorithm request: ' + name)
    for (const { file, bytes, issuer } of chunk.modules) {
      const source = file.split('?')[0]
      if (lazy && /(?:\/node_modules\/|^node_modules\/)(?:vue|@vue|pinia)\/|\/core\/src\/resources\/runtime\.ts$/.test(source))
        throw Error('Shared runtime in lazy chunk: ' + source + ' in ' + name)
      if (/\/core\/src\/data\/.*\.json$/.test(source)) {
        if (locations.has(source) && locations.get(source) !== name)
          throw Error('Duplicated game table: ' + source)
        locations.set(source, name)
      }
      if (lazy) continue
      if (/\/(?:ScorePlanPane|MealPlanPane|SplitSleepPane|ActivityCalendarPane|BackupPane|BoxTrainingPreview|BoxOverview|PokedexPane|SleepGallery)\.vue$|\/ocr-dict\.json$/.test(source))
        throw Error('Feature returned to main package: ' + file + ' via ' + issuer)
      modules[source] ??= { bytes: 0, issuer }
      modules[source].bytes += bytes
    }
  }
  return modules
}

export function checkPackageBudget(root, files, config) {
  const dir = path.join(root, '.package-audit')
  const read = name => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'))
  const chunks = read('chunk-modules.json')
  const worker = read('worker-meta.json')
  const dist = path.join(root, 'dist')
  const roots = (config.subPackages ?? config.subpackages ?? []).map(pack => pack.root.replace(/\/$/, ''))
  if (!config.workers?.isSubpackage || config.workers.path !== 'workers') throw Error('Missing worker package')
  roots.push('workers')
  for (const feature of packages.featurePackages)
    if (!roots.includes(feature)) throw Error('Missing feature package: ' + feature)
  const sizes = Object.fromEntries(files.map(file => [path.relative(dist, file).replaceAll('\\', '/'), fs.statSync(file).size]))
  const runtime = fs.readFileSync(path.join(dist, 'runtime.js'), 'utf8')
  const report = measure(sizes, roots)
  report.modules = verifyPlacement(chunks, sizes, runtime)
  report.workerInputs = Object.values(worker.outputs).flatMap(output => Object.entries(output.inputs))
    .map(([file, input]) => ({ file, bytes: input.bytesInOutput })).sort((a, b) => b.bytes - a.bytes)
  const baseline = 'package-baseline.json'
  const previous = fs.existsSync(path.join(dir, baseline)) ? read(baseline) : null
  const failed = []
  for (const [name, bytes] of Object.entries(report.sizes)) {
    const level = classify(bytes, name)
    const delta = previous ? bytes - (previous.sizes[name] ?? 0) : 0
    const change = previous ? ' (' + (delta > 0 ? '+' : '') + format(delta) + ')' : ''
    const message = name + ' ' + format(bytes) + change + ' | ' + level
    if (level === 'stop') failed.push(message)
    if (level === 'warn' || level === 'stop') console.warn(message)
    else console.log(message)
  }
  console.log('Main pages (bytes)', report.pages, 'Worker top inputs', report.workerInputs.slice(0, 5))
  if (previous && report.sizes.main - previous.sizes.main > 15 * KiB) {
    const growth = Object.entries(report.modules).map(([file, item]) => ({
      file, issuer: item.issuer, delta: item.bytes - (previous.modules[file]?.bytes || 0),
    })).filter(row => row.delta > 0).sort((a, b) => b.delta - a.delta)
    console.warn('Main package grew by >15 KiB. Largest module increases before minification:', growth.slice(0, 15))
    report.growth = growth
  }
  fs.writeFileSync(path.join(dir, 'package-report.json'), JSON.stringify(report, null, 2))
  if (failed.length) throw Error('Package budget exceeded: ' + failed.join(', '))
  fs.writeFileSync(path.join(dir, baseline), JSON.stringify(report))
}
