import { onBeforeUnmount, shallowReactive } from 'vue'
import type { PelicanShowcaseItem } from '@/api/pelicanShowcase'
import { extractPelicanHtml } from '@/utils/pelicanHtml'
import type { PelicanBody } from './pelicanShowcaseFormat'

const MAX_CONCURRENT_BODIES = 4

/** Each gallery owns its queue. IDs from station, public and personal works can overlap. */
export function usePelicanBodies(fetchItem: (id: number) => Promise<PelicanShowcaseItem>) {
  const bodies = shallowReactive<Record<number, PelicanBody>>({})
  const queue: { id: number; pending: PelicanBody }[] = []
  let running = 0
  let alive = true

  function requestBody(id: number) {
    if (!alive || (bodies[id] && bodies[id].status !== 'error')) return
    const pending: PelicanBody = { status: 'loading', html: '' }
    bodies[id] = pending
    queue.push({ id, pending })
    pump()
  }

  function pump() {
    while (alive && running < MAX_CONCURRENT_BODIES && queue.length) {
      const { id, pending } = queue.shift()!
      if (bodies[id] !== pending) continue
      running++
      void fetchItem(id).then(item => {
        if (!alive || bodies[id] !== pending) return
        const html = extractPelicanHtml(item.response_text ?? '')
        bodies[id] = { status: html ? 'ready' : 'invalid', html }
      }).catch(() => {
        if (alive && bodies[id] === pending) bodies[id] = { status: 'error', html: '' }
      }).finally(() => {
        running--
        pump()
      })
    }
  }

  function retainBodies(kept: Set<number>, retryFailed = true) {
    for (const id of Object.keys(bodies).map(Number)) {
      if (!kept.has(id)) delete bodies[id]
      // A card that stayed visible will not report visibility a second time.
      else if (retryFailed && bodies[id].status === 'error') requestBody(id)
    }
  }

  onBeforeUnmount(() => {
    alive = false
    queue.length = 0
  })
  return { bodies, requestBody, retainBodies }
}
