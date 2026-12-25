<template>
  <BaseDialog :show="true" :title="selectedKey ? t('keys.editKey') : t('keys.createKey')" width="normal" placement="right" @close="emit('close')">
    <form id="key-form" class="key-form" :inert="submitting" :aria-busy="submitting" @submit.prevent="handleSubmit">
      <label class="key-field">
        <span>{{ t('keys.nameLabel') }}</span>
        <input v-model="formData.name" type="text" required class="input" :placeholder="t('keys.namePlaceholder')" data-testid="key-form-name" />
      </label>

      <fieldset v-if="!selectedKey" data-testid="key-form-provider">
        <legend class="sr-only">{{ t('keys.providerLabel') }}</legend>
        <SegmentedControl :model-value="createProvider" :options="providers" :label="t('keys.providerLabel')"
          test-id-prefix="key-provider" @update:model-value="selectProvider" />
        <p v-if="!groups.length && (groupPricing || pricingLoading)" class="input-hint" aria-live="polite">{{ t(pricingLoading ? 'common.loading' : 'common.noGroupsAvailable') }}</p>
      </fieldset>

      <div>
        <label class="input-label" for="key-form-group">{{ t('keys.groupLabel') }}</label>
        <Select :key="selectedKey ? 'edit' : createProvider" id="key-form-group" match-trigger-width :aria-label="t('keys.groupLabel')" v-model="formData.group_id"
          :options="formGroupOptions" :loading="pricingLoading" :placeholder="t('keys.selectGroup')" :empty-text="groupPricing ? t('common.noGroupsAvailable') : pricingError"
          :searchable="true" :search-placeholder="t('keys.searchGroup')" data-testid="key-form-group">
          <template #selected="{ option }">
            <GroupBadge v-if="option" v-bind="(option as GroupOption).badge" />
            <span v-else-if="selectedKey?.group && selectedKey.group_id === formData.group_id">{{ selectedKey.group.name }}</span>
            <span v-else class="text-ink-muted">{{ t(pricingLoading ? 'common.loading' : 'keys.selectGroup') }}</span>
          </template>
          <template #option="{ option, selected }">
            <GroupOptionItem v-bind="(option as GroupOption).badge" :description="(option as GroupOption).description" :selected="selected" />
          </template>
        </Select>
        <div v-if="!groupPricing && !pricingLoading" role="alert" class="input-error-text mt-2">
          {{ pricingError }}
          <button type="button" class="btn btn-secondary btn-sm" data-test="retry-group-pricing" @click="emit('retry')">{{ t('common.retry') }}</button>
        </div>
        <KeyAdditionalGroups v-if="multiGroupEnabled && groupPricing" v-model="formData.group_ids" :groups="groups" :primary-group-id="formData.group_id" :user-rates="groupPricing.rates" />
        <p v-if="!multiGroupEnabled && settingsReady" class="input-hint" data-testid="key-single-group-hint">{{ t('keys.singleGroupHint') }}</p>
      </div>

      <div v-if="!settingsReady && !settingsLoading" role="alert" class="input-error-text">
        {{ t('keys.magpieImport.settingsUnavailable') }}
        <button type="button" class="btn btn-secondary btn-sm" @click="emit('retrySettings')">{{ t('common.retry') }}</button>
      </div>
      <div class="key-field-pair">
        <label class="key-field">
          <span>{{ t('keys.quotaLimit') }}</span>
          <input v-model.number="formData.quota" type="number" step="0.01" min="0" class="input" :placeholder="t('keys.quotaAmountPlaceholder')" />
        </label>
        <label class="key-field" for="key-concurrency-limit">
          <span>{{ t('keys.concurrencyLimit') }}</span>
          <input id="key-concurrency-limit" v-model.number="formData.concurrency_limit" type="number" min="0" step="1" placeholder="0" class="input" :aria-invalid="!!concurrencyLimitError"
            :aria-describedby="concurrencyLimitError ? 'key-concurrency-hint key-queue-policy key-concurrency-error' : 'key-concurrency-hint key-queue-policy'" />
        </label>
        <div class="key-limit-hint">
          <p v-if="concurrencyLimitError" id="key-concurrency-error" class="input-error-text" role="alert">{{ concurrencyLimitError }}</p>
          <p id="key-concurrency-hint">{{ t('keys.concurrencyLimitHint') }}</p>
          <p id="key-queue-policy">{{ queuePolicyDescription }}<template v-if="queuePolicy && policyStatus === 'stale' && queueApplicable"> {{ t('keys.concurrencyStale') }}</template></p>
        </div>
      </div>

      <div v-if="selectedKey && selectedKey.quota > 0" class="key-usage">
        <KeyQuotaReading :used="selectedKey.quota_used" :limit="selectedKey.quota" :label="t('keys.quotaUsed')" />
        <button type="button" class="btn btn-secondary btn-sm" :title="t('keys.resetQuotaUsed')" @click="emit('reset', 'quota', selectedKey)">{{ t('keys.resetQuotaUsed') }}</button>
      </div>

      <div>
        <div class="key-field" data-test="daily-quota-field">
          <span class="daily-label"><label for="key-daily-quota">{{ t('keys.rateLimit1d') }}</label><KeyDailyNotice /></span>
          <input id="key-daily-quota" v-model.number="formData.rate_limit_1d" type="number" step="any" min="0" class="input" placeholder="0" aria-describedby="key-daily-hint" />
        </div>
        <p class="key-limit-hint mt-2" id="key-daily-hint">{{ t('keys.dailyQuotaHint') }}</p>
      </div>
      <div v-if="selectedKey && selectedKey.rate_limit_1d > 0" class="key-usage">
        <KeyQuotaReading :used="selectedKey.usage_1d" :limit="selectedKey.rate_limit_1d" :label="t('keys.dailyUsed')" />
        <button type="button" class="btn btn-secondary btn-sm" data-test="reset-daily" @click="emit('reset', 'daily', selectedKey)">{{ t('keys.resetDaily') }}</button>
      </div>

      <ul class="segmented" data-testid="key-advanced-settings">
        <li v-if="selectedKey" class="key-option">
          <div class="key-option-head">
            <strong>{{ t('keys.statusLabel') }}</strong>
            <SegmentedControl v-model="formData.status" :options="statusOptions" :label="t('keys.statusLabel')" />
          </div>
        </li>
        <li v-if="canForceOpenAIFast" class="key-option">
          <div class="key-option-head">
            <div><strong>{{ t('keys.forceOpenAIFast') }}</strong><small id="key-force-fast-hint">{{ t('keys.forceOpenAIFastHint') }}</small></div>
            <Toggle v-model="formData.force_openai_fast" :aria-label="t('keys.forceOpenAIFast')" aria-describedby="key-force-fast-hint" :disabled="submitting" data-testid="key-force-openai-fast" />
          </div>
        </li>
        <li v-if="!selectedKey" class="key-option">
          <div class="key-option-head">
            <div><strong>{{ t('keys.customKeyLabel') }}</strong><small>{{ t('keys.customKeyHint') }}</small></div>
            <Toggle v-model="formData.use_custom_key" :aria-label="t('keys.customKeyLabel')" />
          </div>
          <div v-if="formData.use_custom_key" class="key-option-body">
            <input v-model="formData.custom_key" type="text" autocomplete="off" spellcheck="false" class="input font-mono" :aria-label="t('keys.customKeyLabel')" :placeholder="t('keys.customKeyPlaceholder')" :aria-invalid="!!customKeyError" />
            <p v-if="customKeyError" class="input-error-text" role="alert">{{ customKeyError }}</p>
          </div>
        </li>
        <li class="key-option">
          <div class="key-option-head">
            <strong>{{ t('keys.ipRestriction') }}</strong>
            <Toggle v-model="formData.enable_ip_restriction" :aria-label="t('keys.ipRestriction')" />
          </div>
          <div v-if="formData.enable_ip_restriction" class="key-option-body">
            <label v-for="list in ipLists" :key="list.field">
              <span class="input-label">{{ t(list.label) }}</span>
              <textarea v-model="formData[list.field]" rows="3" class="input font-mono" :placeholder="t(list.placeholder)" />
              <span class="input-hint block">{{ t(list.hint) }}</span>
            </label>
          </div>
        </li>
        <li class="key-option">
          <div class="key-option-head">
            <div><strong>{{ t('keys.rateLimitSection') }}</strong><small>{{ t('keys.rateLimitHint') }}</small></div>
            <Toggle v-model="formData.enable_rate_limit" data-test="toggle-rate-limit" :aria-label="t('keys.rateLimitColumn')" />
          </div>
          <div v-if="formData.enable_rate_limit" class="key-option-body">
            <div v-for="limit in rateLimits" :key="limit.field">
              <label><span class="input-label">{{ t(limit.label) }}</span><input v-model.number="formData[limit.field]" type="number" step="0.01" min="0" class="input" placeholder="0" /></label>
              <div v-if="selectedKey && selectedKey[limit.field] > 0" class="key-window">
                <QuotaBar :value="selectedKey[limit.usage] / selectedKey[limit.field] * 100" :tone="usageTone(selectedKey[limit.usage], selectedKey[limit.field])" :label="t(limit.label)" />
                <small>${{ selectedKey[limit.usage]?.toFixed(4) || '0.0000' }} / ${{ selectedKey[limit.field].toFixed(2) }}</small>
              </div>
            </div>
            <button v-if="selectedKey && hasRateLimit(selectedKey)" type="button" class="btn btn-secondary btn-sm justify-self-start" @click="emit('reset', 'rate', selectedKey)">{{ t('keys.resetRateLimitUsage') }}</button>
          </div>
        </li>
        <li class="key-option">
          <div class="key-option-head">
            <div><strong>{{ t('keys.expiration') }}</strong><small v-if="selectedKey?.expires_at">{{ formatDateTime(selectedKey.expires_at) }}</small></div>
            <Toggle v-model="formData.enable_expiration" :aria-label="t('keys.expiresAt')" />
          </div>
          <div v-if="formData.enable_expiration" class="key-option-body">
            <div class="flex flex-wrap gap-2">
              <button v-for="days in [7, 30, 90]" :key="days" type="button" class="chip" :aria-pressed="expirationPreset === days" @click="setExpirationDays(days)">{{ selectedKey ? t('keys.extendDays', { days }) : t('keys.expiresInDays', { days }) }}</button>
            </div>
            <input v-model="formData.expiration_date" type="datetime-local" :required="!selectedKey" class="input" :aria-label="t('keys.expirationDate')" @input="expirationPreset = null" />
          </div>
        </li>
        <li v-if="selectedKey && authStore.isAdmin" class="key-option">
          <div class="key-option-head flex-wrap">
            <button type="button" class="flex min-h-11 flex-1 items-center justify-between gap-2 text-left" data-test="edit-key-model-policy" @click="showModelPolicy = true">
              <strong>{{ t('apiKeyModelPolicy.title') }}</strong>
              <Icon name="chevronRight" size="md" aria-hidden="true" />
            </button>
            <span class="flex flex-wrap gap-1 empty:hidden">
              <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.apiKeyModelPolicy" :user-id="authStore.user?.id" />
              <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.apiKeyLongContext" :user-id="authStore.user?.id" />
              <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.apiKeyContextTokenLimit" :user-id="authStore.user?.id" />
              <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.apiKeyAccountAllowlist" :user-id="authStore.user?.id" />
            </span>
          </div>
        </li>
      </ul>
    </form>
    <template #footer>
      <button type="button" class="btn btn-secondary" @click="emit('close')">{{ t('common.cancel') }}</button>
      <button form="key-form" type="submit" :disabled="submitting" class="btn btn-primary" data-testid="key-form-submit">
        <span v-if="submitting" class="spinner" aria-hidden="true" />{{ submitting ? t('keys.saving') : selectedKey ? t('common.update') : t('common.create') }}
      </button>
    </template>
  </BaseDialog>
  <ApiKeyModelPolicyDialog v-if="selectedKey && authStore.isAdmin" :show="showModelPolicy" :api-key="selectedKey"
    @close="showModelPolicy = false" @updated="emit('policyUpdated', $event)" />
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import type { ApiKey, ApiKeyConcurrencySnapshot } from '@/types'
import type { ConnectClient } from '@/data/connectHub'
import { formatLocalMinute } from '@/utils/dateRange'
import { formatDateTime } from '@/utils/format'
import { KEY_GROUP_PROVIDERS, getKeyGroupProvider, type KeyGroupProvider } from '@/utils/keyGroupProviders'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import ApiKeyModelPolicyDialog from '@/components/admin/user/ApiKeyModelPolicyDialog.vue'
import QuotaBar from '@/components/brand/QuotaBar.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import GroupBadge from '@/components/common/GroupBadge.vue'
import GroupOptionItem from '@/components/common/GroupOptionItem.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import Select from '@/components/common/Select.vue'
import Toggle from '@/components/common/Toggle.vue'
import Icon from '@/components/icons/Icon.vue'
import KeyAdditionalGroups from '@/components/keys/KeyAdditionalGroups.vue'
import { keyWorkbenchText } from '@/components/keys/keyWorkbenchTypes'
import { buildKeySave, concurrencyError, createKeyDraft, customKeyError as validateCustomKey,
  hasRateLimit, rateLimits, supportsFast, usageTone, type KeySave } from './keyDraft'
