/** Local declaration for RMvdesi's visual sprite engine. SPDX-License-Identifier: GPL-3.0-only */
export interface GuestSprite {
  id: string
  label: string
  draw(canvas: HTMLCanvasElement, frame: {
    pose: string
    now: number
    flip: boolean
    reducedMotion: boolean
    lift: number
    sqW: number
    sqH: number
    reset: boolean
  }): void
}

export interface MascotState {
  camp?: string
  mascot?: string
  reducedMotion?: boolean
  streaming?: boolean
  miniPileEnabled?: boolean
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
}
export interface MascotRig {
  setState(state: MascotState): void
  park(value?: boolean): void
  poke(id: string): void
  travel(id: string, pose: 'spinHop' | 'dangle' | 'pet' | null): void
  feed(id: string, item: 'coffee' | 'donut'): boolean
  notify(kind: 'activity'): void
  dispose(): void
}
declare const engine: {
  mountDualMascotStage(
    host: HTMLElement,
    options: MascotState & { guest?: GuestSprite; roaming?: boolean }
  ): MascotRig | null
}
export default engine
