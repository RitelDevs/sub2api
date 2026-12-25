<template>
  <section class="balance" :class="{ compact }" :aria-label="t('payment.currentBalance')">
    <div class="balance-figure">
      <p class="flex items-center gap-2 font-semibold">{{ t('payment.currentBalance') }}<slot name="badge" /></p>
      <strong class="ritel-number-display" data-testid="billing-balance">{{ Number.isFinite(balance) ? formatMoney(balance) : '—' }}</strong>
    </div>
    <slot name="metrics" />
    <div v-if="$slots.default" class="balance-actions"><slot /></div>
  </section>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { formatMoney } from '@/utils/consoleDisplay'

defineProps<{ balance?: number; compact?: boolean }>()
const { t } = useI18n()
</script>

<style scoped>
.balance { position: relative; isolation: isolate; display: flex; flex-wrap: wrap; align-items: center; gap: 16px 36px; padding: 22px 28px; border-radius: var(--ritel-radius-card); background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); overflow-wrap: anywhere; }
.balance::before { content: ''; position: absolute; z-index: -1; inset: 0; border-radius: inherit; background: var(--ritel-primary-mid); clip-path: circle(130px at 97% 0%); opacity: .5; }
.balance-figure { min-width: 0; }
.balance-figure strong { display: block; font-size: clamp(2.25rem, 4vw, 3.5rem); line-height: 1.1; letter-spacing: -.03em; }
.compact .balance-figure { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 4px 16px; }
.compact strong { font-size: 1.625rem; }
.balance-actions { margin-inline-start: auto; display: flex; flex-wrap: wrap; gap: 8px; }
.balance-actions:empty { display: none; }
.balance-actions :deep(.btn) { white-space: normal; }
.balance-actions :deep(.btn-secondary) { background: var(--ritel-primary-mid); color: var(--ritel-on-primary-container); }
@media (max-width: 639px) {
  .balance { padding: 18px 20px; gap: 12px; }
  .compact .balance-figure { flex-basis: 100%; }
  .balance-actions { flex: 1 0 100%; }
  .balance-actions :deep(svg) { flex: none; }
  .balance-actions :deep(.btn) { min-height: 44px; min-width: 0; flex: 1 1 0; padding-inline: 8px; font-size: .9375rem; gap: 6px; }
}
@media (max-width: 359px) {
  .balance-actions :deep(.btn) { flex-basis: 100%; }
}
</style>
