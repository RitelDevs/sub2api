<template>
  <div
    class="grid gap-3 py-3 [overflow-wrap:anywhere]" :class="{ 'opacity-50': !enabled }"
    :title="!enabled ? t('admin.settings.payment.typeDisabled') + ' — ' + t('admin.settings.payment.enableTypesFirst') : undefined"
  >
    <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
      <BrandShape v-bind="markFor(provider.name)" :size="36"><Icon name="server" size="sm" /></BrandShape>
      <span class="min-w-0 font-medium">{{ provider.name }}</span>
      <span class="text-sm text-ink-muted">{{ t(info?.label || provider.provider_key) }}</span>
      <NewFeatureBadge v-if="info?.notice && userId != null" :notice-id="info.notice" :user-id="userId" />
      <span v-if="modeLabel" class="text-sm text-ink-muted">{{ modeLabel }}</span>
      <template v-if="supportsProviderFees(provider.provider_key)">
        <span class="text-sm text-ink-muted" data-testid="provider-card-fee">{{ feeSummary }}</span>
        <span v-if="overrides" class="text-sm text-ink-muted">
          {{ t('admin.settings.payment.feeMethodOverrides', { count: overrides }) }}
        </span>
        <NewFeatureBadge v-if="userId != null" :notice-id="NEW_FEATURE_NOTICES.paymentProviderFees" :user-id="userId" />
      </template>
    </div>
    <div v-if="enabled && availableTypes.length && provider.provider_key !== 'dfy_checkout'" class="flex flex-wrap gap-2">
      <button
        v-for="method in availableTypes" :key="method.value" type="button" class="chip min-w-0 whitespace-normal"
        :aria-pressed="isSelected(method.value)" @click="emit('toggleType', method.value)"
      >{{ method.label }}</button>
    </div>
    <div class="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
      <SwitchField
        :label="t('common.enabled')" :model-value="provider.enabled" :disabled="!enabled"
        @update:model-value="emit('toggleField', 'enabled')"
      />
      <SwitchField
        v-if="supportsRefunds" :label="t('admin.settings.payment.refundEnabled')" :model-value="provider.refund_enabled"
        :disabled="!enabled" @update:model-value="emit('toggleField', 'refund_enabled')"
      />
      <SwitchField
        v-if="supportsRefunds && provider.refund_enabled" :label="t('admin.settings.payment.allowUserRefund')"
        :model-value="provider.allow_user_refund" :disabled="!enabled" @update:model-value="emit('toggleField', 'allow_user_refund')"
      />
      <div class="ml-auto flex flex-wrap gap-2">
        <button type="button" class="btn btn-ghost btn-sm min-h-11" :disabled="!enabled" @click="emit('edit')">
          <Icon name="edit" size="sm" />{{ t('common.edit') }}
        </button>
        <button type="button" class="btn btn-danger btn-sm min-h-11" :disabled="!enabled" @click="emit('delete')">
          <Icon name="trash" size="sm" />{{ t('common.delete') }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { markFor } from '@/brand/shapes'
import BrandShape from '@/components/brand/BrandShape.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import SwitchField from '@/components/common/SwitchField.vue'
import Icon from '@/components/icons/Icon.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import type { ProviderInstance } from '@/types/payment'
import {
  PAYMENT_MODE_QRCODE, PAYMENT_MODE_POPUP, PAYMENT_MODE_REDIRECT, PROVIDER_INFO,
  providerSupportsRefunds, supportsProviderFees, type TypeOption,
} from './providerConfig'

const props = defineProps<{
  provider: ProviderInstance
  enabled: boolean
  availableTypes: TypeOption[]
  userId?: number | null
  globalFeeRate?: number
}>()

const emit = defineEmits<{
  toggleField: [field: 'enabled' | 'refund_enabled' | 'allow_user_refund']
  toggleType: [type: string]
  edit: []
  delete: []
}>()

const { t } = useI18n()
const info = computed(() => PROVIDER_INFO[props.provider.provider_key])
const supportsRefunds = computed(() => providerSupportsRefunds(props.provider.provider_key))
const overrides = computed(() => Object.keys(props.provider.method_fee_rates ?? {}).length)
const feeSummary = computed(() => {
  if (props.provider.fee_rate != null) return t('admin.settings.payment.feeCustomSummary', { rate: props.provider.fee_rate })
  if (props.globalFeeRate != null) return t('admin.settings.payment.feeGlobalSummary', { rate: props.globalFeeRate })
  return t('admin.settings.payment.feeInheritGlobal')
})
const modeLabel = computed(() => {
  if (props.provider.payment_mode === PAYMENT_MODE_QRCODE) return t('admin.settings.payment.modeQRCode')
  if (props.provider.payment_mode === PAYMENT_MODE_POPUP) return t('admin.settings.payment.modePopup')
  if (props.provider.payment_mode === PAYMENT_MODE_REDIRECT) return t('admin.settings.payment.modeRedirect')
  return ''
})

function isSelected(type: string): boolean {
  return Array.isArray(props.provider.supported_types) && props.provider.supported_types.includes(type)
}
</script>
