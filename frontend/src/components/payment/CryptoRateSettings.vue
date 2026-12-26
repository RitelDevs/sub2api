<template>
  <section class="space-y-4 pt-5">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <AppHeading as="h3" variant="minor">{{ t(`${prefix}.rates`) }}</AppHeading>
      <button type="button" class="btn btn-secondary" :disabled="busy" @click="$emit('sync')">{{ t(`${prefix}.syncRates`) }}</button>
    </div>
    <p class="input-hint">{{ t(`${prefix}.ratesHint`) }}</p>
    <form class="space-y-4" @submit.prevent="save">
      <div class="grid gap-3 sm:grid-cols-2">
        <div><label :for="`${idPrefix}crypto-rate-coin`" class="input-label">{{ t(`${prefix}.coin`) }}</label><select :id="`${idPrefix}crypto-rate-coin`" v-model="form.crypto" class="input" :disabled="busy"><option v-for="coin in coins" :key="coin">{{ coin }}</option></select></div>
        <div><label :for="`${idPrefix}crypto-rate-fiat`" class="input-label">{{ t(`${prefix}.fiat`) }}</label><select :id="`${idPrefix}crypto-rate-fiat`" v-model="form.fiat" class="input" :disabled="busy"><option v-for="fiat in fiats" :key="fiat">{{ fiat }}</option></select></div>
      </div>
      <div>
        <div class="mb-1 flex flex-wrap items-center gap-2">
          <label :for="`${idPrefix}crypto-rate-source`" class="input-label mb-0">{{ t(`${prefix}.rateChannel`) }}</label>
          <template v-if="userId != null">
            <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.cryptoRateBinance" :user-id="userId" />
            <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.cryptoRateC2CDual" :user-id="userId" />
          </template>
        </div>
        <select :id="`${idPrefix}crypto-rate-source`" v-model="form.source" class="input" :disabled="busy">
          <option v-for="(label, source) in sourceLabels" :key="source" :value="source">{{ label }}</option>
        </select>
      </div>
      <div v-if="isC2C">
        <label :for="`${idPrefix}crypto-rate-direction`" class="input-label">{{ t(`${prefix}.c2cDirection`) }}</label>
        <select :id="`${idPrefix}crypto-rate-direction`" v-model="form.trade_type" class="input" :disabled="busy"><option value="SELL">{{ t(`${prefix}.c2cSell`) }}</option><option value="BUY">{{ t(`${prefix}.c2cBuy`) }}</option></select>
        <p class="input-hint">{{ t(`${prefix}.c2cHint`) }}</p>
      </div>
      <div v-if="form.source === 'manual'">
        <label :for="`${idPrefix}crypto-rate-fixed`" class="input-label">{{ t(`${prefix}.lockedRate`) }} <NewFeatureBadge v-if="userId != null" :notice-id="NEW_FEATURE_NOTICES.cryptoRateLock" :user-id="userId" /></label>
        <input :id="`${idPrefix}crypto-rate-fixed`" v-model="form.fixed_rate" type="number" min="0.00000001" max="1000000000" step="any" class="input" :disabled="busy" />
        <p class="input-hint">{{ t(`${prefix}.lockedRateHint`) }}</p>
      </div>
      <div v-else>
        <label :for="`${idPrefix}crypto-rate-adjustment`" class="input-label">{{ t(`${prefix}.rateAdjustment`) }} <NewFeatureBadge v-if="userId != null" :notice-id="NEW_FEATURE_NOTICES.cryptoRateAdjustment" :user-id="userId" /></label>
        <input :id="`${idPrefix}crypto-rate-adjustment`" v-model="form.adjustment" type="number" min="-1000000000" max="1000000000" step="any" class="input" placeholder="-0.05" :disabled="busy" />
        <p class="input-hint">{{ t(`${prefix}.rateAdjustmentHint`) }}</p>
      </div>
      <div v-if="selected" class="space-y-1 rounded-3xl bg-surface-2 p-4 text-sm [overflow-wrap:anywhere]" data-testid="saved-rate">
        <p class="font-medium">{{ t(`${prefix}.savedRate`) }} · {{ sourceLabels[selected.source] }}</p>
        <p>{{ t(`${prefix}.baseRate`) }}: {{ selected.base_rate || '—' }} {{ selected.fiat }}/{{ selected.crypto }}</p>
        <p>{{ t(`${prefix}.effectiveRate`) }}: {{ selected.effective_rate || '—' }} {{ selected.fiat }}/{{ selected.crypto }}</p>
        <p v-if="selected.source !== 'manual'">{{ t(`${prefix}.rateAdjustment`) }}: {{ selected.adjustment }}</p>
        <p v-if="selected.quoted_at" class="text-ink-muted">{{ t(`${prefix}.quoteTime`) }}: {{ formatTimestamp(selected.quoted_at) }}</p>
        <p v-if="selected.error" role="alert" class="input-error-text">{{ selected.error }}</p>
      </div>
      <p v-else class="text-sm text-ink-muted">{{ t(`${prefix}.noRateQuote`) }}</p>
      <button type="submit" class="btn btn-primary" :disabled="busy || !valid">{{ t('common.save') }}</button>
    </form>
  </section>
