import type { I18nPack } from './i18nRuntime'

declare function __non_webpack_require__(path: './image-loader.js'): {
  loadImageModule(name: string): Promise<Record<string, string>>
  loadModelChunk(name: string): Promise<{ path: string }>
}
declare function __non_webpack_require__(path: './i18n-loader.js'): {
  load(): Promise<I18nPack>
}

// A normal webpack module can live in common.js. Keep the native requires so
// WeChat can still resolve the literal require.async calls inside the bridges.
export function loadImageModule(name: string) {
  return __non_webpack_require__('./image-loader.js').loadImageModule(name)
}

export function loadModelChunk(name: string) {
  return __non_webpack_require__('./image-loader.js').loadModelChunk(name)
}

export function loadI18nModule() {
  return __non_webpack_require__('./i18n-loader.js').load()
}
