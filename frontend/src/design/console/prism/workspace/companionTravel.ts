// Ritel.SI, 2026-12-12. SPDX-License-Identifier: GPL-3.0-only
import type { MascotRig } from '../upstream/dual-mascot-rig.js'
import { collectCompanionLedges, type CompanionLedge } from './companionSurfaces'

interface Point { x: number; y: number }
interface Seat extends Point { edge: CompanionLedge; offset: number }
interface Flight {
  from: Point
  start: number
  duration: number
  height: number
  launched: boolean
}
interface Actor extends Point {
  id: string
  node: HTMLElement
  mini: boolean
  hasPosition: boolean
  seat?: Seat
  flight?: Flight
  below?: Actor
  holdUntil: number
  lastJump: number
}
interface Grab {
  actor: Actor
  pointer: number
  start: Point
  from: Point
  moved: boolean
  petted: boolean
  timer: number
}

const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(n, high))
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const halfWidth = (actor: Actor) => actor.mini ? 18 : 30
const miniature = '[data-mini-crab]'
const actorSelector = `[data-mascot-id], ${miniature}`

// Keep space for the complete silhouette even when only one side of a ledge is free.
function seatsOn(edge: CompanionLedge, actor: Actor, others: Actor[]) {
  const inset = halfWidth(actor)
  const ranges = [{ left: edge.left + inset, right: edge.right - inset }]
  for (const other of others) {
    const p = other.seat
    if (!p) continue
    if (actor === other || Math.abs(p.y - edge.y) >= 39) continue
    const clearance = inset + halfWidth(other) + 18
    for (let i = ranges.length - 1; i >= 0; i--) {
      const { left, right } = ranges[i]
      if (p.x - clearance >= right || p.x + clearance <= left) continue
      ranges.splice(i, 1, { left, right: p.x - clearance }, { left: p.x + clearance, right })
    }
  }
  return ranges.filter(range => range.right >= range.left)
}

function seatAt(edge: CompanionLedge, x: number): Seat {
  return { edge, x, y: edge.y, offset: edge.y - edge.element.getBoundingClientRect().top }
}

function paint(actor: Actor, squash = 0, tilt = 0) {
  const left = actor.x - (actor.mini ? 20 : 48)
  const top = actor.y - (actor.mini ? 27 : 81)
  const body = squash || tilt ? ` rotate(${tilt}deg) scale(${1 + squash},${1 - squash})` : ''
  actor.node.style.transform = `translate3d(${left.toFixed(2)}px,${top.toFixed(2)}px,0)${body}`
}

