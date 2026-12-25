<template>
  <div class="amount-input">
    <div v-if="paymentType !== 'gelv_alipay' && filteredAmounts.length" class="amount-presets" role="group" :aria-label="t('payment.quickAmounts')">
      <button
        v-for="amt in filteredAmounts"
        :key="amt"
        type="button"
        :aria-pressed="modelValue === amt"
        :data-testid="`quick-amount-${amt}`"
        @click="selectAmount(amt)"
      >
        <strong>{{ fixedOptions?.length ? `¥${fixedOptions.find(option => option.credits === amt)?.cash_cny}` : `${prefix}${amt}` }}</strong>
        <span v-if="quoteFor(amt).percent > 0" class="amount-bonus" data-testid="quick-amount-bonus-badge">{{ badgeText(amt) }}</span>
        <template v-if="fixedOptions?.length">
          <small>{{ t('gelv.androidCredit', { amount: fixedOptions.find(option => option.credits === amt)?.android_credits }) }}</small>
          <small>{{ t('gelv.iosCredit', { amount: fixedOptions.find(option => option.credits === amt)?.ios_credits }) }}</small>
        </template>
        <small v-if="showSecondLine" data-testid="quick-amount-credited">{{ secondLine(amt) }}</small>
      </button>
    </div>
    <label v-if="paymentType === 'gelv_alipay' || !fixedOptions?.length" class="amount-field">
      <span>{{ t('payment.customAmount') }}</span>
      <b aria-hidden="true">{{ prefix }}</b>
      <input
        type="text"
        inputmode="decimal"
        autocomplete="off"
        class="ritel-number-display"
        :aria-label="t('payment.customAmount')"
        :value="customText"
        :placeholder="placeholderText"
        @input="handleInput"
      />
    </label>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { RechargeBonusTier, TopupOption } from '@/types/payment'
import { formatRechargeBonusNumber, quoteRechargeBonus, type RechargeBonusMode } from '@/utils/rechargeBonus'
import { formatPaymentAmount, paymentCurrencyFractionDigits } from './currency'

const props = withDefaults(defineProps<{
  amounts?: number[]
  fixedOptions?: TopupOption[]
  paymentType?: string
  modelValue: number | null
  min?: number
  max?: number
  /** 充值优惠阶梯（按 min_amount 升序）；为空时不显示价签与第二行 */
  bonusTiers?: RechargeBonusTier[]
  /** 阶梯模式：bonus 赠金 / discount 折扣 */
  bonusMode?: RechargeBonusMode
  /** 充值倍率（1 支付币种 = multiplier USD），用于计算到账金额 */
  multiplier?: number
  /** 支付币种（折扣模式第二行实付金额的币种与精度） */
  currency?: string
  /** 输入框前的货币符号；报价按 USD 计时与支付币种不同 */
  symbol?: string
}>(), {
  amounts: () => [10, 20, 50, 100, 200, 500, 1000, 2000, 5000],
  min: 0,
  max: 0,
  bonusTiers: () => [],
  bonusMode: 'bonus',
  multiplier: 1,
  currency: undefined,
  symbol: undefined,
})

const emit = defineEmits<{
  'update:modelValue': [value: number | null]
}>()

const { t } = useI18n()

const customText = ref('')
const prefix = computed(() => props.symbol ?? (props.paymentType === 'gelv_alipay' ? '¥' : '$'))

// 0 = no limit
const filteredAmounts = computed(() =>
  props.amounts.filter((a) => (props.min <= 0 || a >= props.min) && (props.max <= 0 || a <= props.max))
)

const showSecondLine = computed(() => props.bonusTiers.length > 0)

function currencyDigits(): number {
  return paymentCurrencyFractionDigits(props.currency)
}

function quoteFor(amt: number) {
  return quoteRechargeBonus(props.bonusTiers, amt, {
    multiplier: props.multiplier,
    mode: props.bonusMode,
    currencyDigits: currencyDigits(),
  })
}

// 价签文案：赠金「+20%」，折扣「20% OFF」
function badgeText(amt: number): string {
  const percent = formatRechargeBonusNumber(quoteFor(amt).percent)
  return props.bonusMode === 'discount' ? `${percent}% OFF` : `+${percent}%`
}

