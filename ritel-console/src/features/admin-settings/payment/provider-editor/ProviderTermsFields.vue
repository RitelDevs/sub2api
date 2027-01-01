<script setup lang="ts">
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import AppHeading from '@/components/common/AppHeading.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import type { TypeOption } from '@/components/payment/providerConfig'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { limitFields, parseFeeRate, updateLimit, type ProviderTerms } from './providerTerms'

const props = defineProps<{
  limitTypes: TypeOption[]
  feeTypes: TypeOption[]
  showFees: boolean
  globalFeeRate?: number
  userId?: number | null
}>()
const terms = defineModel<ProviderTerms>({ required: true })
const feeError = defineModel<boolean>('feeError', { required: true })
const { t } = useI18n()
const scope = useId()
const effectiveFee = computed(() => terms.value.feeMode === 'inherit' ? props.globalFeeRate : parseFeeRate(terms.value.feeRate))
const feeRows = computed(() => [
  {
    type: '', label: t('admin.settings.payment.providerDefaultFee'), mode: terms.value.feeMode,
    rate: terms.value.feeRate, modeId: 'provider-fee-mode', rateId: 'provider-fee-rate',
  },
  ...props.feeTypes.map(({ value: type, label }) => ({
    type, label, mode: terms.value.methodRates[type] == null ? 'inherit' : 'custom',
    rate: terms.value.methodRates[type], modeId: `method-fee-mode-${type}`, rateId: `method-fee-rate-${type}`,
  })),
])

function setFeeMode(type: string, mode: string) {
  feeError.value = false
  if (!type) terms.value.feeMode = mode === 'custom' ? 'custom' : 'inherit'
  else if (mode === 'inherit') delete terms.value.methodRates[type]
  else terms.value.methodRates[type] = effectiveFee.value ?? 0
}

function setFeeRate(type: string, input: string) {
  feeError.value = false
  if (type) terms.value.methodRates[type] = input
  else terms.value.feeRate = input
}
</script>

<template>
  <details
    v-if="limitTypes.length" :open="terms.expanded"
    @toggle="terms.expanded = ($event.target as HTMLDetailsElement).open"
  >
    <summary><AppHeading as="h3" variant="minor">{{ t('admin.settings.payment.limitsTitle') }}</AppHeading></summary>
    <p class="input-hint">{{ t('admin.settings.payment.limitsHint') }}</p>
    <div class="mt-3 space-y-3">
      <div v-for="method in limitTypes" :key="method.value" :data-limit-type="method.value" class="rounded-3xl bg-surface-2 p-4">
        <fieldset class="min-w-0">
          <legend class="mb-2 font-medium">{{ method.label }}</legend>
          <div class="grid gap-3 sm:grid-cols-3">
            <label v-for="field in limitFields" :key="field.key">
              <span class="input-label">{{ t(field.label) }}</span>
              <input
                type="number" class="input" min="1" step="0.01" :name="field.key"
                :value="terms.limits[method.value]?.[field.key] ?? ''"
                :placeholder="t(terms.limits[method.value] ? 'admin.settings.payment.limitsNoLimit' : 'admin.settings.payment.limitsUseGlobal')"
                @input="updateLimit(terms.limits, method.value, field.key, ($event.target as HTMLInputElement).value)"
              />
            </label>
          </div>
        </fieldset>
      </div>
    </div>
  </details>
  <section v-if="showFees" class="space-y-3" data-testid="provider-fee-settings">
    <div class="flex flex-wrap items-center gap-2">
      <AppHeading as="h3" variant="minor">{{ t('admin.settings.payment.providerFeeTitle') }}</AppHeading>
      <NewFeatureBadge v-if="userId != null" :notice-id="NEW_FEATURE_NOTICES.paymentProviderFees" :user-id="userId" />
    </div>
    <p class="input-hint">{{ t(feeTypes[0]?.value === 'dfy_checkout' ? 'payment.dfy.fees' : 'admin.settings.payment.providerFeeHint') }}</p>
    <div v-for="row in feeRows" :key="row.modeId" class="grid items-center gap-2 sm:grid-cols-3">
      <label :for="`${scope}-${row.modeId}`" class="input-label mb-0">{{ row.label }}</label>
      <select
        :id="`${scope}-${row.modeId}`" class="input" :data-testid="row.modeId" :value="row.mode"
        @change="setFeeMode(row.type, ($event.target as HTMLSelectElement).value)"
      >
        <option value="inherit">{{ t(row.type ? 'admin.settings.payment.feeInheritProvider' : 'admin.settings.payment.feeInheritGlobal') }}</option>
        <option value="custom">{{ t('admin.settings.payment.feeCustom') }}</option>
      </select>
      <input
        v-if="row.mode === 'custom'" :value="row.rate" type="number" min="0" max="100" step="0.01" required class="input"
        :data-testid="row.rateId" :aria-label="row.type ? t('admin.settings.payment.methodFeeLabel', { method: row.label }) : row.label"
        @input="setFeeRate(row.type, ($event.target as HTMLInputElement).value)"
      />
      <p v-if="!row.type" class="input-hint sm:col-start-2 sm:col-span-2" data-testid="provider-effective-fee">
        {{ effectiveFee == null ? t('admin.settings.payment.feeEffectiveUnknown') : t('admin.settings.payment.feeEffectiveDefault', { rate: effectiveFee }) }}
      </p>
    </div>
    <p v-if="feeError" class="input-error-text" role="alert">{{ t('admin.settings.payment.feeValidation') }}</p>
  </section>
</template>
