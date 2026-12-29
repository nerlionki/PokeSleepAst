export async function measureBoxRows(id: string): Promise<number[]> {
  const rows = document.getElementById(id)?.querySelectorAll('.box-window-row')
  return rows ? Array.from(rows, row => row.getBoundingClientRect().height) : []
}

export function boxScrollOffset(event: Event) {
  return (event.currentTarget as HTMLElement).scrollTop
}
