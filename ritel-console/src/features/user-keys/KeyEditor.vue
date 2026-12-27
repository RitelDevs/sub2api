<template>
  <BaseDialog :show="true" :title="dialogTitle" width="normal" @close="emit('close')">
    <form id="key-form" class="key-form" :inert="submitting" :aria-busy="submitting" @submit.prevent="handleSubmit" @invalid.capture="revealInvalidField">
      <div v-if="selectedKey" class="key-option-head">
        <div class="flex flex-wrap items-center gap-2">
          <code class="text-sm text-ink-muted">{{ maskApiKey(selectedKey.key) }}</code>
          <StatusBadge v-if="!isSwitchable(selectedKey)" :status="selectedKey.status" tone="warning" :label="t(`keys.status.${selectedKey.status}`)" />
        </div>
        <SegmentedControl v-model="formData.status" :options="statusOptions" :label="t('keys.statusLabel')" />
      </div>

      <div>
        <div class="key-option-head mb-2">
          <label id="key-group-label" class="font-semibold" for="key-form-group">{{ t('keys.groupLabel') }}</label>
          <SetupContext v-if="hints" :tool="hints.tool" :model="hints.model" model-test-id="key-creation-model" />
        </div>
        <div v-if="!selectedKey" class="key-providers mb-2" data-testid="key-form-provider">
          <SegmentedControl :model-value="createProvider" :options="providers" :label="t('keys.modelProvider')"
            test-id-prefix="key-provider" @update:model-value="selectProvider" />
          <p v-if="!formGroupOptions.length && (groupPricing || pricingLoading)" class="input-hint" role="status">{{ t(pricingLoading ? 'common.loading' : 'common.noGroupsAvailable') }}</p>
        </div>
        <Select ref="groupInput" :key="selectedKey ? 'edit' : createProvider" id="key-form-group" match-trigger-width
          aria-labelledby="key-group-label key-group-value" aria-describedby="key-group-hint" :model-value="formData.group_id" :error="missingGroup"
          :disabled="!formGroupOptions.length" @update:model-value="selectGroup"
          :options="formGroupOptions" :loading="pricingLoading" :placeholder="t('keys.selectGroup')" :empty-text="groupPricing ? t('common.noGroupsAvailable') : pricingError"
          :search-placeholder="t('keys.searchGroup')" data-testid="key-form-group">
          <template #selected="{ option }">
            <span id="key-group-value" class="flex min-w-0 flex-wrap items-center gap-2 whitespace-normal">
              <GroupBadge v-if="option" v-bind="(option as GroupOption).badge" :truncate="false" />
              <span v-else-if="selectedKey?.group && selectedKey.group_id === formData.group_id">{{ selectedKey.group.name }}</span>
              <span v-else class="text-ink-muted">{{ t('keys.selectGroup') }}</span>
              <span v-if="recommended && recommended.id === formData.group_id" class="text-sm text-ink-muted">{{ t('consoleUi.dashboard.recommended') }}</span>
            </span>
          </template>
          <template #option="{ option, selected }">
            <GroupOptionItem v-bind="(option as GroupOption).badge" :description="(option as GroupOption).description" :selected="selected" />
          </template>
        </Select>
        <div v-if="!groupPricing && !pricingLoading" id="key-group-hint" role="alert" class="input-error-text mt-2">
          {{ pricingError }}
          <button type="button" class="btn btn-secondary btn-sm" data-test="retry-group-pricing" @click="emit('retry')">{{ t('common.retry') }}</button>
        </div>
        <p v-else-if="missingGroup" id="key-group-hint" class="input-error-text mt-2" role="alert" data-testid="key-group-unavailable">{{ workbenchCopy.groupUnavailable }}</p>
        <p v-else id="key-group-hint" :class="formData.group_id || !formGroupOptions.length ? 'sr-only' : 'input-hint'">
          {{ t('keys.groupPricingHint') }}
          <span v-if="!multiGroupEnabled && settings" data-testid="key-single-group-hint">{{ t('keys.singleGroupHint') }}</span>
        </p>
      </div>
      <label>
        <span class="input-label">{{ t('keys.nameLabel') }}</span>
        <input ref="nameInput" v-model="formData.name" type="text" required class="input" :placeholder="t('keys.namePlaceholder')"
          data-testid="key-form-name" @focus="editingName = true" @blur="editingName = false" @input="customName = true" />
      </label>
      <div v-if="!settings && !settingsLoading" role="alert" class="input-error-text">
        {{ t('keys.magpieImport.settingsUnavailable') }}
        <button type="button" class="btn btn-secondary btn-sm" @click="emit('retrySettings')">{{ t('common.retry') }}</button>
      </div>

      <div class="key-options segmented" @toggle.capture="revealSection">
        <KeyAdditionalGroups v-if="multiGroupEnabled && groupPricing && (groups.length > 1 || formData.group_ids.length)" v-dialog-summary v-model="formData.group_ids" :groups="groups" :primary-group-id="formData.group_id" :user-rates="groupPricing.rates" />
        <details :open="showLimitsInitially" data-testid="key-limits">
          <summary tabindex="0"><strong>{{ t('keys.limitsAndExpiry') }}</strong><span>{{ limitSummary }}</span></summary>
          <div class="key-option-body">
            <div>
              <div class="key-option-head mb-2">
                <label class="font-semibold" for="key-total-quota">{{ t('keys.quotaAmount') }}</label>
                <span id="key-total-hint" class="text-sm text-ink-muted">0 = {{ t('keys.noSpendingCap') }}</span>
              </div>
              <input id="key-total-quota" v-model.number="formData.quota" type="number" inputmode="decimal" step="0.01" min="0" class="input" placeholder="0" aria-describedby="key-total-hint" />
            </div>
            <div v-if="selectedKey && selectedKey.quota > 0" class="key-usage">
              <KeyQuotaReading :used="selectedKey.quota_used" :limit="selectedKey.quota" :label="t('keys.quotaUsed')" />
              <button type="button" class="btn btn-secondary btn-sm" :title="t('keys.resetQuotaUsed')" @click="emit('reset', 'quota', selectedKey)">{{ t('keys.resetQuotaUsed') }}</button>
            </div>
            <div data-test="daily-quota-field">
              <div class="daily-label"><label for="key-daily-quota">{{ t('keys.rateLimit1d') }}</label><KeyDailyNotice /></div>
              <input id="key-daily-quota" v-model.number="formData.rate_limit_1d" type="number" inputmode="decimal" step="any" min="0" class="input" placeholder="0" aria-describedby="key-daily-hint" />
              <p class="input-hint" id="key-daily-hint">{{ t('keys.dailyQuotaHint') }}</p>
            </div>
            <div v-if="selectedKey && selectedKey.rate_limit_1d > 0" class="key-usage">
              <KeyQuotaReading :used="selectedKey.usage_1d" :limit="selectedKey.rate_limit_1d" :label="t('keys.dailyUsed')" />
              <button type="button" class="btn btn-secondary btn-sm" data-test="reset-daily" @click="emit('reset', 'daily', selectedKey)">{{ t('keys.resetDaily') }}</button>
            </div>
            <SwitchField v-model="formData.enable_expiration" :label="t('keys.expiresAt')"
              :hint="selectedKey?.expires_at ? formatTimestamp(selectedKey.expires_at) : undefined" />
            <template v-if="formData.enable_expiration">
              <div class="flex flex-wrap gap-2">
                <button v-for="days in [7, 30, 90]" :key="days" type="button" class="chip" :aria-pressed="expirationPreset === days" @click="setExpirationDays(days)">{{ selectedKey ? t('keys.extendDays', { days }) : t('keys.expiresInDays', { days }) }}</button>
              </div>
              <input ref="expirationInput" v-model="formData.expiration_date" type="datetime-local" required class="input" :aria-label="t('keys.expirationDate')" @input="expirationPreset = null" />
            </template>
            <SwitchField v-model="formData.enable_rate_limit" data-test="toggle-rate-limit" :label="workbenchCopy.windowLimits" :hint="formData.enable_rate_limit ? t('keys.rateLimitHint') : undefined" />
            <template v-if="formData.enable_rate_limit">
              <div v-for="limit in rateLimits" :key="limit.field">
                <label><span class="input-label">{{ t(limit.label) }}</span><input v-model.number="formData[limit.field]" type="number" inputmode="decimal" step="0.01" min="0" class="input" placeholder="0" /></label>
                <div v-if="selectedKey && selectedKey[limit.field] > 0" class="key-window">
                  <QuotaBar :value="selectedKey[limit.usage] / selectedKey[limit.field] * 100" :tone="usageTone(selectedKey[limit.usage], selectedKey[limit.field])" :label="t(limit.label)" />
                  <small>${{ selectedKey[limit.usage]?.toFixed(4) || '0.0000' }} / ${{ selectedKey[limit.field].toFixed(2) }}</small>
                </div>
              </div>
              <button v-if="selectedKey && hasRateLimit(selectedKey)" type="button" class="btn btn-secondary btn-sm justify-self-start" @click="emit('reset', 'rate', selectedKey)">{{ t('keys.resetRateLimitUsage') }}</button>
            </template>
          </div>
        </details>
        <details data-testid="key-advanced-settings">
          <summary tabindex="0"><strong>{{ t('keys.advancedOptions') }}</strong><span v-if="advancedSummary">{{ advancedSummary }}</span></summary>
          <div class="key-option-body">
            <div>
              <label class="input-label" for="key-concurrency-limit">{{ t('keys.concurrencyLimit') }}</label>
              <input id="key-concurrency-limit" ref="concurrencyInput" v-model.number="formData.concurrency_limit" type="number" inputmode="numeric" min="0" step="1" placeholder="0" class="input" :aria-invalid="!!concurrencyLimitError"
                :aria-describedby="concurrencyLimitError ? 'key-concurrency-hint key-queue-policy key-concurrency-error' : 'key-concurrency-hint key-queue-policy'" />
              <span v-if="concurrencyLimitError" id="key-concurrency-error" class="input-error-text block" role="alert">{{ concurrencyLimitError }}</span>
              <span id="key-concurrency-hint" class="input-hint block">{{ t('keys.concurrencyLimitHint') }}</span>
              <span id="key-queue-policy" :class="queueApplicable ? 'input-hint block' : 'sr-only'">{{ queuePolicyDescription }}<template v-if="queuePolicy && policyStatus === 'stale' && queueApplicable"> {{ t('keys.concurrencyStale') }}</template></span>
            </div>
            <SwitchField v-if="canForceOpenAIFast" v-model="formData.force_openai_fast" :label="t('keys.forceOpenAIFast')" :hint="t('keys.forceOpenAIFastHint')" data-testid="key-force-openai-fast" />
            <SwitchField v-if="!selectedKey" v-model="formData.use_custom_key" :label="t('keys.customKeyLabel')" />
            <div v-if="formData.use_custom_key">
              <input ref="customInput" v-model="formData.custom_key" type="text" required autocomplete="off" spellcheck="false" class="input font-mono" :aria-label="t('keys.customKeyLabel')" :placeholder="t('keys.customKeyPlaceholder')" :aria-invalid="!!customKeyError" aria-describedby="key-custom-hint" />
              <p v-if="customKeyError" id="key-custom-hint" class="input-error-text" role="alert">{{ customKeyError }}</p>
              <p v-else id="key-custom-hint" class="input-hint">{{ t('keys.customKeyHint') }}</p>
            </div>
            <SwitchField v-model="formData.enable_ip_restriction" :label="t('keys.ipRestriction')" />
            <template v-if="formData.enable_ip_restriction">
              <label v-for="list in ipLists" :key="list.field">
                <span class="input-label">{{ t(list.label) }}</span>
                <textarea v-model="formData[list.field]" rows="3" class="input font-mono" :placeholder="t(list.placeholder)" />
                <span class="input-hint block">{{ t(list.hint) }}</span>
              </label>
            </template>
            <div v-if="selectedKey && authStore.isAdmin" class="key-option-head">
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
          </div>
        </details>
      </div>
    </form>
    <template #footer>
      <button v-if="selectedKey" type="button" class="btn btn-secondary" @click="emit('close')">{{ t('common.cancel') }}</button>
      <button v-else-if="hints?.returnToConnect" type="button" class="btn btn-ghost key-back" :disabled="submitting" @click="backToSetup(hints)">
        <Icon name="arrowLeft" size="sm" aria-hidden="true" />{{ t('common.back') }}
      </button>
      <button form="key-form" type="submit" :disabled="submitDisabled" class="btn btn-primary key-submit" data-testid="key-form-submit">
        <span v-if="submitting && submittedAction !== 'copy'" class="spinner" aria-hidden="true" />
        <Icon v-else :name="selectedKey ? 'check' : 'link'" size="sm" aria-hidden="true" />
        {{ selectedKey ? t('common.save') : workbenchCopy.createAndSetup }}
      </button>
      <button v-if="!selectedKey && !hints?.returnToConnect" form="key-form" type="submit" value="copy" :disabled="submitDisabled"
        class="btn btn-ghost key-submit" data-testid="key-form-copy">
        <span v-if="submitting && submittedAction === 'copy'" class="spinner" aria-hidden="true" />
        <Icon v-else name="copy" size="sm" aria-hidden="true" />{{ t('keys.createAndCopy') }}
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
import type { ApiKey, ApiKeyConcurrencySnapshot, PublicSettings } from '@/types'
import SetupContext from '@/components/keys/SetupContext.vue'
import { clientName } from '@/data/connectHub'
import { formatLocalMinute } from '@/utils/dateRange'
import { formatMoney, formatTimestamp } from '@/utils/consoleDisplay'
import { maskApiKey } from '@/utils/maskApiKey'
import { dailyExhausted, connectionStatus, isSwitchable } from './keyAccess'
import { useKeyGroupSelection } from './useKeyGroupSelection'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import ApiKeyModelPolicyDialog from '@/components/admin/user/ApiKeyModelPolicyDialog.vue'
import QuotaBar from '@/components/brand/QuotaBar.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import GroupBadge from '@/components/common/GroupBadge.vue'
import GroupOptionItem from '@/components/common/GroupOptionItem.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import Select from '@/components/common/Select.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import SwitchField from '@/components/common/SwitchField.vue'
import Icon from '@/components/icons/Icon.vue'
import KeyAdditionalGroups from '@/components/keys/KeyAdditionalGroups.vue'
import { keyWorkbenchText } from '@/components/keys/keyWorkbenchTypes'
import { buildKeySave, concurrencyError, createKeyDraft, customKeyError as validateCustomKey,
  hasRateLimit, rateLimits, supportsFast, usageTone, type KeySave } from './keyDraft'
