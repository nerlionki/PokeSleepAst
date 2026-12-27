/** Mini Program engines may ignore fraction options in toLocaleString. */
export function formatExpectation(value: number): string {
  if (!Number.isFinite(value)) return '—'
  const [whole, fraction] = value.toFixed(2).split('.')
  if (whole === '-0' && fraction === '00') return '0.00'
  return whole!.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + fraction
}
