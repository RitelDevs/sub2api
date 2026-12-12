/*! Obsidian Prism © 2026 RMvdesi. SPDX-License-Identifier: GPL-3.0-only.
 * Home Studio's wave/glyph composition adapted for a single Vue-owned surface, 2026-12-02. */
import core, {
  type GlyphField,
  type GlyphPalette,
  type WaveField
} from './ripple-core.js'

export function mountHorizon(
  host: HTMLElement,
  canvas: HTMLCanvasElement,
  glowCanvas: HTMLCanvasElement,
  pointerArea: HTMLElement
) {
  const glow = core.mountBrandHorizonGlow(glowCanvas)
  const metrics = core.RIPPLE
  let waves: WaveField | undefined
  let field: GlyphField | undefined
  let columns = 0
  let rows = 0
  let frame = 0
  let lastFrame = 0
  let lastInteraction = 0
  let lastSkim: { x: number; y: number; time: number } | undefined
  let skimDistance = 0
  let still = false
  let active = true
  let dirty = true
  const aura = { x: 0, y: 0, radius: 230, strength: 0, active: false }
  let colors: GlyphPalette

  function refreshColors() {
    const surface = getComputedStyle(host)
    const dark = host.dataset.theme === 'dark'
    colors = {
      dark,
      ink:
        core.parseCssColorToRgb(
          surface.getPropertyValue('--ag-v2-ripple-ink')
        ) || (dark ? [146, 148, 156] : [120, 122, 132]),
      wave:
        core.parseCssColorToRgb(
          surface.getPropertyValue('--ag-v2-ripple-wave')
        ) || (dark ? [214, 218, 228] : [74, 80, 96]),
      fontFamily:
        surface.getPropertyValue('--ag-v2-font-mono').trim() || 'monospace',
      aura
    }
    dirty = true
    field?.invalidate()
    glow.invalidate()
    wake()
  }

  function draw(now: number) {
    frame = 0
    if (!active || !field || !waves || document.hidden) return
    if (columns * rows > 4200 && now - lastFrame < 28 && !dirty) {
      wake()
      return
    }
    const dt = Math.min(0.05, Math.max(0.001, (now - lastFrame) / 1000))
    lastFrame = now
    if (aura.active && now - lastInteraction > 240) {
      aura.strength = Math.max(0, 1 - (now - lastInteraction - 240) / 620) ** 2
      aura.active = aura.strength > 0
      field.invalidate()
    }
    glow.draw(now, { dark: colors.dark, still, prismStrength: 1 })
    if (!still && waves.active()) waves.advance(dt)
    if (dirty || field.needsDraw(now, still)) field.draw(now, colors, still)
    dirty = false
    if (!still && (field.busy() || waves.active() || aura.active)) wake()
  }

  function wake() {
    if (active && !document.hidden && !frame)
      frame = requestAnimationFrame(draw)
  }

  function measure(resuming = false) {
    const rect = canvas.getBoundingClientRect()
    if (!rect.width || !rect.height || !active) return
    const nextColumns = Math.max(16, Math.floor(rect.width / metrics.cellWidth))
    const nextRows = Math.max(8, Math.floor(rect.height / metrics.cellHeight))
    const gridChanged = nextColumns !== columns || nextRows !== rows
    glow.resize(rect.width, rect.height, Math.min(devicePixelRatio || 1, 1.5))
    // ResizeObserver's first notification and restoring a tab can repeat the
    // current size. Reuse the shader, glyph atlas and waves across those events.
    if (!field || gridChanged) {
      columns = nextColumns
      rows = nextRows
      canvas.width = Math.round(columns * metrics.cellWidth)
      canvas.height = Math.round(rows * metrics.cellHeight)
      waves = core.createWaveField(columns, rows)
      if (!field?.resize(columns, rows, waves)) {
        field?.dispose(true)
        field = core.createGlyphField(canvas, columns, rows, waves)
        host.dataset.renderer = `${glow.mode}/${field.mode}`
      }
    }
    if (!still && (gridChanged || resuming)) field.triggerTideSwell()
    const greeting = pointerArea
      .querySelector('[data-testid="home-greeting"], h1')
      ?.getBoundingClientRect()
    field.setCalmZones(
      greeting
        ? [
            {
              x: greeting.left - rect.left - 28,
              y: greeting.top - rect.top - 14,
              w: greeting.width + 56,
              h: greeting.height + 28
            }
          ]
        : []
    )
    refreshColors()
  }

  function leave() {
    lastSkim = undefined
    skimDistance = 0
    if (!aura.active) return
    aura.active = false
    aura.strength = 0
    field?.invalidate()
    dirty = true
    wake()
  }

  function pointer(event: PointerEvent) {
    if (!active || still || !field || !waves) return
    const rect = canvas.getBoundingClientRect()
    const x = event.clientX - rect.left,
      y = event.clientY - rect.top
    if (x < 0 || y < 0 || x > rect.width || y > rect.height) {
      leave()
      return
    }
    const column = Math.floor(x / metrics.cellWidth),
      row = Math.floor(y / metrics.cellHeight)
    lastInteraction = performance.now()
    if (event.type === 'pointerdown' && event.target instanceof Element && event.target.closest('button, a')) {
      field.triggerLiftoffBurst(x / rect.width, y / rect.height)
    } else if (event.type === 'pointerdown') waves.disturb(column, row)
    else {
      const now = lastInteraction
      if (lastSkim) {
        const distance = Math.hypot(x - lastSkim.x, y - lastSkim.y)
        const speed = distance / Math.max(0.004, (now - lastSkim.time) / 1000)
        if (speed >= 220) {
          skimDistance += distance
          if (skimDistance >= 42) {
            skimDistance = Math.min(20, skimDistance - 42)
            waves.skimmer(
              column,
              row,
              Math.max(0.05, Math.min(1, (speed - 220) / 1800))
            )
          }
        } else skimDistance *= 0.85
      }
      lastSkim = { x, y, time: now }
    }
    Object.assign(aura, { x, y, active: true, strength: 1 })
    field.invalidate()
    dirty = true
    wake()
  }

  const observer = new ResizeObserver(() => measure())
  observer.observe(canvas)
  pointerArea.addEventListener('pointermove', pointer, { passive: true })
  pointerArea.addEventListener('pointerdown', pointer, { passive: true })
  pointerArea.addEventListener('pointerleave', leave, { passive: true })
  measure()
  return {
    refresh(reduced: boolean, visible: boolean) {
      still = reduced
      const wasActive = active
      active = visible
      if (still || !active) leave()
      if (!visible) {
        cancelAnimationFrame(frame)
        frame = 0
        return
      }
      if (!wasActive) measure(true)
      else refreshColors()
    },
    dispose() {
      active = false
      observer.disconnect()
      cancelAnimationFrame(frame)
      pointerArea.removeEventListener('pointermove', pointer)
      pointerArea.removeEventListener('pointerdown', pointer)
      pointerArea.removeEventListener('pointerleave', leave)
      field?.dispose()
      glow.dispose()
    }
  }
}
