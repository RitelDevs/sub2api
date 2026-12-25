<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import Input from '@/components/common/Input.vue'
import SwitchField from '@/components/common/SwitchField.vue'
import ProviderConfigFields from '@/features/admin-settings/payment/provider-editor/ProviderConfigFields.vue'
import ProviderTermsFields from '@/features/admin-settings/payment/provider-editor/ProviderTermsFields.vue'
import { useProviderDraft, type ProviderPayload } from '@/features/admin-settings/payment/provider-editor/useProviderDraft'
import type { ProviderInstance } from '@/types/payment'
import { supportsProviderFees, type TypeOption } from './providerConfig'

const props = defineProps<{
  show: boolean
  saving: boolean
  editing: ProviderInstance | null
  allKeyOptions: TypeOption[]
  enabledKeyOptions: TypeOption[]
  allPaymentTypes: TypeOption[]
  redirectLabel: string
  userId?: number | null
  globalFeeRate?: number
}>()
const emit = defineEmits<{ close: []; save: [payload: ProviderPayload] }>()
const { t } = useI18n()
const {
  draft, fields, choices, methods, canRefund, paymentModes, origin, feeError,
  open, changeKey, setRefund, prepareSave,
} = useProviderDraft(props)

const customFields = [
  { key: 'type', label: 'admin.settings.payment.customMethodType' },
  { key: 'upstreamType', label: 'admin.settings.payment.customMethodUpstreamType' },
  { key: 'displayName', label: 'admin.settings.payment.customMethodDisplayName' },
] as const

async function handleSave() {
  if (props.saving || !props.show) return
  const result = prepareSave()
  if (typeof result === 'string') {
    const { useAppStore } = await import('@/stores')
    useAppStore().showError(result)
  } else if (result) emit('save', result)
}

defineExpose({
  reset: (defaultKey: string) => open(defaultKey),
  loadProvider: (provider: ProviderInstance) => open(provider),
})
</script>

<template>
  <BaseDialog
    :show="show" :title="t(editing ? 'admin.settings.payment.editProvider' : 'admin.settings.payment.createProvider')"
    width="wide" @close="emit('close')"
  >
    <form id="provider-form" class="space-y-5 [overflow-wrap:anywhere]" @submit.prevent="handleSave">
      <div class="grid gap-4 sm:grid-cols-2">
        <Input v-model="draft.name" name="name" :label="t('admin.settings.payment.providerName')" required />
        <label>
          <span class="input-label">{{ t('admin.settings.payment.providerKey') }}</span>
          <select
            name="provider_key" class="input" :value="draft.key" :disabled="!!editing" required
            @change="changeKey(($event.target as HTMLSelectElement).value)"
          >
            <option v-for="key in editing ? allKeyOptions : enabledKeyOptions" :key="key.value" :value="key.value">
              {{ key.label }}
            </option>
          </select>
        </label>
      </div>
      <div class="grid gap-x-5 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
        <SwitchField v-model="draft.enabled" :label="t('common.enabled')" />
        <SwitchField
          v-if="canRefund" :model-value="draft.refund" :label="t('admin.settings.payment.refundEnabled')"
          @update:model-value="setRefund"
        />
        <SwitchField
          v-if="canRefund && draft.refund" v-model="draft.userRefund" :label="t('admin.settings.payment.allowUserRefund')"
        />
      </div>
      <div v-if="paymentModes.length" class="flex flex-wrap items-center gap-3">
        <span class="input-label mb-0">{{ t('admin.settings.payment.paymentMode') }}</span>
        <SegmentedControl
          v-model="draft.paymentMode" :label="t('admin.settings.payment.paymentMode')" :options="paymentModes"
        />
      </div>
      <fieldset v-if="choices.length > 1" class="min-w-0">
        <legend class="input-label">{{ t('admin.settings.payment.supportedTypes') }}</legend>
        <div class="choice-list provider-methods">
          <label v-for="method in choices" :key="method.value">
            <input v-model="draft.selected" type="checkbox" :value="method.value" />
            <span>{{ method.label }}</span>
          </label>
        </div>
      </fieldset>
      <section v-if="draft.key === 'easypay'" class="space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <AppHeading as="h3" variant="minor">{{ t('admin.settings.payment.easypayCustomMethods') }}</AppHeading>
          <button
            type="button" class="btn btn-secondary btn-sm min-h-11"
            @click="draft.customMethods.push({ type: '', upstreamType: '', displayName: '' })"
          >{{ t('admin.settings.payment.addCustomMethod') }}</button>
        </div>
        <p class="input-hint">{{ t('admin.settings.payment.easypayCustomMethodsHint') }}</p>
        <div
          v-for="(method, index) in draft.customMethods" :key="index" data-custom-method
          class="grid items-end gap-2 rounded-3xl bg-surface-2 p-4 sm:grid-cols-[1fr_1fr_1fr_auto]"
        >
          <Input
            v-for="field in customFields" :key="field.key" v-model="method[field.key]" class="min-w-0"
            :name="field.key" :label="t(field.label)"
            :placeholder="field.key === 'displayName' ? t('admin.settings.payment.customMethodDisplayNamePlaceholder') : 'credit_card'"
          />
          <button type="button" class="btn btn-ghost" @click="draft.customMethods.splice(index, 1)">
            {{ t('common.delete') }}
          </button>
        </div>
      </section>
      <ProviderConfigFields
        v-model="draft.credentials" :provider-key="draft.key" :fields="fields"
        :editing="!!editing" :user-id="userId" :origin="origin"
      />
      <ProviderTermsFields
        v-model="draft.terms" v-model:fee-error="feeError" :limit-types="methods.limits" :fee-types="methods.fees"
        :show-fees="supportsProviderFees(draft.key)" :global-fee-rate="globalFeeRate" :user-id="userId"
      />
    </form>
    <template #footer>
      <div class="flex flex-wrap justify-end gap-3">
        <button type="button" class="btn btn-secondary" @click="emit('close')">{{ t('common.cancel') }}</button>
        <button type="submit" form="provider-form" :disabled="saving" class="btn btn-primary">
          {{ t(saving ? 'common.saving' : 'common.save') }}
        </button>
      </div>
    </template>
  </BaseDialog>
</template>

<style scoped>
.provider-methods { grid-template-columns: repeat(auto-fit, minmax(min(100%, 11rem), 1fr)); }
</style>