import type { GroupOption, GroupPricing } from './useKeyCatalog'
import type { AfterCreate } from './useKeyEditor'
import type { KeyCreationHints } from './setupNavigation'
import type { PolicyStatus } from './useKeyConcurrency'
import type { ResetKind } from './useKeyActions'
import KeyQuotaReading from './KeyQuotaReading.vue'
import KeyDailyNotice from './KeyDailyNotice.vue'

const props = defineProps<{
  selectedKey?: ApiKey
  hints?: KeyCreationHints
  settings: PublicSettings | null
  existingNames: Set<string>
  submitting: boolean
  groupPricing?: GroupPricing
  pricingLoading: boolean
  multiGroupEnabled: boolean
  settingsLoading: boolean
  queuePolicy?: ApiKeyConcurrencySnapshot['queue_policy']
  policyStatus: PolicyStatus
}>()
const emit = defineEmits<{
  close: []
  back: [hints: KeyCreationHints]
  retry: []
  retrySettings: []
  save: [save: KeySave, action: AfterCreate]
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
const nameInput = ref<HTMLInputElement>()
const groupInput = ref<InstanceType<typeof Select>>()
const customInput = ref<HTMLInputElement>()
const expirationInput = ref<HTMLInputElement>()
const concurrencyInput = ref<HTMLInputElement>()
const editingName = ref(false)
const customName = ref(false)
const expirationPreset = ref<number | null>(null)
const submittedAction = ref<AfterCreate>()
const submitDisabled = computed(() => props.submitting || !formData.value.group_id || !props.settings ||
  props.settingsLoading || (!props.selectedKey && props.pricingLoading))
watch(() => props.selectedKey?.status, (status, previous) => {
  if (formData.value.status === (previous === 'active' ? 'active' : 'inactive')) {
    formData.value.status = status === 'active' ? 'active' : 'inactive'
  }
})

const workbenchCopy = computed(() => keyWorkbenchText(locale.value))
const dialogTitle = computed(() => props.selectedKey ? t('keys.editKey') : props.hints?.client
  ? workbenchCopy.value.createFor(clientName(props.hints.client)) : workbenchCopy.value.create)
const pricingError = computed(() => workbenchCopy.value.pricingError)
const { groups, createProvider, providers, formGroupOptions, missingGroup, recommended, selectProvider, selectGroup, changedPrimary } = useKeyGroupSelection(props, formData)
function backToSetup(hints: KeyCreationHints) {
  // A changed primary invalidates both the old key and its model catalog.
  if (!changedPrimary.value) return emit('back', hints)
  emit('back', { returnToConnect: true, client: hints.client, tool: hints.tool, groupId: formData.value.group_id ?? undefined, pickKey: true })
}
// Replacing a focused input collapses its selection before the first keystroke.
watch([() => formData.value.group_id, () => props.existingNames, editingName], ([id, names]) => {
  if (props.selectedKey || editingName.value || customName.value) return
  const { client, groupId, returnToConnect } = props.hints ?? {}
  const base = returnToConnect && client && !groupId ? clientName(client)
    : formGroupOptions.value.find(option => option.value === id)?.label || t('keys.namePlaceholder')
  let name = base
  for (let n = 2; names.has(name); n++) name = `${base} ${n}`
  formData.value.name = name
}, { immediate: true })
const canForceOpenAIFast = computed(() => supportsFast(formData.value, groups.value, props.multiGroupEnabled))
const showLimitsInitially = !!props.selectedKey && (dailyExhausted(props.selectedKey) ||
  ['keys.status.expired', 'keys.status.quota_exhausted'].includes(connectionStatus(props.selectedKey)))
const limitSummary = computed(() => {
  const draft = formData.value
  const caps = [
    draft.quota && t('keys.totalCap', { amount: formatMoney(draft.quota) }),
    draft.rate_limit_1d && t('keys.dailyCap', { amount: formatMoney(draft.rate_limit_1d) }),
    draft.enable_rate_limit && workbenchCopy.value.windowLimits,
  ].filter(Boolean)
  const expiry = draft.enable_expiration ? formatTimestamp(draft.expiration_date) : t('keys.noExpiration')
  return [...(caps.length ? caps : [t('keys.noSpendingCap')]), expiry].filter(Boolean).join(' · ')
})
const advancedSummary = computed(() => {
  const draft = formData.value
  const active = [
    Number(draft.concurrency_limit) && t('keys.concurrencyLimit'),
    draft.enable_ip_restriction && t('keys.ipRestriction'),
    draft.use_custom_key && t('keys.customKeyLabel'),
    canForceOpenAIFast.value && draft.force_openai_fast && t('keys.forceOpenAIFast'),
  ].filter(Boolean)
  return active.length > 1 ? t('keys.configuredOptions', { count: active.length }) : active[0]
})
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
  { value: 'inactive', label: t(props.selectedKey && !isSwitchable(props.selectedKey) ? 'keys.keepStatus' : 'common.inactive') }
])

