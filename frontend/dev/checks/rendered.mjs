// Runs in the page with Playwright. No imports or outer scope inside this function.
export function inspectRenderedControls() {
  const errors = []
  const visible = selector => Array.from(document.querySelectorAll(selector)).filter(el => el.getClientRects().length)
  const forced = matchMedia('(forced-colors: active)').matches
  for (const select of visible('select:not([multiple])')) {
    if (select.size > 1 || forced) continue
    const style = getComputedStyle(select)
    if (style.appearance !== 'none' || style.backgroundImage === 'none' || parseFloat(style.paddingInlineEnd) < 36) {
      errors.push(`select: ${select.id || select.className} (${style.paddingInlineEnd})`)
    }
  }
  for (const summary of visible('details > summary')) {
    const style = getComputedStyle(summary)
    if (style.listStyleType !== 'none' || getComputedStyle(summary, '::after').maskImage === 'none') {
      errors.push(`summary: ${summary.className}`)
    }
  }
  for (const box of visible('input[type=checkbox]:not(.sr-only,[role=switch])')) {
    if (forced) continue
    const style = getComputedStyle(box)
    if (style.width !== '18px' || style.height !== '18px' || style.appearance !== 'none') {
      errors.push(`checkbox: ${box.id || box.className} (${style.width} × ${style.height})`)
    }
  }
  for (const badge of visible('.badge[data-status]')) {
    const box = badge.getBoundingClientRect()
    const text = document.createRange()
    text.selectNodeContents(badge)
    const line = text.getBoundingClientRect()
    if (box.height > 0 && Math.abs(line.top + line.height / 2 - box.top - box.height / 2) > 3) {
      errors.push(`badge: ${badge.dataset.status}`)
    }
  }
  for (const card of visible('.console-toast-card')) {
    const viewport = card.parentElement.getBoundingClientRect()
    if (viewport.width < document.documentElement.clientWidth || viewport.height < document.documentElement.clientHeight) {
      errors.push('toast: shadow clipped by scroll container')
    }
  }
  return [...new Set(errors)]
}
