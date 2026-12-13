import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { collectCompanionLedges } from '../prism/workspace/companionSurfaces'
import { roam } from '../prism/workspace/companionTravel'
import { usePrismPreferences } from '../prism/preferences'

function mockRect(el: Element, rect: { left: number; top: number; width: number; height: number }) {
  const domRect = {
    x: rect.left,
    y: rect.top,
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
    right: rect.left + rect.width,
    bottom: rect.top + rect.height,
    toJSON: () => ({}),
  } as DOMRect
  vi.spyOn(el, 'getBoundingClientRect').mockReturnValue(domRect)
  vi.spyOn(el, 'getClientRects').mockReturnValue([domRect] as unknown as DOMRectList)
}

describe('Spectrum companion multi-component roaming & cross-page flight', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    Object.defineProperty(document.documentElement, 'clientWidth', { value: 1440, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 900, configurable: true })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    document.body.innerHTML = ''
  })

  it('excludes interior card bars (.kw-columns, .pa-table) and tight vertical stacks while preserving outer card roofs', () => {
    document.body.innerHTML = `
      <header class="spectrum-toolbar"></header>
      <main>
        <div class="pa-surface">
          <div class="pa-metrics"><button id="metric-btn" type="button">Tokens</button></div>
          <div class="pa-plot"></div>
          <details class="pa-table"><summary>Daily table</summary></details>
        </div>
        <section class="kw-directory"><div class="kw-columns"></div></section>
        <div class="kw-credential" data-companion-ledge></div>
        <section id="upper-card" class="card"><p id="upper-text">Notice text</p></section>
        <section id="lower-card" class="card"></section>
      </main>
    `
    mockRect(document.querySelector('.spectrum-toolbar')!, { left: 0, top: 0, width: 1440, height: 64 })
    // Tightly stacked cards in separate column/region with only a 16px gap must NOT allow mascots on #lower-card to overlap #upper-card.
    mockRect(document.querySelector('.pa-surface')!, { left: 140, top: 180, width: 540, height: 380 })
    mockRect(document.querySelector('#metric-btn')!, { left: 141, top: 181, width: 220, height: 92 })
    mockRect(document.querySelector('.pa-plot')!, { left: 160, top: 280, width: 480, height: 180 })
    mockRect(document.querySelector('.pa-table')!, { left: 140, top: 515, width: 540, height: 45 })
    mockRect(document.querySelector('.pa-table summary')!, { left: 156, top: 520, width: 120, height: 34 })
    mockRect(document.querySelector('#upper-card')!, { left: 740, top: 180, width: 540, height: 180 })
    mockRect(document.querySelector('#upper-text')!, { left: 764, top: 325, width: 400, height: 24 })
    mockRect(document.querySelector('#lower-card')!, { left: 740, top: 376, width: 540, height: 180 })
    mockRect(document.querySelector('.kw-directory')!, { left: 140, top: 660, width: 720, height: 190 })
    mockRect(document.querySelector('.kw-columns')!, { left: 140, top: 726, width: 720, height: 34 })
    mockRect(document.querySelector('.kw-credential')!, { left: 890, top: 660, width: 410, height: 150 })

    const ledges = collectCompanionLedges()
    const elements = new Set(ledges.map(l => l.element))
    expect(elements.has(document.querySelector('.spectrum-toolbar')!)).toBe(false)
    expect(elements.has(document.querySelector('.pa-surface')!)).toBe(true)
    expect(elements.has(document.querySelector('.pa-table')!)).toBe(false)
    expect(elements.has(document.querySelector('.kw-directory')!)).toBe(true)
    expect(elements.has(document.querySelector('.kw-columns')!)).toBe(false)
    expect(elements.has(document.querySelector('.kw-credential')!)).toBe(true)
    expect(elements.has(document.querySelector('#upper-card')!)).toBe(true)
    expect(elements.has(document.querySelector('#lower-card')!)).toBe(false)
  })

  it('keeps pairwise separation >= 48px on same ledge and shelters immediately when a native <dialog> opens', async () => {
    document.body.innerHTML = `
      <header class="spectrum-toolbar"></header>
      <main>
        <section class="kw-directory"></section>
        <dialog id="optics-dialog"></dialog>
      </main>
      <div id="stage">
        <div data-mascot-id="cat"></div>
        <div data-mascot-id="clawd"></div>
        <div data-mascot-id="dragon"></div>
        <div data-mascot-id="whale"></div>
        <div data-mascot-id="grok"></div>
        <div data-mini-crab="c1"></div>
        <div data-mini-crab="c2"></div>
      </div>
    `
    const stage = document.querySelector<HTMLElement>('#stage')!
    Object.defineProperty(stage, 'clientWidth', { value: 1440, configurable: true })
    mockRect(document.querySelector('.spectrum-toolbar')!, { left: 0, top: 0, width: 1440, height: 64 })
    mockRect(document.querySelector('.kw-directory')!, { left: 140, top: 220, width: 1000, height: 320 })

    const rig = { travel: vi.fn(), park: vi.fn(), notify: vi.fn(), poke: vi.fn(), feed: vi.fn(), setState: vi.fn(), dispose: vi.fn() }
    const world = roam(stage, rig as never)
    const nodes = Array.from(stage.querySelectorAll<HTMLElement>('[data-mascot-id], [data-mini-crab]'))
    const centers = nodes
      .filter(n => !n.hasAttribute('data-sheltered'))
      .map(n => {
        const left = parseFloat(n.style.transform.split('(')[1])
        const mini = n.hasAttribute('data-mini-crab')
        return left + (mini ? 20 : 48)
      })
      .sort((a, b) => a - b)
    for (let i = 1; i < centers.length; i++) {
      expect(centers[i] - centers[i - 1]).toBeGreaterThanOrEqual(48)
    }

    // Mutate [open] on <dialog> as native showModal() does.
    document.querySelector('#optics-dialog')!.setAttribute('open', '')
    await Promise.resolve()
    expect(nodes.every(n => n.hasAttribute('data-sheltered'))).toBe(true)
    world.dispose()
  })

  it('spreads companions across multiple components and launches parabolic flights across route transitions', () => {
    vi.useFakeTimers()
    try {
      document.body.innerHTML = `
        <header class="spectrum-toolbar"></header>
        <div id="page-root">
          <div class="spectrum-pane"></div>
          <div class="po-recent"></div>
          <div class="po-quotas"></div>
          <section class="po-activity"></section>
        </div>
        <div id="stage">
          <div data-mascot-id="cat"></div>
          <div data-mascot-id="clawd"></div>
          <div data-mascot-id="dragon"></div>
          <div data-mascot-id="whale"></div>
        </div>
      `
      const stage = document.querySelector<HTMLElement>('#stage')!
      Object.defineProperty(stage, 'clientWidth', { value: 1440, configurable: true })
      mockRect(document.querySelector('.spectrum-toolbar')!, { left: 0, top: 0, width: 1440, height: 64 })
      mockRect(document.querySelector('.spectrum-pane')!, { left: 150, top: 170, width: 1140, height: 280 })
      mockRect(document.querySelector('.po-recent')!, { left: 150, top: 490, width: 700, height: 180 })
      mockRect(document.querySelector('.po-quotas')!, { left: 900, top: 490, width: 390, height: 180 })
      mockRect(document.querySelector('.po-activity')!, { left: 150, top: 710, width: 1140, height: 140 })

      const rig = {
        travel: vi.fn(),
        park: vi.fn(),
        notify: vi.fn(),
        poke: vi.fn(),
        feed: vi.fn(),
        setState: vi.fn(),
        dispose: vi.fn(),
      }
      const world = roam(stage, rig as never)
      const actors = Array.from(stage.querySelectorAll<HTMLElement>('[data-mascot-id]'))
      const initialYs = new Set(actors.map(a => a.style.transform.split(',')[1]))
      // Companions distribute across more than one vertical tier right away instead of stacking on a single ledge.
      expect(initialYs.size).toBeGreaterThan(1)

      // Simulate navigating to /keys where the old DOM temporarily clears before the destination cards mount.
      const pageRoot = document.querySelector('#page-root')!
      pageRoot.innerHTML = ''
      world.navigate()
      vi.advanceTimersByTime(60)

      pageRoot.innerHTML = `
        <section class="kw-directory"></section>
        <div class="kw-credential" data-companion-ledge></div>
      `
      mockRect(document.querySelector('.kw-directory')!, { left: 140, top: 230, width: 720, height: 320 })
      mockRect(document.querySelector('.kw-credential')!, { left: 900, top: 230, width: 390, height: 165 })

      vi.advanceTimersByTime(220)
      // Every companion must enter parabolic flight ([data-flight]) onto the destination page rather than teleporting.
      expect(actors.every(a => a.hasAttribute('data-flight'))).toBe(true)
      world.dispose()
    } finally {
      vi.useRealTimers()
    }
  })

  it('ignores closed details contents as both perch ledges and obstacles', () => {
    document.body.innerHTML = `
      <header class="spectrum-toolbar"></header>
      <details class="usage-filters">
        <summary>筛选条件</summary>
        <div class="usage-filter-controls">
          <button type="button">刷新</button>
        </div>
      </details>
      <div class="usage-records-surface"></div>
    `
    mockRect(document.querySelector('.spectrum-toolbar')!, { left: 0, top: 0, width: 1440, height: 64 })
    mockRect(document.querySelector('summary')!, { left: 130, top: 180, width: 120, height: 36 })
    // Chromium UA ::details-content can retain non-zero rects on closed details children.
    mockRect(document.querySelector('.usage-filter-controls')!, { left: 130, top: 238, width: 1180, height: 190 })
    mockRect(document.querySelector('.usage-filter-controls button')!, { left: 1120, top: 340, width: 80, height: 36 })
    mockRect(document.querySelector('.usage-records-surface')!, { left: 130, top: 356, width: 1180, height: 400 })

    const ledges = collectCompanionLedges()
    expect(ledges.length).toBe(1)
    expect(ledges[0].element).toBe(document.querySelector('.usage-records-surface'))
    expect(ledges[0].right - ledges[0].left).toBeGreaterThan(1000)
  })

  it('prevents card ledges directly below a .console-pagination bar from overlapping pagination controls', () => {
    document.body.innerHTML = `
      <header class="spectrum-toolbar"></header>
      <div class="console-pagination"><span>1-20</span></div>
      <section class="card"></section>
    `
    mockRect(document.querySelector('.spectrum-toolbar')!, { left: 0, top: 0, width: 1440, height: 64 })
    mockRect(document.querySelector('.console-pagination')!, { left: 130, top: 515, width: 1180, height: 60 })
    mockRect(document.querySelector('.card')!, { left: 130, top: 587, width: 1180, height: 220 })

    const ledges = collectCompanionLedges()
    expect(ledges).toHaveLength(0)
  })

  it('discovers standalone .console-main > .open-section cards when safely below toolbar', () => {
    document.body.innerHTML = `
      <header class="spectrum-toolbar"></header>
      <main class="console-main">
        <section class="open-section" data-testid="security-records"></section>
      </main>
    `
    mockRect(document.querySelector('.spectrum-toolbar')!, { left: 0, top: 0, width: 1440, height: 64 })
    mockRect(document.querySelector('.open-section')!, { left: 130, top: 140, width: 1180, height: 320 })

    const ledges = collectCompanionLedges()
    expect(ledges.length).toBe(1)
    expect(ledges[0].element).toBe(document.querySelector('[data-testid="security-records"]'))
  })

  it('does not pollute global ritel-theme storage when a visitor chose light mode in useSiteTheme', () => {
    localStorage.clear()
    localStorage.setItem('theme', 'light')
    const prefs = usePrismPreferences()
    expect(prefs.night.value).toBe(false)
    expect(localStorage.getItem('ritel-theme')).toBeNull()
    expect(localStorage.getItem('ritel-prism-scheme')).toBeNull()
  })
})