import type { GroupOption, GroupPricing } from './useKeyCatalog'
import type { PolicyStatus } from './useKeyConcurrency'
import type { ResetKind } from './useKeyActions'
import KeyQuotaReading from './KeyQuotaReading.vue'
import KeyDailyNotice from './KeyDailyNotice.vue'

const props = defineProps<{
  selectedKey?: ApiKey
  client?: ConnectClient
  submitting: boolean
  groupPricing?: GroupPricing
  pricingLoading: boolean
  multiGroupEnabled: boolean
  settingsReady: boolean
  settingsLoading: boolean
  queuePolicy?: ApiKeyConcurrencySnapshot['queue_policy']
  policyStatus: PolicyStatus
}>()
const emit = defineEmits<{
  close: []
  retry: []
  retrySettings: []
  save: [save: KeySave]
  reset: [kind: ResetKind, key: ApiKey]
  policyUpdated: [key: ApiKey]
  needsPolicy: [enabled: boolean]
}>()
const { t, locale } = useI18n()
const authStore = useAuthStore()
const app = useAppStore()
const showModelPolicy = ref(false)
// A new editor session mounts a new draft. Policy and counter updates keep this one.
const formData = ref(createKeyDraft(props.selectedKey))
const expirationPreset = ref<number | null>(null)
watch(() => props.selectedKey?.status, (status, previous) => {
  if (formData.value.status === (previous === 'active' ? 'active' : 'inactive')) {
    formData.value.status = status === 'active' ? 'active' : 'inactive'
  }
})

