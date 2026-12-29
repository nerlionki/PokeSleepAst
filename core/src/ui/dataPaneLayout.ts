import { V6_LAYOUT, v6CardColumns } from './responsive'

/** The actual content width and current font scale determine data-pane geometry. */
export function dataPaneGeometry(width: number, fontSize: number) {
  const scale = Number.isFinite(fontSize) ? Math.max(1, fontSize / 16) : 1
  const main = Math.ceil(V6_LAYOUT.mainMinWidth * scale)
  const detail = Math.ceil(V6_LAYOUT.detailMinWidth * scale)
  const wide = width >= main + detail + V6_LAYOUT.gap
  const iconColumns = width > 0 ? Math.min(wide ? 6 : 3, v6CardColumns(width, Math.ceil(104 * scale), 8)) : 3
  return { main, detail, wide, iconColumns }
}

/** Preserve original catalog order, reading down the first column then the next. */
export function orderedPaneColumns<T>(rows: readonly T[], wide: boolean): readonly T[][] {
  if (!wide || rows.length < 2) return [rows.slice()]
  const halfway = Math.ceil(rows.length / 2)
  return [rows.slice(0, halfway), rows.slice(halfway)]
}
