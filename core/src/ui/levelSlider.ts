/** Slider coordinates are indexes for discrete choices so gaps in level values are never selectable. */
export function discreteLevelPosition(stops: readonly (number | null)[], value: number | null): number {
  const exact = stops.indexOf(value)
  if (exact !== -1) return exact
  if (value === null || !Number.isFinite(value)) return 0
  let closest = 0
  let distance = Infinity
  stops.forEach((stop, index) => {
    if (stop !== null && Math.abs(stop - value) < distance) {
      closest = index
      distance = Math.abs(stop - value)
    }
  })
  return closest
}

export function discreteLevelValue(stops: readonly (number | null)[], position: number): number | null | undefined {
  if (!stops.length || !Number.isFinite(position)) return undefined
  return stops[Math.min(stops.length - 1, Math.max(0, Math.round(position)))]
}

/**
 * An unbounded integer level control starts with a finite viewport and extends
 * on reaching its right edge. The viewport is not a gameplay limit. Only the
 * numeric range that the existing safe-integer store can represent is bounded.
 */
export function extendedLevelCeiling(min: number, step: number, extendBy: number, value: number | null, previous = min): number {
  const ceiling = Number.MAX_SAFE_INTEGER
  const span = Math.max(step, Math.ceil(extendBy / step) * step)
  const target = typeof value === 'number' && Number.isFinite(value) ? Math.max(min, value) : min
  const covering = min + Math.ceil((target - min) / step) * step
  let next = Math.max(previous, min + span, covering)
  if (target >= next) next += span
  return Math.min(ceiling, next)
}
