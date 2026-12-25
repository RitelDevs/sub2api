<template>
  <div class="quota-gauge" :data-state="state">
    <span class="tank" role="img" :aria-label="reading">
      <span class="water" :style="{ height: `${level}%` }" aria-hidden="true">
        <svg v-for="layer in state === 'finite' ? 2 : 0" :key="layer" width="480" height="24" viewBox="0 0 480 24" preserveAspectRatio="none"><path :d="wave" /></svg>
      </span>
      <b v-if="state === 'unlimited'" class="tank-icon" aria-hidden="true">∞</b>
    </span>
    <span v-if="state === 'finite'" class="mark" :style="{ '--level': level / 100 }" aria-hidden="true"><i /></span>
    <div class="amount">
      <span>{{ state === 'finite' ? copy.quotaLeft : copy.quota }}</span>
      <strong class="ritel-number-display">{{ state === 'finite' ? money(left) : state === 'unlimited' ? copy.unlimited : '—' }}</strong>
      <small>{{ caption }}</small>
    </div>
  </div>
</template>

<script lang="ts">
const wave = `M-112 12${' q28 -14 56 0 t56 0'.repeat(6)} V24 H-112 Z`
</script>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatMoney } from '@/utils/consoleDisplay'
import { keyWorkbenchText } from './keyWorkbenchTypes'

const props = defineProps<{ used?: number | null; limit?: number | null }>()
const { locale } = useI18n()
const copy = computed(() => keyWorkbenchText(locale.value))
const known = (value?: number | null) => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null
const used = computed(() => known(props.used))
const limit = computed(() => known(props.limit))
const state = computed(() => limit.value === 0 ? 'unlimited' : limit.value === null || used.value === null ? 'unknown' : 'finite')
const left = computed(() => Math.max(0, (limit.value ?? 0) - (used.value ?? 0)))
const level = computed(() => state.value === 'unlimited' ? 100 : state.value === 'finite' ? left.value / limit.value! * 100 : 0)
const money = (value: number) => formatMoney(value)
const caption = computed(() => [
  used.value === null ? '' : copy.value.quotaUsed(money(used.value)),
  limit.value ? copy.value.quotaLimit(money(limit.value)) : '',
].filter(Boolean).join(locale.value.startsWith('zh') ? '，' : ', '))
const reading = computed(() => state.value === 'finite' ? `${copy.value.quotaLeft} ${Math.round(level.value)}%` : `${copy.value.quota} ${state.value === 'unlimited' ? copy.value.unlimited : '—'}`)
</script>

<style scoped>
.quota-gauge { --tank: 200px; position: relative; display: flex; align-items: center; gap: 28px; }
.tank { position: relative; display: grid; flex: none; width: 116px; height: var(--tank); place-items: center; overflow: hidden; border-radius: 58px 58px 32px 32px; background: var(--ritel-primary-container); }
.water { position: absolute; inset: auto 0 0; background: var(--ritel-primary); transition: height var(--ritel-move-slow); }
.water svg { position: absolute; bottom: calc(100% - 1px); left: 0; max-width: none; fill: var(--ritel-primary); animation: ritel-wave 3.6s linear infinite; }
.water svg:first-child { bottom: calc(100% + 5px); fill: var(--ritel-primary-mid); animation-duration: 5.4s; animation-direction: reverse; }
.water[style*='height: 0%'] { display: none; }
.tank-icon { position: relative; font-size: 3.5rem; line-height: 1; color: var(--ritel-on-primary); }
.mark { position: absolute; left: 92px; bottom: calc(50% - var(--tank) / 2 + var(--level) * (var(--tank) - 48px)); display: grid; width: 48px; height: 48px; place-items: center; background: var(--ritel-surface); clip-path: var(--ritel-shape-cookie9); transition: bottom var(--ritel-move-slow); }
.mark i { width: 38px; height: 38px; background: var(--ritel-dot); clip-path: var(--ritel-shape-cookie9); }
.amount { display: grid; min-width: 0; gap: 2px; }
.amount span, .amount small { color: var(--ritel-muted); font-size: .9375rem; }
.amount strong { font-size: clamp(1.875rem, 2.9vw, 2.75rem); line-height: 1.2; letter-spacing: -.02em; overflow-wrap: anywhere; }
.amount small { font-variant-numeric: tabular-nums; }
</style>
