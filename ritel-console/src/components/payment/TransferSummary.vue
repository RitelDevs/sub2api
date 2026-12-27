<template>
  <section class="transfer">
    <header>
      <h1>{{ title }}</h1>
      <span class="badge" :class="done ? 'badge-success' : 'badge-warning'" role="status">{{ status }}</span>
    </header>
    <div class="transfer-amount">
      <p>{{ label }}</p>
      <p :data-testid="amountTestid" class="ritel-number-display transfer-value">{{ amount }} <span>{{ unit }}</span></p>
      <p v-if="note" class="text-sm">{{ note }}</p>
    </div>
    <div v-if="$slots.default || countdown" class="transfer-foot">
      <slot />
      <p v-if="countdown" class="transfer-clock" :data-urgent="urgent || undefined"><span>{{ countdownLabel }}</span><strong :data-testid="countdownTestid">{{ countdown }}</strong></p>
    </div>
  </section>
</template>

<script setup lang="ts">
defineProps<{
  title: string; status: string; done?: boolean
  label: string; amount: string; unit?: string; note?: string; amountTestid?: string
  countdown?: string; countdownLabel?: string; countdownTestid?: string; urgent?: boolean
}>()
</script>

<style scoped>
.transfer { display: grid; gap: 22px; padding: 28px 30px 30px; border-radius: 40px; background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); }
.transfer header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; }
.transfer h1 { font-size: 1.25rem; font-weight: 700; }
.transfer-value { margin-block: 2px; font-size: clamp(3rem, 11vw, 4.75rem); line-height: 1.1; letter-spacing: -.02em; overflow-wrap: anywhere; }
.transfer-value span { font-size: 1.375rem; letter-spacing: 0; margin-left: .1em; }
.transfer-foot :slotted(.btn) { background: var(--ritel-primary-mid); color: var(--ritel-on-primary-container); }
.transfer-foot { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px 20px; }
.transfer-clock { display: flex; align-items: baseline; gap: 10px; }
.transfer-clock strong { font-size: 1.375rem; font-variant-numeric: tabular-nums; }
.transfer-clock[data-urgent] { padding: 6px 16px; border-radius: 20px; background: var(--ritel-orange-container); color: var(--ritel-on-orange-container); }
@media (max-width: 639px) { .transfer { padding: 22px 22px 24px; border-radius: 32px; } }
</style>