const pricingError = computed(() => keyWorkbenchText(locale.value).pricingError)
const groups = computed(() => props.groupPricing?.groups ?? [])
const preferred = props.client === 'codex' ? 'openai' : props.client === 'gemini' ? 'other' : 'anthropic'
const createProvider = ref<KeyGroupProvider>(preferred)
const providers = computed(() => KEY_GROUP_PROVIDERS.map(value => ({
  value, label: t(`keys.providers.${value}`),
  disabled: !groups.value.some(group => getKeyGroupProvider(group.platform) === value),
})))
const formGroupOptions = computed(() => {
  const options = props.groupPricing?.options ?? []
  return props.selectedKey ? options : options.filter(option => getKeyGroupProvider(option.badge.platform) === createProvider.value)
})
function selectProvider(provider: KeyGroupProvider) {
  if (provider === createProvider.value) return
  createProvider.value = provider
  formData.value.group_id = null
}
watch(providers, choices => {
  if (props.selectedKey) return
  const available = choices.filter(choice => !choice.disabled)
  if (!available.some(choice => choice.value === createProvider.value)) {
    selectProvider(available.find(choice => choice.value === preferred)?.value ?? available[0]?.value ?? preferred)
  }
  if (!formGroupOptions.value.some(option => option.value === formData.value.group_id)) formData.value.group_id = null
}, { immediate: true })
const canForceOpenAIFast = computed(() => supportsFast(formData.value, groups.value, props.multiGroupEnabled))
const customKeyError = computed(() => {
  const { use_custom_key, custom_key } = formData.value
  const error = use_custom_key && custom_key && validateCustomKey(custom_key)
  return error ? t(error) : ''
})
const concurrencyLimitError = computed(() => {
  const error = concurrencyError(formData.value.concurrency_limit)
  return error ? t(error) : ''
})
const queueApplicable = computed(() => !concurrencyLimitError.value && Number(formData.value.concurrency_limit) > 0)
const queuePolicyDescription = computed(() => {
  if (!queueApplicable.value) return t('keys.queueNotApplicable')
  if (!props.queuePolicy) return t(props.policyStatus === 'loading' ? 'keys.queuePolicyLoading' : 'keys.queuePolicyUnavailable')
  if (props.queuePolicy.max_waiting === 0) return t('keys.queuePolicyOff')
  return t('keys.queuePolicy', { max: props.queuePolicy.max_waiting, seconds: props.queuePolicy.timeout_seconds })
})
watch(queueApplicable, value => emit('needsPolicy', value), { immediate: true })

