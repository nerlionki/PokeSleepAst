import { pokeCatalogById } from '../calc/data'
import { gameLabel } from './gameLabels'

/** Use the Chinese species name even when the UI language or nickname differs. */
export function pokemonInitial(id: number) {
  const name = pokeCatalogById(id)?.name
  return name ? gameLabel(name).match(/[\u3400-\u9fff]/)?.[0] ?? '？' : '？'
}
