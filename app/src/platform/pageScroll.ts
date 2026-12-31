export function resetPageScroll() {
  window.scrollTo(0, 0)
}

export function scrollToGallery(id: string) {
  const results = document.getElementById(id)
  if (!results) return
  const tabs = document.querySelector('.pokemon-tabs')
  window.scrollTo(0, Math.max(0, window.scrollY + results.getBoundingClientRect().top - (tabs?.getBoundingClientRect().bottom ?? 0) - 8))
}
