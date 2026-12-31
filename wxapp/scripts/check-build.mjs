import { checkPackageBudget } from './package-budget.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { runInNewContext } from 'node:vm';
const root = path.resolve(import.meta.dirname, '..');
const dist = path.join(root, 'dist');
const compatibility = JSON.parse(
  fs.readFileSync(path.join(root, 'config/compatibility.json'))
);
const packageVersion = JSON.parse(
  fs.readFileSync(path.join(root, 'package.json'))
).version;
if (
  compatibility.minimumMiniProgramVersion !== packageVersion ||
  compatibility.minimumBaseLibraryVersion !== '2.27.3'
)
  throw Error('Invalid minimum supported versions');
const config = JSON.parse(fs.readFileSync(path.join(dist, 'app.json')));
const baseWxml = fs.readFileSync(path.join(dist, 'base.wxml'), 'utf8');
const inputTags = [
  ...baseWxml.matchAll(/<input\b(?:[^"'<>]|"[^"]*"|'[^']*')*>/g)
];
if (
  !inputTags.length ||
  inputTags.some(match => {
    const [tag] = match;
    const end = match.index + tag.length;
    return !tag.endsWith('/>') && !/^\s*<\/input>/.test(baseWxml.slice(end));
  })
)
  throw Error('Taro base.wxml contains an unclosed native input tag');
for (const item of config.tabBar.list) {
  for (const key of ['iconPath', 'selectedIconPath']) {
    const icon = item[key];
    if (
      typeof icon !== 'string' ||
      !/^assets\/tabbar\/[a-z]+-(normal|selected)\.png$/.test(icon)
    )
      throw Error(`Missing native tab icon: ${item.pagePath}/${key}`);
    const data = fs.readFileSync(path.join(dist, icon));
    if (
      data.length > 40 * 1024 ||
      data.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a'
    )
      throw Error(`Invalid native tab icon: ${icon}`);
  }
}
const project = JSON.parse(
  fs.readFileSync(path.join(root, 'project.config.json'))
);
if (project.appid !== 'wxa305c12ee6676e08') throw Error('Incorrect AppID');
if (config.pages.length !== 5) throw Error('Missing feature pages');
const walk = d =>
  fs
    .readdirSync(d, { withFileTypes: true })
    .flatMap(f =>
      f.isDirectory() ? walk(path.join(d, f.name)) : [path.join(d, f.name)]
    );
const files = walk(dist);
for (const worker of ['baby.js', 'sleep.js', 'score.js', 'ocr.js'])
  if (!fs.existsSync(path.join(dist, 'workers', worker)))
    throw Error('Missing background calculation worker: ' + worker);
const require = createRequire(import.meta.url);
const compressedJson = require('../config/compressed-json.cjs');
for (const file of [
  ...walk(path.resolve(root, '../core/src/data')).filter(file =>
    file.endsWith('.json')
  ),
]) {
  const source = fs.readFileSync(file, 'utf8');
  const module = { exports: {} };
  runInNewContext(
    compressedJson(source),
    { module, require },
    { filename: file }
  );
  if (JSON.stringify(module.exports) !== JSON.stringify(JSON.parse(source)))
    throw Error(`Compressed JSON changed data: ${file}`);
}
console.log(
  'Verified lossless synchronous decompression of shared data.'
);
if (config.subPackages?.some(pack => /^asset-pack\d+$/.test(pack.root)) ||
    files.some(file => /^asset-pack\d+[\\/]/.test(path.relative(dist, file))))
  throw Error('Game images must not be bundled');
const bridge = fs.readFileSync(path.join(dist, 'image-loader.js'), 'utf8');
if (!bridge.includes('require.async(') || bridge.includes('wx.loadSubpackage'))
  throw Error('Invalid native async image bridge');
const i18nLoader = fs.readFileSync(path.join(dist, 'i18n-loader.js'), 'utf8');
if (!/require\.async\(\s*['"]\.\/i18n-pack\/i18n\.js['"]\s*\)/.test(i18nLoader))
  throw Error('i18n subpackage must load through require.async');
if (!config.subPackages?.some(item => item.root === 'i18n-pack'))
  throw Error('Missing i18n subpackage');
function readWxss(file, seen = new Set()) {
  if (seen.has(file)) return '';
  seen.add(file);
  const source = fs.readFileSync(file, 'utf8');
  // Taro may extract app styles into imported files; verify the effective styles.
  return (
    source +
    [...source.matchAll(/@import\s+["']([^"']+)["']/g)]
      .map(match => readWxss(path.resolve(path.dirname(file), match[1]), seen))
      .join('\n')
  );
}
const wxss = readWxss(path.join(dist, 'app.wxss'));
const pageRules = [...wxss.matchAll(/(?:^|})\s*page\s*\{([^}]*)\}/g)].map(
  match => match[1]
);
if (
  pageRules.some(rule => rule.includes('gradient(')) ||
  !pageRules.some(rule => /background-image\s*:\s*none/.test(rule))
)
  throw Error('WeChat page background must be solid');
const viewSources = ['src/generated', 'src/pages', 'src/platform'].flatMap(dir => walk(path.join(root, dir)));
for (const file of viewSources.filter(file =>
  file.endsWith('.vue')
)) {
  const source = fs.readFileSync(file, 'utf8');
  if (/\b(?:crypto\.randomUUID|document\.|window\.|navigator\.)/.test(source))
    throw Error(`Browser API in WeChat view: ${file}`);
  const template =
    require('@vue/compiler-sfc').parse(source).descriptor.template;
  if (template) {
    const hasImage = node =>
      /^(?:\w*Icon|PokeSprite|WxImage)$/.test(node.tag ?? '') ||
      (node.children ?? []).some(hasImage);
    const verify = node => {
      if (['span', 'strong', 'em'].includes(node.tag) && hasImage(node))
        throw Error(`Native text cannot contain images: ${file}`);
      for (const child of node.children ?? []) verify(child);
    };
    verify(require('@vue/compiler-dom').parse(template.content));
  }
}
const size = list =>
  list.reduce((sum, file) => sum + fs.statSync(file).size, 0);
const sub = config.subPackages ?? config.subpackages ?? [];
const main = files.filter(
  file =>
    !sub.some(p => file.startsWith(path.join(dist, p.root) + path.sep)) &&
    !(
      config.workers?.isSubpackage &&
      file.startsWith(path.join(dist, config.workers.path) + path.sep)
    )
);
const importingChunks = files.filter(
  file =>
    file.endsWith('.js') &&
    /require\(["']\.\/image-loader\.js["']\)/.test(
      fs.readFileSync(file, 'utf8')
    )
);
if (!importingChunks.length)
  throw Error('Image loader must remain a native require');
// Bridge calls may move with their feature. Check the actual chunk-relative
// forwarder and the root module instead of requiring a specific common.js layout.
for (const bridge of ['image', 'i18n']) {
  const file = bridge + '-loader.js';
  const callers = files.filter(chunk => {
    if (!chunk.endsWith('.js')) return false;
    const text = fs.readFileSync(chunk, 'utf8');
    return text.includes('require("./' + file + '")') || text.includes("require('./" + file + "')");
  });
  if (!callers.length || callers.some(chunk => !fs.existsSync(path.join(path.dirname(chunk), file))))
    throw Error('Unresolved native bridge: ' + file);
}
const nativeModules = new Map();
const asyncPaths = [];
function nativeModule(file) {
  if (nativeModules.has(file)) return nativeModules.get(file).exports;
  if (!fs.existsSync(file))
    throw Error(`Native module missing: ${path.relative(dist, file)}`);
  const module = { exports: {} };
  nativeModules.set(file, module);
  const nativeRequire = Object.assign(
    arg => nativeModule(path.resolve(path.dirname(file), arg)),
    {
      async: async arg => {
        const target = path.resolve(path.dirname(file), arg);
        asyncPaths.push(target);
        return nativeModule(target);
      }
    }
  );
  runInNewContext(
    fs.readFileSync(file, 'utf8'),
    { module, exports: module.exports, require: nativeRequire, Promise, Error },
    { filename: file }
  );
  return module.exports;
}
const first = config.subPackages.find(item => /^ocr-pack\d+$/.test(item.root));
if (!first) throw Error('Missing OCR model package');
for (const chunk of importingChunks) {
  const loader = nativeModule(path.join(path.dirname(chunk), 'image-loader.js'));
  const payload = await loader.loadModelChunk(first.root);
  if (payload.path !== first.root + '/model.bin')
    throw Error('Native OCR model loader returned wrong payload: ' + chunk);
}
if (asyncPaths.some(file => file !== path.join(dist, first.root, 'images.js')))
  throw Error('Native OCR model paths must resolve from the root bridge');
console.log(`Main package: ${size(main)} bytes; total: ${size(files)} bytes`);
const labelMarker = '特选苹果咖喱';
const i18nPack = fs.readFileSync(
  path.join(dist, 'i18n-pack', 'i18n.js'),
  'utf8'
);
const labels = require(path.join(dist, 'i18n-pack', 'i18n.js'));
if (!i18nPack.includes(labelMarker) || labels.gameLabel('特選蘋果咖哩') !== labelMarker)
  throw Error('Missing Chinese game label normalization');
if (Object.keys(labels).some(key => key !== 'gameLabel'))
  throw Error('Only Chinese game labels should be exported from i18n-pack');
for (const file of main.filter(item => item.endsWith('.js'))) {
  if (fs.readFileSync(file, 'utf8').includes(labelMarker))
    throw Error(
      `Game labels must stay in the i18n subpackage: ${path.relative(dist, file)}`
    );
}
const profile = fs.readFileSync(
  path.join(root, 'src/pages/profile/ProfileView.vue'),
  'utf8'
);
if (
  profile.includes('UpdateSettings') ||
  profile.includes('资料版本') ||
  profile.includes('OcrModels')
)
  throw Error(
    'WeChat must not contain update check, data version or model import panels'
  );
const models = JSON.parse(
  fs.readFileSync(path.join(root, 'src/platform/ocr-models.json'))
);
for (const [name, info] of Object.entries(models)) {
  const chunks = info.chunks.map(chunk =>
    fs.readFileSync(path.join(dist, chunk.pack, 'model.bin'))
  );
  const restored = Buffer.concat(chunks);
  const original = fs.readFileSync(
    path.join(root, '../core/public/ocr', `${name}.onnx`)
  );
  if (
    !restored.equals(original) ||
    createHash('sha256').update(restored).digest('hex') !== info.hash
  )
    throw Error(`Packaged OCR model differs: ${name}`);
}
console.log(
  `Verified remote-only game images and native OCR model loader.`
);
console.log(
  `Verified native model require paths from ${importingChunks.length} importing chunks.`
);

// Native WXML cannot match Vue attribute scopes; verify Tailwind output as well.
const nativeCss = files
  .filter(file => file.endsWith('.wxss'))
  .map(file => fs.readFileSync(file, 'utf8'))
  .join('\n');
// Taro can emit selectors that pass Webpack but fail WeChat's native WXSS parser.
const postcss = require('postcss');
for (const file of files.filter(file => file.endsWith('.wxss'))) {
  postcss
    .parse(fs.readFileSync(file, 'utf8'), { from: file })
    .walkRules(rule => {
      if (/:(?:not|is|where|has)\s*\(|[>+~]\s*:(?!:)/i.test(rule.selector)) {
        throw Error(
          `Unsupported native WXSS selector in ${path.relative(dist, file)}: ${rule.selector}`
        );
      }
    });
}
if (/\[data-v-[^\]]+\]/.test(nativeCss))
  throw Error('Native CSS contains unsupported Vue attribute scopes');
const scopes = new Set(nativeCss.match(/(?<=\.)_w[a-z0-9]{2,}(?![\w-])/g));
if (!scopes.size) throw Error('Missing native class scopes');
const nativeJs = files
  .filter(file => file.endsWith('.js') && !/asset-pack|ocr-pack/.test(file))
  .map(file => fs.readFileSync(file, 'utf8'))
  .join('\n');
// The Pokédex and its official ad/native list now live in the lazy feature chunk.
// Validate that actual chunk, not the entry page that requests it.
const pokemonJs = fs.readFileSync(
  path.join(dist, 'feature-pokemon/PokedexPane.js'),
  'utf8'
);
// Reject the reviewed ad dismissal regression in the actual uploadable output.
const adDismissal =
  /收起广告|关闭广告|隐藏广告|homeListAdDismissed|home-list-ad-dismiss/;
if (adDismissal.test(nativeJs) || adDismissal.test(nativeCss))
  throw Error('WeChat output contains custom ad dismissal logic');
if (
  !pokemonJs.includes('adunit-d01f9b27695a13a4') ||
  !pokemonJs.includes('ad-custom')
)
  throw Error('Home list official ad or its original unit ID is missing');
console.log(
  'Verified official home list ad and absence of the rejected dismissal controls in output.'
);
if (
  !/"scroll-y"\s*:\s*(?:true|!0)/.test(pokemonJs) ||
  /"scroll-y"\s*:\s*""/.test(pokemonJs)
) {
  throw Error(
    'Pokemon virtual list must enable native vertical scrolling with a boolean true'
  );
}
const attachedScopes = new Set(nativeJs.match(/(?<![\w-])_w[a-z0-9]{2,}(?![\w-])/g));
for (const scope of scopes)
  if (!attachedScopes.has(scope))
    throw Error('Style scope is not attached to native elements: ' + scope);
if (!/tw[^{}]*flex[^{}]*\{[^}]*display\s*:\s*flex/.test(nativeCss))
  throw Error('Missing compiled Tailwind flex utilities');
if (
  nativeCss.includes('var(--tw-spacing)') &&
  !/--tw-spacing\s*:/.test(nativeCss)
)
  throw Error('Tailwind spacing variable is missing');
console.log(
  'Verified native class scopes, compiled Tailwind utilities and spacing variables.'
);
console.log(
  'Verified the Pokemon virtual list enables native vertical scrolling.'
);
checkPackageBudget(root, files, config);
console.log('WeChat build verified: pages, AppID, package sizes, asynchronous features and profile scope.');
