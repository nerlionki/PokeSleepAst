const fs = require('node:fs')
const path = require('node:path')

// One webpack runtime and one Vue/Pinia instance for all native tab pages.
// Keep the Box entry synchronous after resourcesReady. A new cold feature
// needs a named import and an owner here so its WXSS stays on its host page.
const owners = {
  'feature-plan/content': 'plan',
  'feature-team/content': 'team',
  'feature-profile/content': 'profile',
  'feature-data/content': 'data',
  'feature-pokemon/PokedexPane': 'pokemon',
  'feature-pokemon/SleepGallery': 'pokemon',
  'feature-pokemon/BoxTrainingPreview': 'pokemon',
  'feature-pokemon/BoxOverview': 'pokemon',
  'ocr-pack0/dictionary': null,
}
const featurePackages = [...new Set(Object.keys(owners).map(name => name.split('/')[0]))]
  .filter(root => root.startsWith('feature-'))

// Only move algorithms exclusive to a single lazy page. Anything used by
// initial chunks or by other features must keep webpack's shared identity.
function algorithmGroup(page) {
  return {
    name: 'feature-' + page + '/algorithms',
    chunks: 'async', enforce: true, priority: 30, minSize: 0,
    test(module, { chunkGraph }) {
      if (!/[\\/]core[\\/]src[\\/]calc[\\/][^\\/]+\.ts$/.test(module.resource || '')) return false
      const chunks = Array.from(chunkGraph.getModuleChunksIterable(module))
      return chunks.length > 0 && chunks.every(chunk => chunk.name === 'feature-' + page + '/content')
    },
  }
}

// The web target normally injects a script tag. WeChat needs literal paths
// relative to runtime.js at the package root. Webpack still owns JSONP module
// registration, request coalescing, module caching and retry after an error.
function nativeLoader(globalName, names) {
  const cases = names.map(name => {
    const file = JSON.stringify(name + '.js')
    return 'case ' + file + ': request = require.async(' + JSON.stringify('./' + name + '.js') + '); break;'
  }).join('\n')
  return globalName + ' = function(url, done) {\n' +
    'var request, timer, finished = false;\n' +
    'function end(type) { if(finished) return; finished=true; clearTimeout(timer); done({type:type,target:{src:url}}); }\n' +
    'timer = setTimeout(function(){end("timeout")}, 30000);\n' +
    'try { switch(url.replace(/^\\/+/, "")) {\n' + cases +
    '\ndefault: end("error"); return; }\n' +
    'request.then(function(){end("load")},function(){end("error")});\n' +
    '} catch(e) {end("error");}\n};'
}

function attachStyles(compilation, RawSource) {
  for (const [chunk, page] of Object.entries(owners)) {
    if (!page) continue
    const style = compilation.getAsset(chunk + '.wxss')
    if (!style) continue
    const target = 'pages/' + page + '/index.wxss'
    const existing = compilation.getAsset(target)
    const merged = new RawSource((existing ? existing.source.source().toString() : '') + '\n' + style.source.source())
    if (existing) compilation.updateAsset(target, merged)
    else compilation.emitAsset(target, merged)
    compilation.deleteAsset(style.name)
  }
}

class FeaturePackagesPlugin {
  apply(compiler) {
    const name = 'FeaturePackagesPlugin'
    const groups = compiler.options.optimization.splitChunks.cacheGroups
    groups.planAlgorithms = algorithmGroup('plan')
    groups.teamAlgorithms = algorithmGroup('team')
    const { Compilation, RuntimeGlobals, sources } = compiler.webpack
    compiler.hooks.thisCompilation.tap(name, compilation => {
      compilation.hooks.runtimeModule.tap(name, runtime => {
        if (runtime.name !== 'load script') return
        runtime.generate = () => {
          const names = Array.from(compilation.chunks)
            .filter(chunk => !chunk.canBeInitial())
            .map(chunk => chunk.name)
          for (const chunk of names) {
            if (!Object.hasOwn(owners, chunk) && !/^feature-(team|plan)\/algorithms$/.test(chunk))
              throw Error('Unregistered WeChat async chunk: ' + chunk)
          }
          return nativeLoader(RuntimeGlobals.loadScript, names.sort())
        }
      })
      compilation.hooks.processAssets.tap({
        name, stage: Compilation.PROCESS_ASSETS_STAGE_ADDITIONS,
      }, () => attachStyles(compilation, sources.RawSource))
    })
    compiler.hooks.done.tap(name, stats => {
      if (stats.hasErrors()) return
      const { chunkGraph, moduleGraph, chunks } = stats.compilation
      const relative = resource => resource ? path.relative(compiler.context, resource).replaceAll('\\', '/') : ''
      const report = {}
      for (const chunk of chunks) {
        const modules = []
        for (const item of chunkGraph.getChunkModulesIterable(chunk)) {
          for (const mod of item.modules || [item]) {
            if (!mod.resource) continue
            modules.push({ file: relative(mod.resource), bytes: mod.size(), issuer: relative(moduleGraph.getIssuer(mod)?.resource) })
          }
        }
        report[chunk.name] = { files: [...chunk.files], modules }
      }
      const dir = path.resolve(__dirname, '../.package-audit')
      fs.mkdirSync(dir, { recursive: true })
      fs.writeFileSync(path.join(dir, 'chunk-modules.json'), JSON.stringify(report))
    })
  }
}
module.exports = { FeaturePackagesPlugin, featurePackages, owners, nativeLoader, attachStyles, algorithmGroup }
