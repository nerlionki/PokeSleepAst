import { INGREDIENTS } from './data'
import { ingredientRow } from './catalogIds'
import { ANNOUNCED } from './announcedContent'

/** Display catalog from the active resource snapshot, including partial announcements.
 * Published entries use their numeric ID. Announcements use their resource key.
 * 0 selects the question-mark image when an announcement has no image yet. */
export const INGREDIENT_CATALOG = [
  ...INGREDIENTS.map(row => ({ id: row.id, key: String(row.id), name: row.name, imageId: row.id, imageFile: (row as { imageFile?: string }).imageFile })),
  ...ANNOUNCED.ingredients
    .filter(row => !INGREDIENTS.some(known => known.name === row.name))
    .map(row => ({ id: undefined, key: `announced:${row.key}`, name: row.name, imageId: row.imageId ?? 0, imageFile: row.imageFile })),
]

/** Per unit, before recipe quantity, dish bonus or level. An image ID may belong to an announcement. */
export function ingredientBaseEnergy(key: string): number | undefined {
  const value = ingredientRow(key)?.energy
    ?? ANNOUNCED.ingredients.find(row => 'announced:' + row.key === key)?.baseEnergy
  return value != null && Number.isFinite(value) && value > 0 ? value : undefined
}
