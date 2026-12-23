<template>
  <div class="lottery-reels" :class="{ 'is-multiple': count > 1, 'is-five': count === 5 }" :aria-busy="spinning">
    <div v-for="(row, index) in rows" :key="index" class="reel-row" :data-row="index" @mouseleave="tooltip = null">
      <div class="reel-pointer" aria-hidden="true"></div>
      <div
        class="reel-window" role="img" :tabindex="row.cards.length && !spinning ? 0 : -1"
        :aria-label="row.done && row.winner ? t('lottery.reelWinner', { name: row.winner.name }) : t('lottery.prizes')"
        :aria-describedby="tooltip?.row === index ? `reel-detail-${index}` : undefined"
        @focus="showCenteredPrize(index)" @blur="tooltip = null" @keydown.esc="tooltip = null"
      >
        <div v-if="row.cards.length" :ref="el => setTrack(el, index)" class="reel-track" :style="{ transform: `translate3d(${-row.offset}px, 0, 0)` }" aria-hidden="true">
          <div
            v-for="(prize, position) in row.cards" :key="position"
            class="reel-card" :class="{ 'is-winner': row.done && position === WINNER_INDEX }"
            :data-prize-id="prize.id" :data-position="position"
            :data-tone="prizeTone(prize, prizes)"
            @mouseenter="!spinning && (tooltip = { row: index, prize })"
          >
            <PrizeIcon :kind="prize.kind" :tone="prizeTone(prize, prizes)" :size="iconSize" />
            <div class="reel-copy">
              <strong class="reel-value" :class="{ 'is-long': detail(prize).length > 10 }">{{ detail(prize) }}</strong>
              <span class="reel-name">{{ prize.name }}</span>
            </div>
          </div>
        </div>
        <p v-else class="reel-empty">{{ t('lottery.noPrizes') }}</p>
      </div>
      <span v-if="count > 1" class="reel-number" aria-hidden="true">{{ index + 1 }}</span>
      <div v-if="tooltip?.row === index" :id="`reel-detail-${index}`" class="reel-tooltip" role="tooltip">
        <strong>{{ detail(tooltip.prize) }}</strong><span>{{ tooltip.prize.name }}</span>
      </div>
    </div>
    <p class="sr-only" role="status">{{ announcement }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import type { ComponentPublicInstance } from 'vue'
import { useI18n } from 'vue-i18n'
import PrizeIcon from './PrizeIcon.vue'
import type { LotteryPrize } from '@/api/lottery'
import { createReel, landingFraction, prizeTone, reelOffset, reelKeyframes, REEL_DURATION, REEL_STAGGER, WINNER_INDEX, type ReelPrize } from './reel'

const props = withDefaults(defineProps<{ prizes: LotteryPrize[]; count?: number }>(), { count: 1 })
const { t, locale } = useI18n()
type Row = { cards: ReelPrize[]; offset: number; done: boolean; winner?: ReelPrize }
const rows = ref<Row[]>([])
const iconSize = computed(() => props.count === 1 ? 48 : props.count === 5 ? 30 : 38)
const spinning = ref(false)
const announcement = ref('')
const tooltip = ref<{ row: number; prize: ReelPrize } | null>(null)
const tracks: (HTMLElement | null)[] = []
const active = new Set<() => void>()
const startOffset = 1000
let disposed = false
let currentSpin: Promise<void> | undefined

function setTrack(el: Element | ComponentPublicInstance | null, index: number) {
  tracks[index] = el instanceof HTMLElement ? el : null
}
function reset() {
  tooltip.value = null
  rows.value = Array.from({ length: props.count }, () => ({ cards: createReel(props.prizes), offset: startOffset, done: false }))
  announcement.value = ''
}
watch(() => props.count, () => { if (!spinning.value) reset() })
watch(() => props.prizes, () => {
  if (!spinning.value && !rows.value.some(row => row.winner)) reset()
}, { immediate: true })
const detail = (p: ReelPrize) => p.kind === 'balance'
  ? `$${new Intl.NumberFormat(locale.value, { maximumFractionDigits: 8 }).format(p.amount)}`
  : p.kind === 'subscription' ? t('lottery.days', { days: p.validity_days }) : t('lottery.textPrize')

function showCenteredPrize(index: number) {
  const row = rows.value[index]
  const track = tracks[index]
  if (!track || spinning.value) return
  const width = track.firstElementChild?.getBoundingClientRect().width || 1
  const gap = Number.parseFloat(getComputedStyle(track).gap) || 8
  // One keyboard stop per reel; focusing it reveals the prize under the pointer.
  const prize = row.winner ?? row.cards[Math.floor(row.offset / (width + gap))]
  if (prize) tooltip.value = { row: index, prize }
}

async function animate(winners: ReelPrize[]) {
  if (disposed || !winners.length) return
  tooltip.value = null
  spinning.value = true
  announcement.value = t('lottery.drawing')
  rows.value = Array.from({ length: props.count }, (_, i) => ({ cards: createReel(props.prizes, winners[i]), offset: startOffset, done: false, winner: winners[i] }))
  await nextTick()
  if (disposed) return
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  await Promise.all(rows.value.map((row, index) => {
    const track = tracks[index]
    const card = track?.firstElementChild as HTMLElement | null
    if (!row.winner || !track || !card) return Promise.resolve()
    const width = card.getBoundingClientRect().width
    const gap = Number.parseFloat(getComputedStyle(track).gap) || 8
    const destination = reelOffset(WINNER_INDEX, width, gap, landingFraction())
    return new Promise<void>(resolve => {
      let animation: Animation | undefined
      let timer: ReturnType<typeof setTimeout> | undefined
      let settled = false
      const finish = () => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        // Write the final transform before cancelling the temporary animation.
        track.style.transform = `translate3d(${-destination}px, 0, 0)`
        row.offset = destination
        row.done = true
        animation?.cancel()
        active.delete(finish)
        resolve()
      }
      active.add(finish)
      if (reduced || typeof track.animate !== 'function') return finish()
      try {
        animation = track.animate(reelKeyframes(startOffset, destination, width), {
          duration: REEL_DURATION, delay: index * REEL_STAGGER, easing: 'linear', fill: 'both',
        })
        animation.finished.then(finish, finish)
        timer = setTimeout(finish, REEL_DURATION + index * REEL_STAGGER + 250)
      } catch { finish() }
    })
  }))
  spinning.value = false
  announcement.value = winners.map(p => t('lottery.reelWinner', { name: p.name })).join(', ')
}
function spinTo(winners: ReelPrize[]) {
  if (currentSpin) return currentSpin
  currentSpin = animate(winners).finally(() => { currentSpin = undefined })
  return currentSpin
}
onBeforeUnmount(() => {
  disposed = true
  active.forEach(finish => finish())
})
defineExpose({ spinTo })
</script>