const statusOptions = computed<{ value: 'active' | 'inactive'; label: string }[]>(() => [
  { value: 'active', label: t('common.active') },
  { value: 'inactive', label: t('common.inactive') }
])

const ipLists = [
  { field: 'ip_whitelist', label: 'keys.ipWhitelist', placeholder: 'keys.ipWhitelistPlaceholder', hint: 'keys.ipWhitelistHint' },
  { field: 'ip_blacklist', label: 'keys.ipBlacklist', placeholder: 'keys.ipBlacklistPlaceholder', hint: 'keys.ipBlacklistHint' },
] as const

function setExpirationDays(days: number) {
  expirationPreset.value = days
  const date = new Date()
  date.setDate(date.getDate() + days)
  formData.value.expiration_date = formatLocalMinute(date)
}

function handleSubmit() {
  if (props.submitting) return
  const save = buildKeySave(formData.value, props.selectedKey, groups.value, props.multiGroupEnabled)
  if (save.error) app.showError(t(save.error))
  else emit('save', save)
}
</script>

<style scoped>
.key-form { display: grid; gap: 16px; }
.key-field { display: block; min-width: 0; padding: 11px 20px 9px; border-radius: 22px; background: var(--ritel-surface-2); cursor: text; transition: border-radius var(--ritel-move-fast), background-color var(--ritel-duration-fx); }
.key-field > span { display: block; color: var(--ritel-muted); font-size: .875rem; }
.key-field .input { min-height: 32px; padding: 0; border-radius: 0; background: transparent; color: inherit; font-size: 1.0625rem; }
.key-field:focus-within { border-radius: 30px; background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); }
.key-field:has([aria-invalid='true']) { box-shadow: inset 0 0 0 2px var(--ritel-danger); }
.key-field .input[aria-invalid='true'] { box-shadow: none; }
.key-field-pair { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.key-limit-hint { display: grid; grid-column: 1 / -1; gap: 2px; padding: 0 20px; color: var(--ritel-muted); font-size: .875rem; }
.key-usage { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 8px 16px; padding: 14px 14px 14px 20px; border-radius: 22px; background: var(--ritel-surface-2); }
.key-field > .daily-label { display: flex; align-items: center; gap: 4px; }
.key-option-head { display: flex; width: 100%; min-height: 68px; align-items: center; justify-content: space-between; gap: 16px; padding: 10px 14px 10px 20px; text-align: left; }
.key-option-head strong { font-weight: 600; }
.key-option-head small { display: block; color: var(--ritel-muted); font-size: .875rem; }
.key-option-body { display: grid; gap: 14px; padding: 2px 20px 20px; }
.key-window { display: grid; gap: 4px; margin-top: 10px; color: var(--ritel-muted); font-variant-numeric: tabular-nums; }
.key-form, .key-form > *, .key-option-body, .key-option-head > *, .key-usage > * { min-width: 0; }
.key-form { grid-template-columns: minmax(0, 1fr); overflow-wrap: anywhere; }
.key-option-head:has(.button-group) { flex-wrap: wrap; }
.key-option-body { grid-template-columns: minmax(0, 1fr); }
.key-form :deep(.button-group) { max-width: 100%; }
@media (max-width: 480px) {
  .key-field-pair, .key-usage { grid-template-columns: minmax(0, 1fr); }
  .key-usage button { justify-self: start; }
  [data-testid="key-form-provider"] :deep(.button-group) { display: grid; grid-template-columns: 1fr 1fr; }
}
</style>