const ipLists = [
  { field: 'ip_whitelist', label: 'keys.ipWhitelist', placeholder: 'keys.ipWhitelistPlaceholder', hint: 'keys.ipWhitelistHint' },
  { field: 'ip_blacklist', label: 'keys.ipBlacklist', placeholder: 'keys.ipBlacklistPlaceholder', hint: 'keys.ipBlacklistHint' },
] as const

function setExpirationDays(days: number) {
  expirationPreset.value = days
  const currentExpiry = Date.parse(props.selectedKey?.expires_at ?? '')
  const date = new Date(currentExpiry > Date.now() ? currentExpiry : Date.now())
  date.setDate(date.getDate() + days)
  formData.value.expiration_date = formatLocalMinute(date)
}

// BaseDialog's focus loop recognizes explicit tabindex and skips display:none ancestors.
const vDialogSummary = {
  mounted(section: HTMLDetailsElement) { section.querySelector('summary')?.setAttribute('tabindex', '0') },
}
function revealSection(event: Event) {
  const section = event.target
  if (section instanceof HTMLDetailsElement && section.open && section.firstElementChild === document.activeElement) {
    section.scrollIntoView?.({ block: 'nearest' })
  }
}
function revealInvalidField(event: Event) {
  if (event.target instanceof HTMLElement) reveal(event.target)
}
function reveal(field?: HTMLElement) {
  const section = field?.closest('details')
  if (section) section.open = true
}
function handleSubmit(event: SubmitEvent) {
  if (props.submitting || props.settingsLoading || !props.settings) return
  if (props.hints && (props.pricingLoading || !formGroupOptions.value.some(option => option.value === formData.value.group_id))) {
    app.showError(t('keys.groupRequired'))
    groupInput.value?.focus?.()
    return
  }
  const save = buildKeySave(formData.value, props.selectedKey, groups.value, props.multiGroupEnabled)
  if (!save.error) {
    const copy = !props.selectedKey && !props.hints?.returnToConnect && event.submitter?.getAttribute('value') === 'copy'
    submittedAction.value = copy ? 'copy' : 'connect'
    return emit('save', save, submittedAction.value)
  }
  app.showError(t(save.error))
  if (save.error === 'keys.groupRequired') return groupInput.value?.focus?.()
  const field = save.error === 'common.required' ? nameInput.value
    : save.error === 'keys.concurrencyLimitInvalid' ? concurrencyInput.value
      : save.error.startsWith('keys.customKey') ? customInput.value : expirationInput.value
  reveal(field)
  field?.focus()
}
</script>

