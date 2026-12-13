// Ritel.SI, 2026-12-13. SPDX-License-Identifier: GPL-3.0-only
export interface CompanionLedge {
  element: HTMLElement
  left: number
  right: number
  y: number
  priority: number
}

const actorWidth = 52
const actorHeight = 46
const sideClearance = 20

/** Whitelisted primary surfaces only: never toolbars, filter controls, inputs or table rows. */
const SAFE_LEDGE_SELECTOR = '[data-companion-ledge], .spectrum-pane, .pa-surface, .kw-credential'

/** Interactive / heading / filter regions that mascots must never stand over or clip into. */
const OBSTACLE_SELECTOR = [
  '.spectrum-mast',
  '.spectrum-toolbar',
  '.usage-filters',
  '.keys-filters',
  '.pa-header',
  '.pa-toolbar',
  '.workbench-heading',
  '.ag-v2-greeting-row',
  '.kw-notices',
  'dialog[open]',
  '[role="dialog"]',
  '[aria-modal="true"]',
  'h1',
  'h2',
  'button',
  'a[href]',
  'input',
  'select',
  'textarea',
  'summary',
  '[role="button"]',
].join(',')

type Bounds = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>

function freeSpans(edge: CompanionLedge, obstacles: Bounds[]): CompanionLedge[] {
  const segments: CompanionLedge[] = []
  let left = edge.left
  for (const box of obstacles) {
    if (box.left - sideClearance >= edge.right) break
    if (box.right <= box.left || box.bottom <= box.top) continue
    if (box.right + sideClearance <= left) continue
    // An actor standing on edge.y occupies [edge.y - actorHeight, edge.y] vertically.
    if (box.top >= edge.y + 2 || box.bottom <= edge.y - actorHeight - 6) continue
    const right = box.left - sideClearance
    if (right - left >= actorWidth) segments.push({ ...edge, left, right })
    left = Math.max(left, box.right + sideClearance)
    if (edge.right - left < actorWidth) break
  }
  if (edge.right - left >= actorWidth) segments.push({ ...edge, left })
  return segments
}

function isHidden(element: HTMLElement): boolean {
  return element.hidden || element.getClientRects().length === 0
}

/**
 * Fast, deterministic ledge discovery without full-DOM getComputedStyle walks.
 * Restricts companions to primary hero card top edges below the masthead no-fly zone.
 */
export function collectCompanionLedges(): CompanionLedge[] {
  const width = document.documentElement.clientWidth
  const height = window.innerHeight
  if (width < 900 || height < 420) return []

  // Hide companions whenever a modal dialog or open select menu is active.
  if (document.querySelector('dialog[open], [aria-modal="true"]')) return []

  const toolbar = document.querySelector<HTMLElement>('.spectrum-toolbar, .console-chrome')
  const toolbarBottom = toolbar ? Math.max(72, toolbar.getBoundingClientRect().bottom) : 72
  const minSafeY = toolbarBottom + actorHeight + 12
  const maxSafeY = height - 24

  const candidates = document.querySelectorAll<HTMLElement>(SAFE_LEDGE_SELECTOR)
  const rawEdges: CompanionLedge[] = []
  for (const element of candidates) {
    if (isHidden(element)) continue
    const rect = element.getBoundingClientRect()
    if (rect.width < actorWidth + sideClearance * 2 || rect.height < 64) continue
    const y = rect.top
    if (y < minSafeY || y > maxSafeY) continue
    const left = Math.max(sideClearance, rect.left + 12)
    const right = Math.min(width - sideClearance, rect.right - 12)
    if (right - left < actorWidth) continue
    const priority = element.hasAttribute('data-companion-ledge')
      ? 100
      : element.matches('.spectrum-pane')
        ? 95
        : 85
    rawEdges.push({ element, left, right, y, priority })
  }

  if (!rawEdges.length) return []

  const minBandTop = Math.min(...rawEdges.map(e => e.y)) - actorHeight - 10
  const maxBandBottom = Math.max(...rawEdges.map(e => e.y)) + 6
  const obstacles: Bounds[] = []
  for (const node of document.querySelectorAll<HTMLElement>(OBSTACLE_SELECTOR)) {
    // Do not let a whitelisted card container disqualify its own outer top border.
    if (rawEdges.some(edge => edge.element === node)) continue
    const box = node.getBoundingClientRect()
    if (box.width <= 0 || box.height <= 0) continue
    if (box.bottom <= minBandTop || box.top >= maxBandBottom) continue
    obstacles.push(box)
  }
  obstacles.sort((a, b) => a.left - b.left)

  const ledges: CompanionLedge[] = []
  for (const edge of rawEdges.sort((a, b) => b.priority - a.priority)) {
    for (const span of freeSpans(edge, obstacles)) {
      if (ledges.some(other => Math.abs(other.y - span.y) < 4 && other.left <= span.left && other.right >= span.right)) continue
      ledges.push(span)
    }
  }
  return ledges
}
