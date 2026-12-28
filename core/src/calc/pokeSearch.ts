import names from '../data/pokemon-en.resource'
import meta from '../data/meta.resource'
import { pokeCatalogById } from './data'
import { textHit } from './text'

const EN = names as Record<string, string>
const localized = (meta as { i18n?: { locales?: { en?: { messages?: Record<string, unknown> } } } }).i18n?.locales?.en?.messages

export function normalizeEnglishForm(name: string): string {
  return name.replace(/^(.+) \((\w+) Form\)$/i, '$2 $1')
}

export function englishName(id: number): string {
  const name = EN[String(id)]
  if (name) return name
  // Some snapshots only provide regional names through their own translations.
  const species = localized && pokeCatalogById(id)
  const label = species && localized?.[species.name]
  return typeof label === 'string' ? normalizeEnglishForm(label) : ''
}

export function pokeHit(poke: { id: number, name: string, formKey?: string }, query: string, extra = ''): boolean {
  if (!query) return true
  return textHit(`${poke.name} ${englishName(poke.id)} ${poke.formKey ?? ''} ${poke.id} ${extra}`, query)
}