<style scoped>
/* 每种数量的卡片宽度固定，窗口缩放不会移动已经停下的位置。 */
.lottery-reels { --card-width: 148px; --card-height: 148px; display: grid; gap: 8px; }
.reel-row { position: relative; min-width: 0; }
.reel-window { display: flex; height: calc(var(--card-height) + 24px); align-items: center; overflow: hidden; border-radius: 28px; background: var(--ritel-surface-1); color: var(--ritel-fg); }
.reel-track { position: relative; left: 50%; display: flex; flex-shrink: 0; gap: 8px; will-change: transform; }
.reel-card { --card-bg: var(--ritel-primary-container); --card-fg: var(--ritel-on-primary-container); display: flex; width: var(--card-width); height: var(--card-height); flex-shrink: 0; flex-direction: column; align-items: center; justify-content: center; gap: 8px; padding: 10px; overflow: hidden; border-radius: 22px; background: var(--card-bg); color: var(--card-fg); }
.reel-card[data-tone='orange'] { --card-bg: var(--ritel-orange-container); --card-fg: var(--ritel-on-orange-container); }
.reel-card[data-tone='blue'] { --card-bg: var(--ritel-blue-container); --card-fg: var(--ritel-on-blue-container); }
.reel-card[data-tone='violet'] { --card-bg: var(--ritel-violet-container); --card-fg: var(--ritel-on-violet-container); }
.reel-card[data-tone='leaf'] { --card-bg: var(--ritel-leaf-container); --card-fg: var(--ritel-on-leaf-container); }
.reel-card[data-tone='teal'] { --card-bg: var(--ritel-teal-container); --card-fg: var(--ritel-on-teal-container); }
.reel-card.is-winner { background: var(--ritel-primary); color: var(--ritel-on-primary); }
.reel-copy { display: grid; width: 100%; min-width: 0; text-align: center; }
.reel-copy > * { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.reel-value { font-family: var(--ritel-heading); font-size: 1.5rem; font-weight: 560; font-variation-settings: 'SOFT' 100; line-height: 1.25; }
.reel-value.is-long { font-family: var(--ritel-ui); font-size: .8125rem; font-weight: 600; }
.reel-name { font-size: .8125rem; }
.reel-pointer { position: absolute; z-index: 2; top: -13px; left: 50%; width: 30px; height: 30px; transform: translateX(-50%); background: var(--ritel-dot); clip-path: var(--ritel-shape-cookie4); }
.reel-number { position: absolute; z-index: 1; top: 50%; left: 10px; display: grid; width: 26px; height: 26px; place-items: center; transform: translateY(-50%); border-radius: 50%; background: var(--ritel-surface-4); color: var(--ritel-fg); font-size: .8125rem; font-weight: 700; }
.reel-empty { width: 100%; padding: 8px; text-align: center; color: var(--ritel-muted); }
.is-multiple { --card-width: 184px; --card-height: 64px; }
.is-multiple .reel-window { height: calc(var(--card-height) + 16px); border-radius: 22px; }
.is-multiple .reel-card { flex-direction: row; justify-content: flex-start; padding: 8px 14px; border-radius: 16px; }
.is-multiple .reel-copy { flex: 1; text-align: left; }
.is-multiple .reel-value { font-size: 1.1875rem; }
.is-multiple .reel-pointer { top: -8px; width: 20px; height: 20px; }
.is-five { --card-width: 176px; --card-height: 52px; gap: 6px; }
.is-five .reel-window { height: calc(var(--card-height) + 12px); }
.is-five .reel-value { font-size: 1.0625rem; }
.is-multiple .reel-value.is-long { font-size: .8125rem; }
.reel-tooltip { position: absolute; z-index: 10; bottom: calc(100% + 8px); left: 50%; display: grid; width: max-content; max-width: min(320px, 100%); padding: 10px 18px; transform: translateX(-50%); border-radius: 18px; background: var(--ritel-surface-2); color: var(--ritel-fg); box-shadow: var(--ritel-lift); font-size: .875rem; overflow-wrap: anywhere; pointer-events: none; }
</style>