export function roam(stage: HTMLElement, rig: MascotRig) {
  const events = new AbortController()
  const { signal } = events
  let actors: Actor[] = []
  let ledges: CompanionLedge[] = []
  let frame = 0
  let measureFrame = 0
  let settleTimer = 0
  let navTimer = 0
  let scrollTimer = 0
  let idleTimer = 0
  let grabbing: Grab | undefined
  let lastActivity = performance.now()
  let lastLayout = 0
  let pageChanged = false
  let navigationStartedAt = 0
  let navigationPendingUntil = 0
  let departingElements = new Set<HTMLElement>()
  let paused = document.hidden
  let parked = false
  let width = document.documentElement.clientWidth
  let height = window.innerHeight

  function findSeat(actor: Actor, others: Actor[], aim?: Point): Seat | undefined {
    let best: CompanionLedge | undefined
    let bestX = 0
    let score = -Infinity
    const hasAlternativeComponent = actor.seat
      ? ledges.some(e => e.element !== actor.seat?.edge.element)
      : false
    for (const edge of ledges) {
      const occupants = others.filter(o => o !== actor && o.seat?.edge.element === edge.element).length
      for (const { left, right } of seatsOn(edge, actor, others)) {
        // Pick a slot, retaining full-width neighbours on narrow surfaces.
        const room = right - left
        const slots = Math.floor(room / (2 * halfWidth(actor) + 2))
        const slot = Math.floor(Math.random() * (slots + 1))
        const x = aim ? clamp(aim.x, left, right) : slots ? left + room * slot / slots : (left + right) / 2
        const point = { x, y: edge.y }
        const travel = actor.hasPosition ? distance(actor, point) : 180
        const sameComponent = actor.seat?.edge.element === edge.element
        const sameLedge = sameComponent && Math.abs((actor.seat?.y ?? 0) - edge.y) < 5
        const crowdedNear = others.some(o => o !== actor && o.seat && Math.abs(o.seat.y - edge.y) < 39 && Math.abs(o.seat.x - x) < 96)
        // Favor hopping onto different, less-crowded components across the page.
        const rank = aim ? -distance(aim, point) :
          Math.random() * 68 +
          edge.priority * 0.32 -
          occupants * 45 -
          (crowdedNear ? 40 : 0) -
          (sameComponent && hasAlternativeComponent ? 74 : 0) -
          (sameLedge ? 26 : 0) -
          (travel < 54 ? 65 : 0) -
          Math.max(0, travel - 680) * 0.045
        if (rank > score) {
          bestX = x
          best = edge
          score = rank
        }
      }
    }
    if (best) return seatAt(best, bestX)
  }

  // A dense table can occupy the entire viewport. Keep the same actors mounted
  // until a real page edge is available, including after a large scroll.
  function shelter(actor: Actor) {
    actor.seat = undefined
    actor.below = undefined
    actor.node.setAttribute('data-sheltered', '')
    if (actor.flight) {
      actor.flight = undefined
      actor.node.removeAttribute('data-flight')
      rig.travel(actor.id, null)
    }
  }

  function land(actor: Actor, seat: Seat) {
    actor.seat = seat
    actor.x = seat.x
    actor.y = seat.y
    actor.hasPosition = true
    actor.flight = undefined
    actor.node.removeAttribute('data-flight')
    actor.node.removeAttribute('data-sheltered')
    rig.travel(actor.id, null)
    paint(actor)
  }

  function jump(actor: Actor, seat: Seat | undefined, cause: 'roam' | 'navigate' | 'reflow' = 'roam') {
    if (!seat) return shelter(actor)
    const airborne = !!actor.flight?.launched
    actor.below = undefined
    actor.hasPosition = true
    actor.node.removeAttribute('data-sheltered')
    const length = distance(actor, seat)
    // A collapsing panel can displace several actors directly below its controls.
    const maxRise = cause === 'reflow' ? 8 : 112
    const rise = Math.max(0, Math.min(28 + length * 0.11, maxRise, Math.min(actor.y, seat.y) - 45))
    const drop = Math.abs(seat.y - actor.y)
    // Solve the parabola from its apex so long downward jumps also start by lifting off.
    const height = (Math.sqrt(rise + drop) + Math.sqrt(rise)) ** 2
    const delay = cause === 'roam' ? 0 : Math.random() * 108
    actor.seat = seat
    actor.flight = {
      from: { x: actor.x, y: actor.y }, height, launched: airborne,
      start: performance.now() + (airborne ? -52 : delay),
      duration: clamp(260 + Math.sqrt(length) * 13, 315, 680),
    }
    actor.node.setAttribute('data-flight', '')
    if (!frame) frame = requestAnimationFrame(tick)
  }

  function tick(now: number) {
    frame = 0
    if (paused) return
    let busy = false
    for (const a of actors) {
      const flight = a.flight
      if (!flight || !a.seat) continue
      const elapsed = now - flight.start
      const t = (elapsed - 52) / flight.duration
      if (t < 0) {
        paint(a, 0.11 * clamp(elapsed / 52, 0, 1))
      } else if (t < 1) {
        if (!flight.launched) {
          flight.launched = true
          rig.travel(a.id, 'spinHop')
        }
        const arc = t * (1 - t)
        const dx = a.seat.x - flight.from.x
        a.x = clamp(flight.from.x + dx * t, 20, width - 20)
        a.y = clamp(flight.from.y + (a.seat.y - flight.from.y) * t - flight.height * arc, 42, height - 3)
        paint(a, -0.055 * Math.sin(t * Math.PI), clamp(dx / 16, -9, 9) * Math.sin(2 * t * Math.PI))
      } else {
        a.x = a.seat.x
        a.y = a.seat.y
        const bounce = (elapsed - 52 - flight.duration) / 128
        if (bounce >= 1) {
          land(a, a.seat)
          continue
        }
        paint(a, 0.16 * Math.sin(bounce * Math.PI * 2) * (1 - bounce))
      }
      busy = true
    }
    if (busy) frame = requestAnimationFrame(tick)
  }

  function readRoster() {
    actors = Array.from(stage.querySelectorAll<HTMLElement>(actorSelector), node => {
      const prior = actors.find(a => a.node === node)
      if (prior) return prior
      return {
        id: node.dataset.mascotId ?? node.dataset.miniCrab!, node, mini: node.matches(miniature),
        hasPosition: false, x: 0, y: 0, lastJump: 0, holdUntil: 0,
      }
    }).sort((a, b) => Number(a.mini) - Number(b.mini))
  }

  function currentLedge(actor: Actor) {
    const seat = actor.seat
    if (pageChanged || !seat) return
    const inset = halfWidth(actor) - 1
    return ledges.find(e => e.element === seat.edge.element && Math.abs(e.y - seat.y) < 6 &&
      seat.x >= e.left + inset && seat.x <= e.right - inset)
  }

  function layout() {
    measureFrame = 0
    if (paused || signal.aborted) return
    width = document.documentElement.clientWidth
    height = window.innerHeight
    // The stage resize observer also wakes a hidden rig when its surface returns.
    ledges = stage.clientWidth ? collectCompanionLedges() : []
    const now = performance.now()
    lastLayout = now
    if (pageChanged && now < navigationPendingUntil) {
      const stillDeparting = departingElements.size > 0 &&
        now - navigationStartedAt < 220 &&
        ledges.length > 0 &&
        ledges.every(e => departingElements.has(e.element))
      // Wait briefly while the incoming route view mounts its perchable cards so
      // companions launch smoothly from their previous positions instead of sheltering & teleporting.
      if (!ledges.length || stillDeparting) {
        settle()
        return
      }
    }
    const booked: Actor[] = []
    const queue: Actor[] = []
    for (const actor of actors) {
      if (actor === grabbing?.actor) continue
      if (actor.hasPosition) {
        actor.x = clamp(actor.x, 25, width - 25)
        actor.y = clamp(actor.y, 43, height - 3)
      }
      const seat = actor.seat
      const base = actor.below
      if (seat && base && actors.includes(base) && !base.flight && base.seat?.edge.element &&
        currentLedge(base) && seat.y > 43 && seat.y < base.y && Math.abs(base.x - seat.x) < 1) {
        booked.push(actor)
        continue
      }
      actor.below = undefined
      const same = currentLedge(actor)
      if (same && seat) {
        actor.seat = seatAt(same, seat.x)
        if (!actor.flight) { actor.y = same.y; paint(actor) }
        booked.push(actor)
      } else {
        queue.push(actor)
      }
    }
    for (const actor of queue) {
      const seat = findSeat(actor, booked, !pageChanged && actor.seat ? actor : undefined)
      if (!seat) { shelter(actor); continue }
      if (!actor.hasPosition) land(actor, seat)
      else if (pageChanged || !actor.seat || distance(actor.seat, seat) > 1) {
        jump(actor, seat, pageChanged || !actor.seat ? 'navigate' : 'reflow')
      } else if (!actor.flight) land(actor, seat)
      booked.push(actor)
    }
    pageChanged = false
    navigationPendingUntil = 0
    departingElements.clear()
    if (!scrollTimer) stage.removeAttribute('data-repositioning')
    // A full viewport of rows can leave every actor sheltered. The rig can
    // release its canvases and heartbeat until scrolling or layout frees a seat.
    const needsParking = !grabbing && !booked.length
    if (needsParking !== parked) {
      parked = needsParking
      rig.park(parked)
      planNext()
    }
  }

  function scheduleLayout() {
    if (paused) return
    // A resized table can put a control under a stationary actor before the next frame.
    stage.toggleAttribute('data-repositioning', true)
    if (!frame && !measureFrame) measureFrame = requestAnimationFrame(layout)
    else settle()
  }
  function settle() {
    if (paused) return
    clearTimeout(settleTimer)
    settleTimer = window.setTimeout(layout, 155)
  }
  function navigate() {
    departingElements = new Set(ledges.map(l => l.element))
    pageChanged = true
    const now = performance.now()
    navigationStartedAt = now
    navigationPendingUntil = now + 900
    lastActivity = now
    const main = document.getElementById('console-main')
    if (main) resize.observe(main)
    if (paused) return
    rig.notify('activity')
    if (!measureFrame) measureFrame = requestAnimationFrame(layout)
    settle()
    clearTimeout(navTimer)
    navTimer = window.setTimeout(() => {
      if (pageChanged) layout()
    }, 260)
    planNext(1650)
  }

  function planNext(delay = 950 + Math.random() * 1050) {
    clearTimeout(idleTimer)
    if (paused || parked) return
    idleTimer = window.setTimeout(() => {
      const now = performance.now()
      if (now - lastActivity > 44000) {
        // Let the rig finish its original yawn and sleep scene, then wake for a new lap.
        idleTimer = window.setTimeout(wake, 14000 + Math.random() * 9000)
        return
      }
      if (!grabbing && !scrollTimer && !stage.ownerDocument.querySelector('dialog[open], [aria-modal="true"]')) {
        if (now - lastLayout > 1400) layout()
        const eligible = actors.filter(a => a.seat && !a.flight && !actors.some(b => b.below === a) &&
          a.holdUntil < now && !a.node.matches(':hover, :focus-visible'))
        // Rotate through the whole group in random order before repeating a character.
        const earliest = Math.min(...eligible.map(a => a.lastJump))
        const pool = eligible.filter(a => a.lastJump === earliest)
        const actor = pool[Math.floor(Math.random() * pool.length)]
        if (actor) {
          actor.lastJump = now
          jump(actor, findSeat(actor, actors))
        }
      }
      planNext()
    }, delay)
  }

  function finishScroll() {
    scrollTimer = 0
    layout()
  }

  function followScroll() {
    if (paused) return
    if (!scrollTimer) stage.toggleAttribute('data-repositioning', true)
    if (!measureFrame) measureFrame = requestAnimationFrame(() => {
      measureFrame = 0
      if (pageChanged) return layout()
      const moving = actors.filter(a => a.seat && a !== grabbing?.actor)
      const positions = moving.map(a => a.seat!.edge.element.getBoundingClientRect().top + a.seat!.offset)
      moving.forEach((a, index) => {
        const y = positions[index]
        if (!a.seat!.edge.element.isConnected || y < 44 || y > height - 1 || Math.abs(y - a.seat!.y) > 80) {
          shelter(a)
          return
        }
        a.seat!.y = y
        if (!a.flight) { a.y = y; paint(a) }
      })
    })
    clearTimeout(scrollTimer)
    scrollTimer = window.setTimeout(finishScroll, 115)
  }

  function wake() {
    if (paused || parked) return
    const now = performance.now()
    if (now - lastActivity > 20000) {
      rig.notify('activity')
      planNext()
    }
    lastActivity = now
  }
  function poke(id: string) {
    const a = actors.find(item => item.id === id)
    if (!a) return
    a.holdUntil = performance.now() + 1800
    if (a.mini) jump(a, findSeat(a, actors))
    else rig.poke(id)
  }
  function target(event: PointerEvent | MouseEvent) {
    const node = (event.target as Element).closest(actorSelector)
    return actors.find(a => a.node === node)
  }
  function down(event: PointerEvent) {
    const actor = target(event)
    if (!actor || grabbing || event.button !== 0 || !event.isPrimary) return
    event.preventDefault()
    if (!actor.mini && event.altKey) { rig.feed(actor.id, 'coffee'); return }
    actor.node.setPointerCapture(event.pointerId)
    actor.holdUntil = performance.now() + 1700
    grabbing = { actor, pointer: event.pointerId, moved: false, petted: false,
      start: { x: event.clientX, y: event.clientY }, from: { x: actor.x, y: actor.y },
      timer: window.setTimeout(() => {
        if (!grabbing || grabbing.moved) return
        grabbing.petted = true
        rig.travel(actor.id, 'pet')
      }, 360),
    }
  }
  function drag(event: PointerEvent) {
    if (!grabbing || grabbing.pointer !== event.pointerId) return
    const { actor, from, start } = grabbing
    const dx = event.clientX - start.x
    const dy = event.clientY - start.y
    if (!grabbing.moved) {
      if (Math.hypot(dx, dy) < 5) return
      clearTimeout(grabbing.timer)
      grabbing.moved = true
      actor.below = undefined
      actor.node.dataset.dragging = '1'
      rig.travel(actor.id, 'dangle')
      for (const rider of actors.filter(b => b.below === actor)) {
        rider.below = undefined
        jump(rider, findSeat(rider, actors))
      }
    }
    actor.x = clamp(from.x + dx, 24, width - 24)
    actor.y = clamp(from.y + dy, 42, height - 3)
    paint(actor, 0, clamp(-event.movementX, -10, 10))
  }
  function release(event?: PointerEvent) {
    if (!grabbing || (event && event.pointerId !== grabbing.pointer)) return
    const { actor, moved, petted, timer } = grabbing
    clearTimeout(timer)
    grabbing = undefined
    delete actor.node.dataset.dragging
    if (!moved) {
      if (!petted && event?.type === 'pointerup') poke(actor.id)
      return
    }
    rig.travel(actor.id, null)
    const base = actors.find(b => b !== actor && !b.flight && b.seat && !actors.some(r => r.below === b) &&
      Math.abs(actor.x - b.x) < 27 && Math.abs(actor.y - b.y + 25) < 20 && b.y > 79)
    if (base?.seat) {
      actor.below = base
      actor.holdUntil = performance.now() + 8000
      const lift = base.mini ? 16 : base.id === 'whale' ? 22 : 25
      land(actor, { ...base.seat, y: base.y - lift, offset: base.seat.offset - lift })
      rig.travel(actor.id, 'pet')
    } else {
      ledges = collectCompanionLedges()
      jump(actor, findSeat(actor, actors, actor))
    }
  }
  function visibility() {
    paused = document.hidden
    rig.park(paused || parked)
    if (paused) {
      clearTimeout(idleTimer)
      clearTimeout(settleTimer)
      clearTimeout(navTimer)
      clearTimeout(scrollTimer)
      cancelAnimationFrame(frame)
      cancelAnimationFrame(measureFrame)
      frame = measureFrame = 0
    } else {
      lastActivity = performance.now()
      finishScroll()
      if (!frame) frame = requestAnimationFrame(tick)
      planNext()
    }
  }

  readRoster()
  layout()
  const resize = new ResizeObserver(scheduleLayout)
  resize.observe(document.body)
  resize.observe(stage)
  const mainEl = document.getElementById('console-main')
  if (mainEl) resize.observe(mainEl)
  const changes = new MutationObserver(records => {
    const external = records.some(r => {
      const target = r.target
      return !(target instanceof Node) || (target !== stage && !stage.contains(target))
    })
    if (!external) return
    if (document.querySelector('dialog[open], [aria-modal="true"]')) {
      layout()
      return
    }
    settle()
  })
  changes.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['open', 'hidden', 'aria-hidden', 'aria-modal', 'aria-expanded'],
  })
  document.addEventListener('toggle', scheduleLayout, { signal, capture: true })
  stage.addEventListener('pointerdown', down, { signal })
  stage.addEventListener('pointermove', drag, { signal })
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    stage.addEventListener(name, release, { signal })
  }
  stage.addEventListener('contextmenu', event => {
    const a = target(event)
    if (a && !a.mini) { event.preventDefault(); rig.feed(a.id, 'donut') }
  }, { signal })
  window.addEventListener('scroll', followScroll, { signal, capture: true, passive: true })
  window.addEventListener('resize', scheduleLayout, { signal })
  window.addEventListener('blur', () => release(), { signal })
  for (const name of ['keydown', 'pointerdown', 'pointermove', 'wheel']) {
    window.addEventListener(name, wake, { signal, capture: true, passive: true })
  }
  document.addEventListener('visibilitychange', visibility, { signal })
  planNext(1350 + Math.random() * 450)
  return {
    poke, navigate,
    setMinis(enabled: boolean) {
      rig.setState({ mascot: enabled ? 'quad-minis' : 'quad' })
      readRoster()
      layout()
    },
    dispose() {
      events.abort()
      resize.disconnect()
      changes.disconnect()
      clearTimeout(grabbing?.timer)
      clearTimeout(idleTimer)
      clearTimeout(settleTimer)
      clearTimeout(navTimer)
      clearTimeout(scrollTimer)
      cancelAnimationFrame(frame)
      cancelAnimationFrame(measureFrame)
      rig.dispose()
    },
  }
}
