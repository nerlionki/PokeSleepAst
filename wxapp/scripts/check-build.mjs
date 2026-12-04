import { isBundledImage } from '../../core/src/resources/imagePolicy.ts';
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
for (const worker of ['baby.js', 'sleep.js', 'ocr.js'])
  if (!fs.existsSync(path.join(dist, 'workers', worker)))
    throw Error('Missing background calculation worker: ' + worker);
const require = createRequire(import.meta.url);
const compressedJson = require('../config/compressed-json.cjs');
for (const file of [
  ...walk(path.resolve(root, '../core/src/data')).filter(file =>
    file.endsWith('.json')
  ),
  ...['image-map.json', 'image-manifest.json'].map(name =>
    path.join(root, 'src/platform', name)
  )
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
  'Verified lossless synchronous decompression of shared data and both image indexes.'
);
const images = JSON.parse(
  fs.readFileSync(path.join(root, 'src/platform/image-map.json'), 'utf8')
);
const manifest = JSON.parse(
  fs.readFileSync(path.join(root, 'src/platform/image-manifest.json'), 'utf8')
);
const imageKinds = new Map();
for (const [file, url] of Object.entries(images)) {
  const pack = manifest[url]?.pack;
  const kind = file.includes('/shiny/') ? 'shiny' : 'ordinary';
  if (imageKinds.has(pack) && imageKinds.get(pack) !== kind)
    throw Error(`Shiny images must load independently: ${pack}`);
  imageKinds.set(pack, kind);
}
for (const folder of [
  path.resolve(root, '../core/src/assets/imgs'),
  path.resolve(root, '../core/public')
]) {
  for (const file of walk(folder).filter(file =>
    /\.(webp|png|jpe?g)$/i.test(file)
  )) {
    const key = path.relative(folder, file).replaceAll('\\', '/');
    if (!isBundledImage(key)) continue;
    if (!images[key]) throw Error(`Source image missing from WeChat: ${key}`);
  }
}
const modules = new Map();
for (const url of Object.values(images)) {
  const item = manifest[url];
  if (!item) throw Error(`Image manifest missing ${url}`);
  if (!modules.has(item.pack))
    modules.set(item.pack, require(path.join(dist, item.pack, 'images.js')));
  const data = Buffer.from(modules.get(item.pack)[item.key] ?? '', 'base64');
  if (
    data.length !== item.size ||
    data.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' ||
    `${createHash('sha256').update(data).digest('hex')}.png` !== item.file
  )
    throw Error(`Invalid image payload: ${url}`);
}
for (const folder of [
  'berry/',
  'ingredient/',
  'meal/',
  'mainSkill/',
  'subSkill/',
  'ribbon/',
  'pokemon/icons/',
  'pokemon/portrait/'
]) {
  if (!Object.keys(images).some(key => key.startsWith(folder)))
    throw Error(`Missing image category ${folder}`);
}
if (Object.keys(images).some(file => !isBundledImage(file)))
  throw Error('Unexpected bundled image category');
const bridge = fs.readFileSync(path.join(dist, 'image-loader.js'), 'utf8');
if (!bridge.includes('require.async(') || bridge.includes('wx.loadSubpackage'))
  throw Error('Invalid native async image bridge');
const i18nLoader = fs.readFileSync(path.join(dist, 'i18n-loader.js'), 'utf8');
if (!/require\.async\(\s*['"]\.\/i18n-pack\/i18n\.js['"]\s*\)/.test(i18nLoader))
  throw Error('i18n subpackage must load through require.async');
if (!config.subPackages?.some(item => item.root === 'i18n-pack'))
  throw Error('Missing i18n subpackage');
const literalImports = new Set(
  [
    ...bridge.matchAll(
      /require\.async\(\s*["']\.\/(asset-pack\d+)\/images\.js["']\s*\)/g
    )
  ].map(match => match[1])
);
for (const item of Object.values(manifest))
  if (!literalImports.has(item.pack))
    throw Error(
      `Native image package needs a literal async dependency: ${item.pack}`
    );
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
const importingChunks = main.filter(
  file =>
    file.endsWith('.js') &&
    /require\(["']\.\/image-loader\.js["']\)/.test(
      fs.readFileSync(file, 'utf8')
    )
);
if (!importingChunks.length)
  throw Error('Image loader must remain a native require');
const commonJs = fs.readFileSync(path.join(dist, 'common.js'), 'utf8');
for (const bridge of ['image', 'i18n']) {
  if (!commonJs.includes(`require("./${bridge}-loader.js")`) &&
      !commonJs.includes(`require('./${bridge}-loader.js')`))
    throw Error(`The ${bridge} loader must be available in the common chunk before pages load`);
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
const first = Object.values(manifest)[0];
for (const chunk of importingChunks) {
  const loader = nativeModule(
    path.join(path.dirname(chunk), 'image-loader.js')
  );
  const payload = await loader.loadImageModule(first.pack);
  if (payload[first.key] !== modules.get(first.pack)[first.key])
    throw Error(`Native image loader returned wrong payload: ${chunk}`);
}
if (asyncPaths.some(file => file !== path.join(dist, first.pack, 'images.js')))
  throw Error('Native async image paths must resolve from the root bridge');
console.log(`Main package: ${size(main)} bytes; total: ${size(files)} bytes`);
if (size(main) > 2 * 1024 * 1024) throw Error('Main package exceeds 2 MB');
const labelMarker = '特选苹果咖喱';
const i18nPack = fs.readFileSync(
  path.join(dist, 'i18n-pack', 'i18n.js'),
  'utf8'
);
if (
  !i18nPack.includes(labelMarker) ||
  !i18nPack.includes('hasInterfaceTranslations')
)
  throw Error('i18n subpackage is missing the translation lookup');
for (const file of main.filter(item => item.endsWith('.js'))) {
  if (fs.readFileSync(file, 'utf8').includes(labelMarker))
    throw Error(
      `Game labels must stay in the i18n subpackage: ${path.relative(dist, file)}`
    );
}
for (const pack of sub) {
  const bytes = size(
    files.filter(f => f.startsWith(path.join(dist, pack.root) + path.sep))
  );
  console.log(`${pack.root}: ${bytes} bytes`);
  if (bytes > 2 * 1024 * 1024) throw Error(`${pack.root} exceeds 2 MB`);
}
if (size(files) > 30 * 1024 * 1024) throw Error('Total package exceeds 30 MB');
if (
  config.workers?.isSubpackage &&
  size(
    files.filter(file =>
      file.startsWith(path.join(dist, config.workers.path) + path.sep)
    )
  ) >
    2 * 1024 * 1024
)
  throw Error('Worker subpackage exceeds 2 MB');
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
  'WeChat build verified: pages, AppID, package sizes and profile scope.'
);
console.log(
  `Verified ${Object.keys(images).length} PNG images and the native async loader.`
);
console.log(
  `Verified native image require paths from ${importingChunks.length} importing chunks.`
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
if (!nativeCss.includes('wx-s-')) throw Error('Missing native class scopes');
const nativeJs = files
  .filter(file => file.endsWith('.js') && !/asset-pack|ocr-pack/.test(file))
  .map(file => fs.readFileSync(file, 'utf8'))
  .join('\n');
const pokemonJs = fs.readFileSync(
  path.join(dist, 'pages/pokemon/index.js'),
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
for (const scope of new Set(nativeCss.match(/wx-s-[a-f0-9]{10}/g)))
  if (!nativeJs.includes(scope))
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
