// Ritel.SI, 2026-12-12. SPDX-License-Identifier: GPL-3.0-only
export interface CompanionLedge {
  element: HTMLElement | null
  left: number
  right: number
  y: number
  priority: number
}

const actorWidth = 50
const actorHeight = 44
// The whale's widest tail spans 12 grid units from its centre. Reserve its
// overhang beyond the 24px body, plus a clear 4px gutter beside text.
const sideClearance = 12 * 3 - 24 + 4
const partySize = 5
const stride = 56
const skip = [
  '.companion-world', '.prism-backdrop', '.prism-wallpaper', '.spectrum-sky', '.spectrum-glass',
  '.sr-only', '[hidden]', 'script', 'style', 'template',
].join(',')
const controls = [
  'a[href]', 'button', 'input', 'select', 'textarea', 'summary', '[role="button"]', '[role="tab"]',
  '[role="switch"]', '[role="link"]', '[contenteditable="true"]', '.cursor-pointer',
].join(',')
const solid = [
  'table', 'pre', 'iframe', 'video', 'canvas', 'img', '[role="grid"]', '.kw-list', '.request-rows',
  '.spend-chart', '.ag-v2-heatmap', '.pa-plot', '.access-options',
].join(',')
const panels = [
  '.card', '.pa-surface', '.access-editor', '.kw-credential', '.kw-directory', '.table-card',
  '.material-data-surface', '.spectrum-toolbar', '.masthead', '.prism-optics', '.ag-v2-bento-chassis',
  '.prism-command',
].join(',')

type Bounds = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>

function intersect(box: Bounds, clip: Bounds): Bounds {
  return {
    left: Math.max(box.left, clip.left), right: Math.min(box.right, clip.right),
    top: Math.max(box.top, clip.top), bottom: Math.min(box.bottom, clip.bottom),
  }
}

// Keep both sides of a divider when only the middle is occupied by a label.
function freeSpans(edge: CompanionLedge, obstacles: Bounds[]) {
  const segments: CompanionLedge[] = []
  let left = edge.left
  for (const box of obstacles) {
    if (box.left >= edge.right) break
    if (box.right <= box.left || box.bottom <= box.top || box.right <= left) continue
    if (box.top >= edge.y - 0.5 || box.bottom <= edge.y - actorHeight) continue
    const right = box.left - sideClearance
    if (right - left >= actorWidth) segments.push({ ...edge, left, right })
    left = Math.max(left, box.right + sideClearance)
    if (edge.right - left < actorWidth) break
  }
  if (edge.right - left >= actorWidth) segments.push({ ...edge, left })
  return segments
}

