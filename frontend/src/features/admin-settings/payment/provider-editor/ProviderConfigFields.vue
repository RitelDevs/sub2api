<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AppHeading from '@/components/common/AppHeading.vue'
import HelpTooltip from '@/components/common/HelpTooltip.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import Select from '@/components/common/Select.vue'
import Icon from '@/components/icons/Icon.vue'
import { PROVIDER_INFO, STRIPE_SDK_API_VERSION, WEBHOOK_PATHS } from '@/components/payment/providerConfig'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import type { ProviderCredentials, ProviderField } from './useProviderDraft'

const props = defineProps<{
  providerKey: string
  fields: ProviderField[]
  editing: boolean
  origin: string
  userId?: number | null
}>()
const credentials = defineModel<ProviderCredentials>({ required: true })
const { t } = useI18n()
const scope = useId()
const visible = ref<Record<string, boolean>>({})
watch([credentials, () => credentials.value.config.mode], () => { visible.value = {} })

const providerInfo = computed(() => PROVIDER_INFO[props.providerKey])
const notices = computed<Record<string, string>>(() => ({
  mode: NEW_FEATURE_NOTICES.bepusdtPayment,
  refundSuccessCode: NEW_FEATURE_NOTICES.easyPayRefundSuccessCode,
  ...(props.providerKey === 'binance_pay' && { proxyUrl: NEW_FEATURE_NOTICES.binanceUIDPaymentProxy }),
}))
const webhookHints: Record<string, string> = {
  stripe: 'admin.settings.payment.stripeWebhookHint',
  airwallex: 'admin.settings.payment.airwallexWebhookHint',
}
const guide = computed(() => {
  const key = props.providerKey
  if (key === 'squarespace') {
    const reference = credentials.value.config.paymentClaimMode === 'reference'
    return { prefix: reference ? 'squarespaceProvider.guideReference' : 'squarespaceProvider.guide', items: [], note: true }
  }
  const prefix = `admin.settings.payment.${key}Guide`
  if (key === 'alipay') return { prefix, items: ['FaceToFace', 'PagePay', 'Wap'], note: false }
  if (key === 'wxpay') return { prefix, items: ['Native', 'Jsapi', 'H5'], note: true }
  if (key === 'airwallex') return { prefix, items: [], note: true }
  return null
})

const secretAttrs = {
  autocomplete: 'new-password', 'data-1p-ignore': '', 'data-lpignore': 'true', 'data-bwignore': 'true', spellcheck: false,
} as const
const controls = computed(() => props.fields.map(field => {
  const id = `${scope}-${field.key}`
  const mode = field.key === 'mode'
  const embedded = credentials.value.config.mode === 'embedded'
  const hint = mode ? (embedded ? 'admin.settings.payment.bepusdtEmbeddedHint' : 'admin.settings.payment.bepusdtHint') : field.hintKey
  const placeholder = field.sensitive && props.editing ? t('admin.accounts.leaveEmptyToKeep') : field.placeholder ?? field.defaultValue ?? ''
  return {
    ...field, id, hint, placeholder,
    attrs: {
      id, 'aria-required': field.required, 'aria-describedby': hint ? `${id}-hint` : undefined,
      'data-testid': mode ? 'bepusdt-mode' : `provider-config-${field.key}`,
    },
    multiline: field.sensitive && /key/i.test(field.key) && !['pkey', 'merchantKey'].includes(field.key),
    options: mode ? [
      { value: 'embedded', label: t('admin.settings.payment.bepusdtEmbedded') },
      { value: 'external', label: t('admin.settings.payment.bepusdtExternal') },
    ] : field.options,
  }
}))
</script>

