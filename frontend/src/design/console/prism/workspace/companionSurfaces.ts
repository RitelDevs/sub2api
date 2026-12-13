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
const sideClearance = 16

/**
 * Whitelisted perchable component surfaces across Spectrum console pages.
 * Never includes the RITEL.SI masthead, top navigation toolbar, popovers, or inputs.
 */
const SAFE_LEDGE_SELECTOR = [
  '[data-companion-ledge]',
  // Overview (/dashboard)
  '.spectrum-pane',
  '.po-recent',
  '.po-quotas',
  '.po-activity',
  // Analytics & Records (/usage)
  '.pa-surface',
  '.pa-table',
  '.usage-prism-groups[open]',
  '.usage-filter-controls',
  // Keys Workbench & Table (/keys)
  '.kw-directory',
  '.kw-columns',
  '.kw-credential',
  '.prism-optics',
  // Shared console data cards & tables (/connect, /purchase, /keys?view=table, /usage?view=records)
  '.open-table-container',
  '.table-card',
  '.card',
].join(',')

/**
 * Visible text, headings, and interactive controls that mascots must never stand over or clip into.
 * Avoid full-width layout flex wrappers here so open air beside headings remains perchable.
 */
const OBSTACLE_SELECTOR = [
  '.spectrum-mast',
  '.spectrum-toolbar',
  '.console-chrome',
  '.pa-toolbar',
  '.pa-period',
  '.workbench-titles',
  '.workbench-actions',
  '.kw-search',
  '.kw-notices',
  '.kw-signature',
  'dialog[open]',
  '[role="dialog"]',
  '[aria-modal="true"]',
  '[role="alert"]',
  '[role="tab"]',
  'h1',
  'h2',
  'h3',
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
    // Ignore internal controls at/below edge.y and controls completely above the actor's head.
    if (box.top >= edge.y - 3 || box.bottom <= edge.y - actorHeight + 2) continue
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
 * Fast, deterministic ledge discovery across multiple page components without full-DOM getComputedStyle walks.
 * Keeps companions strictly below the masthead/toolbar no-fly zone while unlocking multi-card roaming.
 */
export function collectCompanionLedges(): CompanionLedge[] {
  const width = document.documentElement.clientWidth
  const height = window.innerHeight
  if (width < 900 || height < 420) return []

  // Hide companions whenever a modal dialog is active.
  if (document.querySelector('dialog[open], [aria-modal="true"]')) return []

  const toolbar = document.querySelector<HTMLElement>('.spectrum-toolbar, .console-chrome')
  const toolbarBottom = toolbar ? Math.max(68, toolbar.getBoundingClientRect().bottom) : 68
  const minSafeY = toolbarBottom + actorHeight + 10
  const maxSafeY = height - 18

  const candidates = document.querySelectorAll<HTMLElement>(SAFE_LEDGE_SELECTOR)
  const rawEdges: CompanionLedge[] = []
  for (const element of candidates) {
    if (isHidden(element)) continue
    const rect = element.getBoundingClientRect()
    const minHeight = element.matches('.kw-columns, .pa-table') ? 28 : 56
    if (rect.width < actorWidth + sideClearance * 2 || rect.height < minHeight) continue
    const y = rect.top
    if (y < minSafeY || y > maxSafeY) continue
    const left = Math.max(sideClearance, rect.left + 10)
    const right = Math.min(width - sideClearance, rect.right - 10)
    if (right - left < actorWidth) continue
    const priority = element.hasAttribute('data-companion-ledge') || element.matches('.spectrum-pane, .pa-surface, .kw-directory')
      ? 92
      : 88
    rawEdges.push({ element, left, right, y, priority })
  }

  if (!rawEdges.length) return []

  const minBandTop = Math.min(...rawEdges.map(e => e.y)) - actorHeight - 6
  const maxBandBottom = Math.max(...rawEdges.map(e => e.y))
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
      if (ledges.some(other => Math.abs(other.y - span.y) < 5 && other.left <= span.left && other.right >= span.right)) continue
      ledges.push(span)
    }
  }
  return ledges
}
