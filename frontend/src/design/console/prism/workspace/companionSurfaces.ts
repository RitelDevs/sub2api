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
const headClearance = 38
const controlClearance = 52
const sideClearance = 16

/**
 * Whitelisted perchable component surfaces across Spectrum console pages.
 * Strictly outer card roofs — never inner table header bars, footer strips, or toolbar chrome.
 */
const SAFE_LEDGE_SELECTOR = [
  '[data-companion-ledge]',
  // Overview (/dashboard)
  '.spectrum-pane',
  '.po-panel',
  '.po-recent',
  '.po-quotas',
  '.po-activity',
  // Analytics & Records (/usage)
  '.pa-surface',
  '.usage-prism-groups[open]',
  '.usage-records-surface',
  // Keys Workbench & Table (/keys)
  '.kw-directory',
  '.kw-credential',
  '.kw-meta-card',
  '.prism-optics',
  // Shared console data cards & framed sections (/connect, /purchase, /keys?view=table, /profile, /settings/mcp)
  '.open-page > .open-section',
  '.console-main > .open-section',
  '.open-settings-section',
  '.open-record-list',
  '.open-table-container',
  '.table-card',
  '.surface-card',
  '.card',
].join(',')

/**
 * Visible text, headings, controls, open popovers, and adjacent cards that mascots must never overlap.
 */
const OBSTACLE_SELECTOR = [
  '.spectrum-mast',
  '.spectrum-toolbar',
  '.console-chrome',
  '.workspace-panel',
  '.console-dropdown',
  '.pa-toolbar',
  '.pa-period',
  '.workbench-titles',
  '.workbench-actions',
  '.kw-search',
  '.kw-notices',
  '.kw-signature',
  '.spectrum-pane',
  '.po-panel',
  '.po-recent',
  '.po-quotas',
  '.po-activity',
  '.po-quota-head',
  '.spectrum-recent header',
  '.pa-surface',
  '.usage-filter-controls',
  '.usage-prism-groups',
  '.usage-filters summary',
  '.usage-records-surface',
  '.kw-directory',
  '.kw-credential',
  '.kw-meta-card',
  '.prism-optics',
  '.open-section',
  '.open-settings-section',
  '.open-record-list',
  '.console-pagination',
  '.profile-identity',
  '.table-card',
  '.surface-card',
  '.card',
  'dialog[open]',
  '[role="dialog"]',
  '[aria-modal="true"]',
  '[role="menu"]',
  '[role="listbox"]',
  '[role="alert"]',
  '[role="tab"]',
  'h1',
  'h2',
  'h3',
  'p',
  'dt',
  'dd',
  'label',
  'th',
  'button',
  'a[href]',
  'input',
  'select',
  'textarea',
  'summary',
  '[role="button"]',
].join(',')

interface ObstacleBounds {
  element: HTMLElement
  left: number
  right: number
  top: number
  bottom: number
}

const CONTROL_OBSTACLE_SELECTOR = 'h1,h2,h3,button,a[href],input,select,textarea,summary,[role="button"],.pa-toolbar,.workbench-actions,.workbench-titles,.kw-search,.console-pagination'

function freeSpans(edge: CompanionLedge, obstacles: ObstacleBounds[]): CompanionLedge[] {
  const segments: CompanionLedge[] = []
  let left = edge.left
  for (const box of obstacles) {
    if (box.left - sideClearance >= edge.right) break
    if (box.right <= box.left || box.bottom <= box.top) continue
    if (box.right + sideClearance <= left) continue
    if (box.element === edge.element || box.element.contains(edge.element)) continue
    const isDescendant = edge.element.contains(box.element)
    // An actor standing on edge.y occupies [edge.y - actorHeight, edge.y] vertically.
    // Descendants starting at/below edge.y - 3 sit inside the card beneath the actor's feet.
    if (isDescendant && box.top >= edge.y - 3) continue
    const clearance = box.element.matches(CONTROL_OBSTACLE_SELECTOR) ? controlClearance : headClearance
    if (box.top >= edge.y - 2 || box.bottom <= edge.y - clearance) continue
    const right = box.left - sideClearance
    if (right - left >= actorWidth) segments.push({ ...edge, left, right })
    left = Math.max(left, box.right + sideClearance)
    if (edge.right - left < actorWidth) break
  }
  if (edge.right - left >= actorWidth) segments.push({ ...edge, left })
  return segments
}

