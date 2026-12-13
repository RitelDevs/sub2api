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

  it('discovers multiple distinct component ledges per page while excluding toolbar and ignoring inner card buttons', () => {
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
      </main>
    `
    mockRect(document.querySelector('.spectrum-toolbar')!, { left: 0, top: 0, width: 1440, height: 64 })
    mockRect(document.querySelector('.pa-surface')!, { left: 140, top: 180, width: 1160, height: 460 })
    // Internal metric button sits flush at the top inside .pa-surface; it must NOT disqualify the space above .pa-surface.
    mockRect(document.querySelector('#metric-btn')!, { left: 141, top: 181, width: 380, height: 92 })
    mockRect(document.querySelector('.pa-plot')!, { left: 180, top: 340, width: 720, height: 220 })
    mockRect(document.querySelector('.pa-table')!, { left: 140, top: 595, width: 1160, height: 45 })
    mockRect(document.querySelector('.pa-table summary')!, { left: 156, top: 600, width: 120, height: 34 })
    mockRect(document.querySelector('.kw-directory')!, { left: 140, top: 670, width: 720, height: 190 })
    mockRect(document.querySelector('.kw-columns')!, { left: 140, top: 736, width: 720, height: 34 })
    mockRect(document.querySelector('.kw-credential')!, { left: 890, top: 670, width: 410, height: 150 })

    const ledges = collectCompanionLedges()
    const elements = new Set(ledges.map(l => l.element))
    expect(elements.has(document.querySelector('.spectrum-toolbar')!)).toBe(false)
    expect(elements.has(document.querySelector('.pa-surface')!)).toBe(true)
    expect(elements.has(document.querySelector('.pa-table')!)).toBe(true)
    expect(elements.has(document.querySelector('.kw-directory')!)).toBe(true)
    expect(elements.has(document.querySelector('.kw-columns')!)).toBe(true)
    expect(elements.has(document.querySelector('.kw-credential')!)).toBe(true)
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

  it('does not pollute global ritel-theme storage when a visitor chose light mode in useSiteTheme', () => {
    localStorage.clear()
    localStorage.setItem('theme', 'light')
    const prefs = usePrismPreferences()
    expect(prefs.night.value).toBe(false)
    expect(localStorage.getItem('ritel-theme')).toBeNull()
    expect(localStorage.getItem('ritel-prism-scheme')).toBeNull()
  })
})
