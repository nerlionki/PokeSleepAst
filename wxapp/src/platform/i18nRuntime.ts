import { loadI18nModule } from './nativeLoaders'

// Only Chinese game-name normalization is packaged. The shared lookup reads the active snapshot.
export type I18nPack = {
  gameLabel(name: string): string
}

let pack: I18nPack | undefined
let loading: Promise<void> | undefined

/** Download the i18n subpackage once. Later calls share the same promise. */
export function loadI18nPack() {
  return (loading ??= loadI18nModule()
    .then(mod => { pack = mod })
    .catch(() => {}))
}

export function i18nPack() {
  return pack
}

void loadI18nPack()