<template>
  <section class="space-y-4">
    <div
      v-if="providerInfo?.hint" class="card-tone-orange space-y-2 rounded-3xl p-4"
      :data-testid="providerKey === 'qufu' ? 'qufu-split-hint' : undefined"
    >
      <div class="flex flex-wrap items-center gap-2">
        <span class="font-medium">{{ t(providerInfo.label) }}</span>
        <a
          v-if="providerKey === 'qufu'" href="https://www.5fbao.com/" target="_blank" rel="noopener noreferrer"
          class="inline-flex min-h-11 items-center gap-1 underline underline-offset-4" data-testid="wanfubao-website"
        >www.5fbao.com <Icon name="externalLink" size="sm" aria-hidden="true" /></a>
        <NewFeatureBadge v-if="userId != null && providerInfo.notice" :notice-id="providerInfo.notice" :user-id="userId" />
      </div>
      <p class="text-sm leading-relaxed">{{ t(providerInfo.hint) }}</p>
    </div>
    <div>
      <div class="flex items-center gap-2">
        <AppHeading as="h3" variant="minor">{{ t('admin.settings.payment.providerConfig') }}</AppHeading>
        <HelpTooltip v-if="guide" :key="guide.prefix" trigger="click" width-class="w-80">
          <template #trigger>
            <button
              type="button" class="btn btn-ghost min-h-11 min-w-11"
              :aria-label="t('admin.settings.payment.paymentGuideTrigger')" :title="t('admin.settings.payment.paymentGuideTrigger')"
            ><Icon name="questionCircle" size="md" /></button>
          </template>
          <div class="space-y-3">
            <p class="pr-5 font-medium">{{ t(`${guide.prefix}Summary`) }}</p>
            <div v-for="item in guide.items" :key="item" class="space-y-1.5">
              <p class="font-medium">{{ t(`${guide.prefix}${item}Title`) }}</p>
              <p v-for="part in ['Open', 'Call', 'Fallback']" :key="part">
                {{ t(`admin.settings.payment.guide${part}Label`) }}{{ t(`${guide.prefix}${item}${part}`) }}
              </p>
            </div>
            <p v-if="guide.note">{{ t(`${guide.prefix}Note`) }}</p>
          </div>
        </HelpTooltip>
      </div>
      <p v-if="guide" class="input-hint">{{ t(`${guide.prefix}Summary`) }}</p>
    </div>

    <div class="grid gap-4 sm:grid-cols-2">
      <div
        v-for="field in controls" :key="field.key" :data-config-field="field.key"
        class="min-w-0" :class="{ 'sm:col-span-2': field.multiline || field.hint }"
      >
        <div class="mb-1 flex flex-wrap items-center gap-2">
          <label :for="field.id" class="input-label mb-0">
            {{ field.label }}
            <span v-if="field.optional" class="text-sm text-ink-muted">({{ t('common.optional') }})</span>
            <span v-else-if="field.required" aria-hidden="true" class="text-[var(--ritel-danger)]"> *</span>
          </label>
          <NewFeatureBadge v-if="userId != null && notices[field.key]" :notice-id="notices[field.key]" :user-id="userId" />
        </div>
        <textarea
          v-if="field.multiline" v-model="credentials.config[field.key]" v-bind="{ ...field.attrs, ...secretAttrs }"
          rows="3" class="input font-mono text-sm" :placeholder="field.placeholder"
        />
        <Select
          v-else-if="field.options && field.options.length > 5" v-model="credentials.config[field.key]"
          v-bind="field.attrs" :aria-label="field.label" :options="field.options" searchable
        />
        <select
          v-else-if="field.options?.length" v-model="credentials.config[field.key]" v-bind="field.attrs"
          class="input"
        >
          <option v-for="option in field.options" :key="option.value" :value="option.value">{{ option.label }}</option>
        </select>
        <div v-else class="relative">
          <input
            v-model="credentials.config[field.key]" v-bind="field.sensitive ? { ...field.attrs, ...secretAttrs } : field.attrs"
            :type="field.sensitive && !visible[field.key] ? 'password' : 'text'" :aria-label="field.label"
            class="input" :class="{ 'pr-12': field.sensitive }" :placeholder="field.placeholder"
            @input="delete credentials.cleared[field.key]"
          />
          <button
            v-if="field.sensitive" type="button" class="absolute inset-y-0 right-0 grid w-11 place-items-center text-ink-muted"
            :aria-controls="field.id" :aria-label="t(visible[field.key] ? 'consoleFields.hidePassword' : 'consoleFields.showPassword')"
            @click="visible[field.key] = !visible[field.key]"
          ><Icon :name="visible[field.key] ? 'eyeOff' : 'eye'" size="sm" /></button>
        </div>
        <p v-if="field.hint" :id="`${field.id}-hint`" class="input-hint">{{ t(field.hint) }}</p>
        <label v-if="field.clearable && field.sensitive && editing" class="flex items-center gap-3 text-sm">
          <input v-model="credentials.cleared[field.key]" type="checkbox" :data-testid="`clear-${field.key}`" />
          {{ t('admin.settings.payment.clearSavedProxy') }}
        </label>
      </div>
    </div>

    <label v-for="callback in credentials.callbacks" :key="callback.key" class="block">
      <span class="input-label">
        {{ t(`admin.settings.payment.field_${callback.key}`) }}
        <span v-if="providerKey === 'qufu' && callback.key === 'returnUrl'" class="text-sm text-ink-muted">({{ t('common.optional') }})</span>
      </span>
      <span class="flex flex-col gap-2 sm:flex-row sm:items-center">
        <input v-model="callback.base" type="text" :name="callback.key" class="input min-w-0 sm:flex-1" :placeholder="origin" />
        <code class="break-all text-sm text-ink-muted">{{ callback.path }}</code>
      </span>
    </label>
    <div v-if="webhookHints[providerKey]" class="space-y-2 rounded-3xl bg-surface-2 p-4 text-sm">
      <p>{{ t(webhookHints[providerKey]) }}</p>
      <code class="block break-all">{{ origin }}{{ WEBHOOK_PATHS[providerKey] }}</code>
      <p v-if="providerKey === 'stripe'">{{ t('admin.settings.payment.stripeWebhookApiVersionHint', { version: STRIPE_SDK_API_VERSION }) }}</p>
    </div>
  </section>
</template>
