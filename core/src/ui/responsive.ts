/** Dimensions are logical pixels on both platforms. */
export interface ViewportSize {
  width: number
  height: number
  visibleHeight: number
  visibleTop: number
  safeLeft: number
  safeRight: number
  safeBottom: number
}

export interface VirtualGridSize {
  width: number
  height: number
  rowHeight: number
}

/** V6 geometry: measured content width, not device name or orientation. */
export const V6_LAYOUT = {
  pageMaxWidth: 1120,
  narrowWidth: 360,
  narrowGutter: 12,
  pageGutter: 16,
  gap: 14,
  cardMinWidth: 340,
  mainMinWidth: 340,
  detailMinWidth: 260,
} as const

export function pageGutter(width: number): number {
  return width < V6_LAYOUT.narrowWidth ? V6_LAYOUT.narrowGutter : V6_LAYOUT.pageGutter
}

/** Initial page estimate only; measured container width takes precedence for nested panes. */
export function pageContentWidth(size: Pick<ViewportSize, 'width' | 'safeLeft' | 'safeRight'>): number {
  return Math.max(0, Math.min(size.width, V6_LAYOUT.pageMaxWidth) -
    2 * pageGutter(size.width) - Math.max(0, size.safeLeft) - Math.max(0, size.safeRight))
}

/** Convert a measured border box to its usable content width. */
export function contentBoxWidth(borderBoxWidth: number, ...edges: (string | number | undefined)[]): number {
  if (!Number.isFinite(borderBoxWidth)) return 0
  const inset = edges.reduce<number>((sum, edge) => {
    const value = typeof edge === 'number' ? edge : Number.parseFloat(edge ?? '')
    return sum + (Number.isFinite(value) ? Math.max(0, value) : 0)
  }, 0)
  return Math.max(0, borderBoxWidth - inset)
}

/** The same wrapping threshold as .v6-responsive-split. */
export function v6SplitFits(contentWidth: number): boolean {
  return contentWidth >= V6_LAYOUT.mainMinWidth + V6_LAYOUT.detailMinWidth + V6_LAYOUT.gap
}

/** Equal-width rows above a minimum readable card width; a narrow pane always has one column. */
export function v6CardColumns(
  contentWidth: number,
  minWidth: number = V6_LAYOUT.cardMinWidth,
  gap: number = V6_LAYOUT.gap,
): number {
  if (!Number.isFinite(contentWidth) || !Number.isFinite(minWidth) || minWidth <= 0 ||
    !Number.isFinite(gap) || gap < 0) return 1
  return Math.max(1, Math.floor((contentWidth + gap) / (minWidth + gap)))
}

/**
 * Bind these variables to .v6-card-grid once the actual container has been measured.
 * Unlike unconstrained flex-grow, the final partial row retains the same card width.
 * Before measurement the grid simply wraps using the CSS fallback.
 */
export function v6CardGridVariables(
  contentWidth: number,
  minWidth: number = V6_LAYOUT.cardMinWidth,
  gap: number = V6_LAYOUT.gap,
): Record<string, string> {
  const columns = v6CardColumns(contentWidth, minWidth, gap)
  const safeGap = Number.isFinite(gap) && gap >= 0 ? gap : V6_LAYOUT.gap
  return {
    '--v6-card-grow': '0',
    '--v6-card-basis': columns === 1
      ? '100%'
      : `${Math.floor((contentWidth - safeGap * (columns - 1)) / columns)}px`,
    '--v6-card-gap': `${safeGap}px`,
  }
}

export function pokedexColumns(width: number): number {
  if (width < 328) return 2
  if (width < 568) return 3
  return Math.min(6, Math.max(4, Math.floor((width + 8) / 144)))
}

export function viewportVariables(size: ViewportSize): Record<string, string> {
  return {
    '--viewport-width': `${size.width}px`,
    '--viewport-height': `${size.height}px`,
    '--visible-height': `${size.visibleHeight}px`,
    '--visible-top': `${size.visibleTop}px`,
    '--layout-page-max-width': `${V6_LAYOUT.pageMaxWidth}px`,
    '--layout-page-gutter': `${pageGutter(size.width)}px`,
    '--v6-layout-gap': `${V6_LAYOUT.gap}px`,
    '--v6-card-min-width': `${V6_LAYOUT.cardMinWidth}px`,
    '--v6-main-min-width': `${V6_LAYOUT.mainMinWidth}px`,
    '--v6-detail-min-width': `${V6_LAYOUT.detailMinWidth}px`,
  }
}
