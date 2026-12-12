/** Local declaration for RMvdesi's pure optical renderer. SPDX-License-Identifier: GPL-3.0-only */
export interface WaveField {
  active(): boolean
  advance(seconds: number): void
  disturb(column: number, row: number): void
  skimmer(column: number, row: number, speed: number): void
}
export interface GlyphPalette {
  dark: boolean
  ink: number[]
  wave: number[]
  fontFamily: string
  aura: {
    x: number
    y: number
    radius: number
    strength: number
    active: boolean
  }
}
export interface GlyphField {
  mode: string
  resize(columns: number, rows: number, waves: WaveField): boolean
  draw(time: number, palette: GlyphPalette, still: boolean): void
  needsDraw(time: number, still: boolean): boolean
  busy(): boolean
  triggerLiftoffBurst(x: number, y: number): boolean
  triggerTideSwell(): boolean
  invalidate(): void
  dispose(keepContext?: boolean): void
  setCalmZones(
    zones: Array<{ x: number; y: number; w: number; h: number }>
  ): void
}
export interface HorizonGlow {
  mode: string
  draw(
    time: number,
    options: { dark: boolean; still: boolean; prismStrength: number }
  ): void
  resize(width: number, height: number, dpr: number): void
  invalidate(): void
  dispose(): void
}
declare const core: {
  RIPPLE: { cellWidth: number; cellHeight: number }
  parseCssColorToRgb(css: string): number[] | null
  createWaveField(columns: number, rows: number): WaveField
  createGlyphField(
    canvas: HTMLCanvasElement,
    columns: number,
    rows: number,
    waves: WaveField
  ): GlyphField
  mountBrandHorizonGlow(canvas: HTMLCanvasElement): HorizonGlow
}
export default core