/** Measure on layout changes. Coordinates are viewport pixels, before the actor's half-width inset. */
export function collectCompanionLedges(): CompanionLedge[] {
  const edges: CompanionLedge[] = []
  const shelves: CompanionLedge[] = []
  const obstacles: Bounds[] = []
  const width = document.documentElement.clientWidth
  const height = window.innerHeight
  const text = document.createRange()
  let toolbarBottom = 0
  // One viewport only. Tables and charts are indivisible, even on very large accounts.
  let budget = 700

  function add(element: HTMLElement, box: Bounds, y: number, priority: number) {
    if (y < actorHeight + 3 || y > height - 3 || y < box.top || y > box.bottom) return
    const left = Math.max(sideClearance, box.left)
    const right = Math.min(width - sideClearance, box.right)
    if (right - left >= actorWidth) edges.push({ element, left, right, y, priority })
  }

  function visit(element: HTMLElement, clip: Bounds) {
    budget--
    if (element.matches(skip)) return
    const raw = element.getBoundingClientRect()
    const box = intersect(raw, clip)
    if (raw.width && raw.height && (box.right <= box.left || box.bottom <= box.top)) return
    const style = getComputedStyle(element)
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return

    const interactive = element.matches(controls)
    const header = element.matches('h1, h2, h3')
    if (element.matches('.spectrum-pane')) add(element, box, raw.top, 100)
    else if (element.hasAttribute('data-companion-ledge')) add(element, box, raw.top, 90)
    else if (element.matches(panels)) add(element, box, raw.top, 80)
    else if (element.matches('hr, table, .pa-plot, .request-rows') || parseFloat(style.borderTopWidth) > 0) {
      add(element, box, raw.top, 60)
    } else if (style.backgroundColor !== 'rgba(0, 0, 0, 0)' && parseFloat(style.borderRadius) > 0) {
      add(element, box, raw.top, 50)
    }
    if (parseFloat(style.borderBottomWidth) > 0) add(element, box, raw.bottom, 40)

    if (interactive || element.matches(solid) || (element.childElementCount > 100 && element !== document.body)) {
      obstacles.push(box)
      return
    }
    const floating = style.position === 'fixed' || style.position === 'sticky'
    // A sticky summary has a dedicated, opaque strip above its bottom rule. Rows scrolling
    // behind it must not disqualify that space. The entire bar still blocks other perches.
    if (floating && element.hasAttribute('data-companion-shelf') && parseFloat(style.paddingBottom) >= actorHeight &&
      raw.bottom === box.bottom && raw.bottom <= height - 3 && raw.bottom > toolbarBottom + actorHeight) {
      shelves.push({ element, left: box.left, right: box.right, y: raw.bottom - 1, priority: 90 })
    }
    if (floating && raw.height < height) {
      obstacles.push(box)
      if (box.top < 48 && box.bottom < height / 3 && box.right - box.left > width / 2) {
        toolbarBottom = Math.max(toolbarBottom, box.bottom)
      }
    }
    if (element.matches('details:not([open])')) {
      const summary = element.querySelector('summary')
      if (summary) visit(summary, clip)
      return
    }
    const inner = style.overflow === 'visible' || style.display === 'contents' || element === document.body ? clip : box
    // Text ranges leave whitespace usable even when a heading or label fills the row.
    for (let child = element.firstChild; child && budget > 0; child = child.nextSibling) {
      if (child instanceof HTMLElement) visit(child, inner)
      else if (child instanceof SVGElement) obstacles.push(intersect(child.getBoundingClientRect(), inner))
      else if (child.nodeType === Node.TEXT_NODE && child.nodeValue?.trim()) {
        text.selectNodeContents(child)
        const rawInk = text.getBoundingClientRect()
        const ink = intersect(rawInk, inner)
        obstacles.push(ink)
        if (header) add(element, ink, rawInk.top, 30)
      }
    }
  }

  visit(document.body, { left: 0, right: width, top: 0, bottom: height })
  obstacles.sort((a, b) => a.left - b.left)
  const ledges: CompanionLedge[] = shelves
  for (const edge of edges.sort((a, b) => b.priority - a.priority)) {
    for (const span of freeSpans(edge, obstacles)) {
      if (ledges.some(other => Math.abs(other.y - span.y) < 3 && other.left <= span.left && other.right >= span.right)) continue
      ledges.push(span)
    }
  }
  // A dense list can scroll every visible edge out of view. Use only unoccupied
  // strips adjacent to the viewport or navigation when the party cannot fit.
  const capacity = (span: CompanionLedge) => 1 + Math.floor((span.right - span.left - actorWidth) / stride)
  let spaces = ledges.reduce((sum, span) => sum + capacity(span), 0)
  for (const y of [height - 5, toolbarBottom + actorHeight + 4]) {
    if (spaces >= partySize) break
    if (y < actorHeight || y >= height || ledges.some(ledge => Math.abs(ledge.y - y) < 3)) continue
    const spans = freeSpans({ element: null, left: sideClearance, right: width - sideClearance, y, priority: 0 }, obstacles)
    ledges.push(...spans)
    spaces += spans.reduce((sum, span) => sum + capacity(span), 0)
  }
  return ledges
}
