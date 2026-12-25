<template>
  <div>
    <div data-testid="payment-method-grid" class="methods" role="radiogroup" :aria-label="t('payment.paymentMethod')">
      <div v-for="method in sortedMethods" :key="method.type" class="method" :data-selected="selected === method.type || undefined">
        <button
          type="button"
          role="radio"
          :aria-checked="selected === method.type"
          :title="methodLabel(method)"
          :disabled="!method.available"
          @click="method.available && emit('select', method.type)"
        >
          <span class="method-icon"><img :src="methodIcon(method.type)" alt="" /></span>
          <span class="min-w-0 flex-1">
            <span
              data-testid="payment-method-label"
              class="block font-semibold"
              :class="method.type === 'gelv_alipay' || isUidMethod(method.type) ? 'break-words leading-tight' : 'truncate'"
            >{{ methodLabel(method) }}</span>
            <small v-if="method.type !== 'gelv_alipay' && (method.fee_rate_max ?? method.fee_rate) > 0">{{ t('payment.fee') }} {{ methodFeeLabel(method) }}%</small>
          </span>
          <span class="method-mark" aria-hidden="true"><Icon v-if="selected === method.type" name="check" size="sm" :stroke-width="3" /></span>
        </button>
        <button
          v-if="isUidMethod(method.type)"
          type="button"
          class="method-help"
          :aria-label="t('payment.uidTransferHelp.open', { method: methodLabel(method) })"
          :title="t('payment.uidTransferHelp.open', { method: methodLabel(method) })"
          aria-haspopup="dialog"
          @click="openHelp(method.type)"
        >
          <Icon name="questionCircle" size="md" aria-hidden="true" />
        </button>
      </div>
    </div>
    <UIDTransferHelpDialog :method="helpMethod" @close="helpMethod = null" />
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import UIDTransferHelpDialog from './UIDTransferHelpDialog.vue'
import { METHOD_ORDER, isBuiltInAlipayMethod, isBuiltInWxpayMethod } from './providerConfig'
import alipayIcon from '@/assets/icons/alipay.svg'
import wxpayIcon from '@/assets/icons/wxpay.svg'
import stripeIcon from '@/assets/icons/stripe.svg'
import airwallexIcon from '@/assets/icons/airwallex.svg'
import paymentIcon from '@/assets/icons/payment.svg'
import usdtIcon from '@/assets/icons/usdt.svg'

export interface PaymentMethodOption {
  type: string
  display_name?: string
  fee_rate: number
  fee_rate_min?: number
  fee_rate_max?: number
  available: boolean
}

const props = defineProps<{
  methods: PaymentMethodOption[]
  selected: string
}>()

const emit = defineEmits<{
  select: [type: string]
}>()

const { t } = useI18n()
const helpMethod = ref<'binance_pay' | 'okx_pay' | null>(null)

function isUidMethod(type: string): type is 'binance_pay' | 'okx_pay' {
  return type === 'binance_pay' || type === 'okx_pay'
}

function openHelp(type: string) {
  if (isUidMethod(type)) helpMethod.value = type
}

const METHOD_ICONS: Record<string, string> = {
  alipay: alipayIcon,
  wxpay: wxpayIcon,
  stripe: stripeIcon,
  airwallex: airwallexIcon,
  credit_card: paymentIcon,
}

const sortedMethods = computed(() => {
  const order: readonly string[] = METHOD_ORDER
  return [...props.methods].sort((a, b) => {
    const ai = order.indexOf(a.type)
    const bi = order.indexOf(b.type)
    return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi)
  })
})

function methodIcon(type: string): string {
  if (type === 'gelv_alipay') return METHOD_ICONS.alipay
  if (type === 'gelv') return METHOD_ICONS.wxpay
  if (type === 'binance_pay' || type === 'okx_pay' || type.startsWith('usdt.')) return usdtIcon
  if (isBuiltInAlipayMethod(type)) return METHOD_ICONS.alipay
  if (isBuiltInWxpayMethod(type)) return METHOD_ICONS.wxpay
  if (type === 'airwallex') return METHOD_ICONS.airwallex
  return METHOD_ICONS[type] || paymentIcon
}

function methodLabel(method: PaymentMethodOption): string {
  if (method.type === 'gelv_alipay') return t('gelv.alipayName')
  if (method.type === 'gelv') return t('gelv.name')
  return method.display_name || t(`payment.methods.${method.type}`, method.type)
}

function methodFeeLabel(method: PaymentMethodOption): string {
  const min = method.fee_rate_min ?? method.fee_rate
  const max = method.fee_rate_max ?? min
  return min === max ? String(min) : `${min}–${max}`
}
</script>

<style scoped>
.methods { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 250px), 1fr)); gap: 6px; }
.method { display: flex; min-width: 0; align-items: center; border-radius: 20px; background: var(--ritel-surface-2); transition: border-radius var(--ritel-move-def), background-color var(--ritel-duration-fx); }
.method[data-selected] { border-radius: 34px; background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); }
.method > button:first-child { display: flex; min-width: 0; min-height: 68px; flex: 1; align-items: center; gap: 14px; padding: 10px 18px 10px 14px; border-radius: inherit; text-align: left; }
.method > button:disabled { cursor: not-allowed; opacity: .45; }
.method-icon { display: grid; width: 40px; height: 40px; flex: none; place-items: center; border-radius: 50%; background: #fff; }
.method-icon img { width: 26px; height: 26px; object-fit: contain; }
.method small { display: block; font-size: .875rem; opacity: .75; }
.method-mark { display: grid; width: 26px; height: 26px; flex: none; place-items: center; clip-path: var(--ritel-shape-circle); background: var(--ritel-surface-4); transition: clip-path var(--ritel-move-slow); }
[data-selected] .method-mark { clip-path: var(--ritel-shape-cookie9); background: var(--ritel-primary); color: var(--ritel-on-primary); }
.method-help { display: grid; width: 44px; height: 44px; flex: none; margin-right: 8px; place-items: center; border-radius: 50%; }
.method:has(.method-help) > button:first-child { padding-right: 6px; }
@media (hover: hover) { .method:not([data-selected]):not(:has(:disabled)):hover, .method-help:hover { background: var(--ritel-surface-3); } }
</style>
