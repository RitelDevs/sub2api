<template>
  <div class="grid gap-5">
    <label v-if="paymentType === 'gelv_alipay' || !fixedOptions?.length" class="amount-field">
      <span aria-hidden="true">{{ prefix }}</span>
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
    <div v-if="paymentType !== 'gelv_alipay'" class="amount-presets" role="group" :aria-label="t('payment.quickAmounts')">
      <button
        v-for="amt in filteredAmounts"
        :key="amt"
        type="button"
        :aria-pressed="modelValue === amt"
        :data-testid="`quick-amount-${amt}`"
        @click="selectAmount(amt)"
      >
        <strong>{{ fixedOptions?.length ? `¥${fixedOptions.find(option => option.credits === amt)?.cash_cny}` : amt }}</strong>
        <span v-if="quoteFor(amt).percent > 0" class="amount-bonus" data-testid="quick-amount-bonus-badge">{{ badgeText(amt) }}</span>
        <template v-if="fixedOptions?.length">
          <small>{{ t('gelv.androidCredit', { amount: fixedOptions.find(option => option.credits === amt)?.android_credits }) }}</small>
          <small>{{ t('gelv.iosCredit', { amount: fixedOptions.find(option => option.credits === amt)?.ios_credits }) }}</small>
        </template>
        <small v-if="showSecondLine" data-testid="quick-amount-credited">{{ secondLine(amt) }}</small>
      </button>
    </div>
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
.amount-field { display: flex; min-width: 0; align-items: baseline; gap: 10px; padding: 14px 24px; border-radius: 28px; background: var(--ritel-surface-2); cursor: text; transition: border-radius var(--ritel-move-fast), background-color var(--ritel-duration-fx); }
.amount-field:focus-within { border-radius: 40px; background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); }
.amount-field span { color: var(--ritel-muted); font-size: 1.75rem; font-weight: 600; }
.amount-field input[type][inputmode][autocomplete] { width: 100%; min-width: 0; border: 0; outline: 0; background: transparent; color: inherit; font-size: clamp(2.5rem, 5vw, 3.75rem); line-height: 1.2; }
.amount-field input::placeholder { color: var(--ritel-muted); font-size: 1.75rem; opacity: .7; }
.amount-presets { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
.amount-presets button { position: relative; display: grid; grid-template-columns: minmax(0, 1fr); overflow-wrap: anywhere; min-width: 0; min-height: 72px; align-content: center; gap: 2px; padding: 10px 16px; border-radius: 20px; background: var(--ritel-surface-2); text-align: left; transition: border-radius var(--ritel-move-def), background-color var(--ritel-duration-fx), color var(--ritel-duration-fx); }
.amount-presets strong { font-size: 1.25rem; font-weight: 700; font-variant-numeric: tabular-nums; }
.amount-presets small { font-size: .8125rem; font-variant-numeric: tabular-nums; opacity: .78; }
.amount-bonus { position: absolute; top: 10px; right: 10px; padding: 1px 9px; border-radius: 999px; background: var(--ritel-orange-container); color: var(--ritel-on-orange-container); font-size: .8125rem; font-weight: 700; }
.amount-presets [aria-pressed='true'] { border-radius: 36px; background: var(--ritel-primary); color: var(--ritel-on-primary); }
.amount-presets [aria-pressed='true'] .amount-bonus { top: 12px; right: 16px; }
@media (hover: hover) { .amount-presets [aria-pressed='false']:hover { background: var(--ritel-surface-3); } }
@media (max-width: 639px) {
  .amount-field { padding: 12px 18px; }
  .amount-presets button { padding: 10px 6px; text-align: center; }
  .amount-presets small { min-width: 0; letter-spacing: -.02em; overflow-wrap: anywhere; text-wrap: balance; }
  .amount-bonus { position: static; justify-self: center; }
}
</style>