</template>

<script setup lang="ts">
import { formatTimestamp } from '@/utils/consoleDisplay'
import { computed, reactive, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AppHeading from '@/components/common/AppHeading.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import type { CryptoRatePolicy, CryptoRatePolicyView } from '@/api/admin/bepusdt'
const props = withDefaults(defineProps<{ policies: CryptoRatePolicyView[]; busy: boolean; userId?: number | null; idPrefix?: string }>(), { idPrefix: '' })
const emit = defineEmits<{ save: [policy: CryptoRatePolicy]; sync: [] }>()
const { t } = useI18n()
const prefix = 'admin.settings.payment'
const coins = ['USDT', 'USDC', 'TRX', 'ETH', 'BNB', 'GRAM']
const fiats = ['CNY', 'USD', 'EUR', 'GBP', 'JPY']
const form = reactive<CryptoRatePolicy>({ crypto: 'USDT', fiat: 'CNY', source: 'coingecko', adjustment: '0', fixed_rate: '', trade_type: 'SELL' })
const sourceLabels = computed<Record<CryptoRatePolicy['source'], string>>(() => ({
  coingecko: 'CoinGecko',
  binance_c2c: t(`${prefix}.binanceC2C`),
  c2c_dual: t(`${prefix}.c2cDual`),
  manual: t(`${prefix}.lockedRate`),
}))
const isC2C = computed(() => form.source === 'binance_c2c' || form.source === 'c2c_dual')
const selected = computed(() => props.policies.find(p => p.crypto === form.crypto && p.fiat === form.fiat))
watch([() => form.crypto, () => form.fiat, () => props.policies], () => {
  const p = selected.value
  Object.assign(form, { source: p?.source || 'coingecko', adjustment: p?.adjustment || '0', fixed_rate: p?.fixed_rate || '', trade_type: p?.trade_type || 'SELL' })
}, { immediate: true })
const valid = computed(() => {
  const value = String(form.source === 'manual' ? form.fixed_rate : form.adjustment)
  const n = Number(value)
  return /^[+-]?\d+(\.\d{1,8})?$/.test(value) && Number.isFinite(n) && Math.abs(n) <= 1e9 && (form.source !== 'manual' || n > 0)
})
function save() {
  if (!valid.value || props.busy) return
  emit('save', {
    ...form,
    fixed_rate: form.source === 'manual' ? String(form.fixed_rate) : '',
    adjustment: form.source === 'manual' ? '0' : String(form.adjustment),
    trade_type: isC2C.value ? form.trade_type : '',
  })
}
</script>