<style scoped>
.key-form, .key-option-body { display: grid; grid-template-columns: minmax(0, 1fr); gap: 18px; overflow-wrap: anywhere; }
.key-form > *, .key-option-body > *, .key-usage > * { min-width: 0; }
.key-option-head, .daily-label { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.key-option-head { justify-content: space-between; }
.daily-label { margin-bottom: 8px; font-weight: 600; }
.key-providers :deep(.button-group) { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); }
.key-providers :deep(.button-group > button) { padding-inline: 4px; font-size: .9375rem; white-space: normal; }
.key-options :deep(details:not([open]) > :not(summary)) { display: none; }
.key-options summary { min-height: 56px; flex-wrap: wrap; gap: 0 12px; padding-block: 10px; padding-inline-start: 20px; border-radius: inherit; }
.key-options summary strong { margin-right: auto; font-weight: 600; }
.key-options summary span { color: var(--ritel-muted); font-size: .875rem; }
.key-option-body { padding: 4px 20px 20px; }
.key-option-body :is(input, textarea) { scroll-margin-block: 24px 64px; }
.key-usage { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 8px 16px; }
.key-window { display: grid; gap: 4px; margin-top: 10px; color: var(--ritel-muted); font-variant-numeric: tabular-nums; }
.key-submit { min-width: 0; white-space: normal; gap: 6px; }
.key-submit:has(+ .key-submit), .key-submit + .key-submit { flex: 1 1 auto; align-self: stretch; padding-inline: 10px; }
@media (max-width: 520px) {
  .key-usage { grid-template-columns: minmax(0, 1fr); }
  .key-usage button { justify-self: start; white-space: normal; }
  .key-providers :deep(.button-group) { grid-template-columns: 1fr 1fr; }
  .key-submit { padding-inline: 14px; }
}
@media (max-width: 360px) {
  .key-form { gap: 12px; }
  .key-options summary { min-height: 50px; padding-block: 8px; }
  .key-back, .key-submit { padding-inline: 8px; font-size: .9375rem; gap: 4px; }
}
</style>
