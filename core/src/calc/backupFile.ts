import { boxIdentityCatalog, extractList, parseBoxImport } from './boxio'
import { latestResourceSnapshot } from '../resources/loader'
import type { BoxPokemon } from '../types'

export async function parseBackup(text: string, iqdoohMaxSkillLevel: boolean) {
  const raw = JSON.parse(text.trim() || 'null')
  const { list, source } = extractList(raw)
  // Native backups retain stable IDs unconditionally. No Box contents leave the device.
  const latest = list.length && source !== 'native' ? await latestResourceSnapshot() : undefined
  const parsed = parseBoxImport(raw, { iqdoohMaxSkillLevel, catalog: latest ? boxIdentityCatalog(latest) : undefined })
  const present = new Set(parsed.pokemon.map(row => row.uid))
  // A skipped record with an explicit ID is still present in the backup.
  if (parsed.skipped) {
    for (const item of list) {
      if (!item || typeof item !== 'object') continue
      const row = item as Record<string, unknown>
      const id = source === 'iqdooh' ? row.id : row.uid ?? row.uuid ?? row.dataId
      if (id != null && String(id)) present.add(source === 'iqdooh' ? 'iqdooh-' + id : String(id))
    }
  }
  return { ...parsed, present }
}

export function missingFromBackup(current: readonly BoxPokemon[], backup: Awaited<ReturnType<typeof parseBackup>>) {
  return current.filter(row => !backup.present.has(row.uid))
}

export interface BackupSelection { name: string, text: string }

/** File and clipboard imports share the same format detection and validation. */
export function readBackupSelection(name: string, contents: string): BackupSelection {
  if (!/\.json$/i.test(name)) throw new Error('请选择 .json 文件')
  const text = contents.trim()
  if (!text) throw new Error('JSON 文件为空，原有内容未修改')
  let parsed: ReturnType<typeof extractList>
  try { parsed = extractList(JSON.parse(text)) }
  catch { throw new Error('文件不是有效的 JSON，请使用 UTF-8 编码的备份文件') }
  if (!parsed.list.length) throw new Error('文件中没有可导入的宝可梦，请检查备份格式与图鉴编号')
  return { name, text }
}