function isHidden(element: HTMLElement): boolean {
  if (element.hidden || element.getClientRects().length === 0) return true
  const closedDetails = element.closest('details:not([open])')
  if (closedDetails && !element.closest('summary')) return true
  if (typeof getComputedStyle !== 'undefined' && getComputedStyle(element).visibility === 'hidden') return true
  return false
}

/**
 * Checks whether an unannotated container actually renders a card border or distinct surface edge
 * so mascots do not float over transparent flex wrappers.
 */
function hasVisibleRoof(element: HTMLElement): boolean {
  if (element.hasAttribute('data-companion-ledge')) return true
  if (element.matches('.spectrum-pane, .po-panel, .po-activity, .pa-surface, .usage-prism-groups[open], .usage-records-surface, .kw-directory, .kw-credential, .kw-meta-card, .prism-optics, .table-card, .surface-card, .card, .open-settings-section, .open-record-list, .console-main > .open-section')) {
    return true
  }
  if (typeof getComputedStyle === 'undefined') return true
  const style = getComputedStyle(element)
  const borderTop = parseFloat(style.borderTopWidth || '0')
  const bg = style.backgroundColor || ''
  const hasBg = bg !== '' && bg !== 'transparent' && bg !== 'rgba(0, 0, 0, 0)'
  return borderTop > 0 || hasBg
}

/**
 * Fast, deterministic ledge discovery across multiple page components without full-DOM style walks.
 * Keeps companions strictly below the masthead/toolbar no-fly zone and clear of adjacent cards,
 * headings, text, controls, and open menus.
 */
export function collectCompanionLedges(): CompanionLedge[] {
  const width = document.documentElement.clientWidth
  const height = window.innerHeight
  if (width < 900 || height < 420) return []

  // Hide companions whenever a modal dialog or portal overlay is active.
  if (document.querySelector('dialog[open], [aria-modal="true"]')) return []

  const toolbar = document.querySelector<HTMLElement>('.spectrum-toolbar, .console-chrome')
  const toolbarBottom = toolbar ? Math.max(68, toolbar.getBoundingClientRect().bottom) : 68
  const minSafeY = toolbarBottom + actorHeight + 10
  const maxSafeY = height - 18

  const candidates = document.querySelectorAll<HTMLElement>(SAFE_LEDGE_SELECTOR)
  const rawEdges: CompanionLedge[] = []
  for (const element of candidates) {
    if (isHidden(element) || !hasVisibleRoof(element)) continue
    // Ignore nested .open-section rows inside a list or card container.
    if (element.matches('.open-section') && element.parentElement?.closest('.open-record-list, .card, .surface-card')) continue
    const rect = element.getBoundingClientRect()
    if (rect.width < actorWidth + sideClearance * 2 || rect.height < 56) continue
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

  const minBandTop = Math.min(...rawEdges.map(e => e.y)) - controlClearance - 8
  const maxBandBottom = Math.max(...rawEdges.map(e => e.y))
  const obstacles: ObstacleBounds[] = []
  for (const node of document.querySelectorAll<HTMLElement>(OBSTACLE_SELECTOR)) {
    if (isHidden(node)) continue
    const box = node.getBoundingClientRect()
    if (box.width <= 0 || box.height <= 0) continue
    if (box.bottom <= minBandTop || box.top >= maxBandBottom) continue
    obstacles.push({ element: node, left: box.left, right: box.right, top: box.top, bottom: box.bottom })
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