function secondLine(amt: number): string {
  const quote = quoteFor(amt)
  if (props.bonusMode === 'discount') {
    return t('payment.rechargeBonus.payShort', { amount: formatPaymentAmount(quote.payBase, props.currency) })
  }
  return t('payment.rechargeBonus.creditedShort', { amount: '$' + quote.credited.toFixed(2) })
}

const placeholderText = computed(() => {
  if (props.min > 0 && props.max > 0) return `${props.min} - ${props.max}`
  if (props.min > 0) return `≥ ${props.min}`
  if (props.max > 0) return `≤ ${props.max}`
  return t('payment.enterAmount')
})

const amountPattern = computed(() => {
  const digits = currencyDigits()
  return digits === 0 ? /^\d*$/ : new RegExp(`^\\d*(\\.\\d{0,${digits}})?$`)
})

function selectAmount(amt: number) {
  customText.value = String(amt)
  emit('update:modelValue', amt)
}

function handleInput(e: Event) {
  const input = e.target as HTMLInputElement
  const val = input.value
  if (!amountPattern.value.test(val)) {
    // Let users delete an amount that became invalid after switching currencies.
    if (customText.value.startsWith(val) && val.length < customText.value.length) {
      customText.value = val
      emit('update:modelValue', null)
      return
    }
    input.value = customText.value
    return
  }
  customText.value = val
  if (val === '') {
    emit('update:modelValue', null)
    return
  }
  const num = parseFloat(val)
  if (!isNaN(num) && num > 0) {
    emit('update:modelValue', num)
  } else {
    emit('update:modelValue', null)
  }
}

watch(() => props.modelValue, (v) => {
  if (v !== null && String(v) !== customText.value) {
    customText.value = String(v)
  }
}, { immediate: true })
</script>

<style scoped>
.amount-input { display: grid; gap: 14px; container-type: inline-size; }
.amount-field { display: flex; min-width: 0; align-items: baseline; gap: 8px; padding: 12px 16px; border-radius: 18px; background: var(--ritel-surface-2); cursor: text; }
.amount-field:focus-within { outline: 2px solid var(--ritel-focus); }
.amount-field span { margin-inline-end: auto; font-weight: 600; }
.amount-field b { color: var(--ritel-muted); }
.amount-field input[type][inputmode][autocomplete] { min-width: 0; width: 50%; border: 0; outline: 0; background: transparent; color: inherit; font-size: 1.5rem; line-height: 1.25; }
.amount-field input::placeholder { color: var(--ritel-muted); font-size: 1.1rem; }
.amount-presets { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
.amount-presets button { display: flex; flex-wrap: wrap; align-content: center; justify-content: center; align-items: center; gap: 3px 6px; overflow-wrap: anywhere; min-width: 0; min-height: 72px; padding: 10px 6px; border-radius: 20px; background: var(--ritel-surface-2); transition: background-color var(--ritel-duration-fx), color var(--ritel-duration-fx); }
.amount-presets strong { font-size: 1.25rem; font-weight: 700; font-variant-numeric: tabular-nums; }
.amount-presets small { flex-basis: 100%; font-size: .8125rem; font-variant-numeric: tabular-nums; opacity: .85; text-wrap: balance; }
.amount-bonus { padding: 1px 6px; border-radius: 999px; background: var(--ritel-orange-container); color: var(--ritel-on-orange-container); font-size: .8125rem; font-weight: 700; }
.amount-presets [aria-pressed='true'] { background: var(--ritel-primary); color: var(--ritel-on-primary); }
@media (hover: hover) { .amount-presets [aria-pressed='false']:hover { background: var(--ritel-surface-3); } }
@container (max-width: 370px) {
  .amount-presets button { gap: 2px 4px; min-height: 62px; padding-block: 7px; }
  .amount-presets strong { flex-basis: 100%; font-size: 1.125rem; }
  .amount-field { flex-wrap: wrap; padding: 10px 12px; }
  .amount-field input[type][inputmode][autocomplete] { flex: 1 1 7rem; }
}
@container (max-width: 285px) {
  .amount-presets { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .amount-field span { flex-basis: 100%; }
}
</style>
