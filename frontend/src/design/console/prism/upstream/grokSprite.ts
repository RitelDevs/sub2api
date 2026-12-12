// Ritel.SI, 2026-12-11. SPDX-License-Identifier: GPL-3.0-only
// Original Desk Pet sprite strips by Jun Lee, Apache-2.0. See grokbot/LICENSE.
import type { GuestSprite } from './dual-mascot-rig.js'
import manifest from './grokbot/desktop/public/sprites/manifest.json'

const urls = import.meta.glob<string>('./grokbot/desktop/public/sprites/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
})
const { states, frameWidth, frameHeight } = manifest
type State = keyof typeof states
const poses: Record<string, State> = {
  happy: 'juggling', spinHop: 'juggling', jiggle: 'done', pet: 'done',
  feedCoffee: 'done', feedDonut: 'done', wave: 'needs_you', wow: 'needs_you',
  dangle: 'needs_you', balance: 'needs_you', tilt: 'thinking', walk: 'thinking',
  write: 'working', polish: 'working', sleep: 'sleeping', loaf: 'sleeping',
  sulk: 'error', angry: 'error', flat: 'offline',
}

async function loadImage(file: string) {
  const image = new Image()
  image.src = urls[`./grokbot/desktop/public/sprites/${file}`]
  await image.decode()
  return image
}

async function prepareStrips() {
  const strips = new Map<State, HTMLCanvasElement>()
  await Promise.all((Object.keys(states) as State[]).map(async (state) => {
    const { file, accent, frames } = states[state]
    const [body, light] = await Promise.all([loadImage(file), loadImage(accent)])
    const strip = document.createElement('canvas')
    strip.width = frames * frameWidth
    strip.height = frameHeight
    const ctx = strip.getContext('2d')
    if (!ctx) throw new Error('Desk Pet requires a 2D canvas')
    ctx.drawImage(light, 0, 0)
    ctx.globalCompositeOperation = 'source-in'
    ctx.fillStyle = '#2dd4bf'
    ctx.fillRect(0, 0, strip.width, strip.height)
    ctx.globalCompositeOperation = 'destination-over'
    ctx.drawImage(body, 0, 0)
    strips.set(state, strip)
  }))
  return strips
}

let sheets: ReturnType<typeof prepareStrips> | undefined

// Only the decoded strips are shared. Each mounted stage owns its pose clock.
export async function createGrokSprite(): Promise<GuestSprite> {
  sheets ??= prepareStrips().catch((error) => {
    sheets = undefined
    throw error
  })
  const strips = await sheets
  let lastState: State | undefined
  let started = 0
  let painted = ''
  return {
    id: 'grok',
    label: 'Grok Bot',
    draw(canvas, { pose, now, reducedMotion, flip, lift, sqW, sqH, reset }) {
      const state = poses[pose] ?? 'idle'
      if (state !== lastState || reset) {
        lastState = state
        started = now
      }
      const spec = states[state]
      const elapsed = reducedMotion ? 0 : Math.floor((now - started) * spec.fps / 1000)
      const finished = spec.playOnce && elapsed >= spec.frames
      const current = finished ? 'idle' : state
      const index = finished ? 0 : elapsed % spec.frames
      const key = [current, index, flip, lift, sqW, sqH].join('|')
      if (!reset && key === painted) return
      const strip = strips.get(current)
      const ctx = canvas.getContext('2d')
      if (!strip || !ctx) return
      // The other sprites stand at (48, 81) in the rig's 96 x 84 CSS pixel canvas.
      const width = 40 + sqW * 3
      const height = 40 + sqH * 3
      ctx.setTransform(canvas.width / 96, 0, 0, canvas.height / 84, 0, 0)
      ctx.clearRect(0, 0, 96, 84)
      ctx.imageSmoothingEnabled = false
      ctx.translate(48, 82 + lift)
      if (flip) ctx.scale(-1, 1)
      ctx.drawImage(strip, index * frameWidth, 0, frameWidth, frameHeight, -Math.round(width / 2), -height, width, height)
      painted = key
    },
  }
}
