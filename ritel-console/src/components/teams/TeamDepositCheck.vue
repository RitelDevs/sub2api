<template>
  <section
    class="space-y-3 rounded-[22px] bg-surface-2 p-5"
    aria-live="polite"
    data-testid="deposit-check"
  >
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex flex-wrap items-baseline gap-2">
        <span class="font-medium">{{ t('teams.billing.depositFunds.available') }}</span>
        <strong class="ritel-number-display text-2xl" data-testid="deposit-available">
          {{ preview && !blocked ? usd(preview.available) : '—' }}
        </strong>
      </div>
      <button
        type="button"
        class="btn btn-ghost btn-sm"
        :disabled="loading || busy"
        data-testid="deposit-refresh"
        @click="refresh()"
      >
        {{ loading && !preview ? t('common.loading') : t('teams.billing.recheck') }}
      </button>
    </div>
    <p v-if="failed" class="input-error-text" role="alert">{{ t('teams.billing.previewError') }}</p>
    <template v-if="preview">
      <dl class="space-y-1.5 tabular-nums">
        <div v-for="[label, value] in rows" :key="label" class="flex justify-between gap-3">
          <dt class="text-muted">{{ label }}</dt>
          <dd class="shrink-0 font-medium">{{ value }}</dd>
        </div>
      </dl>
      <div v-if="blocked" class="space-y-1 font-semibold" role="alert">
        <p v-if="preview.frozen_mismatch">{{ t('teams.billing.depositFunds.mismatch') }}</p>
        <p v-if="preview.billing_mismatch">{{ t('teams.billing.depositFunds.billingMismatch') }}</p>
      </div>
      <div v-if="waiting || preview.review_requests" class="space-y-1 text-sm text-muted">
        <p v-if="waiting">{{ t('teams.billing.depositFunds.waiting', { count: preview.waiting_requests }) }}</p>
        <p v-if="legacy" data-testid="deposit-legacy">{{ t('teams.billing.depositFunds.legacy', { count: legacy }) }}</p>
        <p v-if="preview.review_requests > legacy">{{ t('teams.billing.depositFunds.review', { count: preview.review_requests - legacy }) }}</p>
        <p v-if="preview.estimated_amount">{{ t('teams.billing.depositFunds.estimateHint') }}</p>
      </div>
      <p v-if="!blocked && amount > limit" class="input-error-text" role="alert">
        {{ t('teams.billing.depositFunds.exceeds', { amount: usd(limit) }) }}
      </p>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { teamsAPI } from '@/api/teams'
import type { TeamDepositPreview } from '@/types/teams'

const props = defineProps<{ teamId: number; amount: number; busy: boolean }>()
const preview = defineModel<TeamDepositPreview | null>({ required: true })
const { t } = useI18n()
const failed = ref(false)
const loading = ref(false)
const waiting = computed(() => (preview.value?.waiting_requests ?? 0) > 0)
const legacy = computed(() => Math.min(preview.value?.legacy_review_requests ?? 0, preview.value?.review_requests ?? 0))
const blocked = computed(() => preview.value?.frozen_mismatch || preview.value?.billing_mismatch)
const limit = computed(() => preview.value?.available ?? 0)
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 8 })
const usd = (value: number) => currency.format(value)
const rows = computed(() => {
  const p = preview.value
  if (!p) return []
  const lines = [[t('teams.billing.depositFunds.personal'), usd(p.balance)]]
  if (p.frozen_balance) lines.push([t('teams.billing.depositFunds.frozen'), usd(p.frozen_balance)])
  if (p.pending_debits) lines.push([t('teams.billing.depositFunds.pending'), usd(p.pending_debits)])
  if (p.reserved_amount > 0 || (p.active_requests && !waiting.value && !p.review_requests && !blocked.value)) {
    const label = waiting.value || p.review_requests || blocked.value
      ? t('teams.billing.depositFunds.reserved')
      : t('teams.billing.depositFunds.requests', { count: p.active_requests })
    lines.push([label, usd(p.reserved_amount)])
  }
  if (p.estimated_amount) lines.push([t('teams.billing.depositFunds.estimated'), usd(p.estimated_amount)])
  if (!blocked.value && props.amount > 0 && props.amount <= p.available) {
    lines.push([t('teams.billing.depositFunds.remaining'), usd(p.balance - props.amount)])
  }
  return lines
})

let request: AbortController | undefined
let timer: ReturnType<typeof setTimeout> | undefined
function stop() {
  clearTimeout(timer)
  request?.abort()
  loading.value = false
}

async function refresh(background = false) {
  stop()
  if (props.busy) return
  const controller = new AbortController()
  request = controller
  failed.value = false
  loading.value = true
  if (!background) preview.value = null
  try {
    const data = await teamsAPI.depositPreview(props.teamId, controller.signal)
    if (controller.signal.aborted) return
    preview.value = data
    if (data.waiting_requests && !data.billing_mismatch && !data.frozen_mismatch) {
      timer = setTimeout(() => refresh(true), 3000)
    }
  } catch {
    if (controller.signal.aborted) return
    preview.value = null
    failed.value = true
  } finally {
    if (!controller.signal.aborted) loading.value = false
  }
}

watch(() => props.teamId, () => {
  void refresh()
}, { immediate: true })
watch(() => props.busy, (busy) => {
  if (busy) stop()
  else void refresh()
})
onBeforeUnmount(stop)
</script>
