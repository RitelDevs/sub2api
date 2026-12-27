<template>
  <BaseDialog
    :show="show"
    :title="t(monitor ? 'admin.channelMonitor.editTitle' : 'admin.channelMonitor.createTitle')"
    width="wide"
    @close="emit('close')"
  >
    <form :key="session" id="channel-monitor-form" class="space-y-5" @submit.prevent="submit">
      <div class="grid gap-4 sm:grid-cols-2">
        <div v-for="field in identityFields" :key="field.name" class="min-w-0">
          <label :for="fieldId(field.name)" class="input-label">
            {{ t(field.label) }} <span v-if="field.required" aria-hidden="true" class="text-red-500">*</span>
          </label>
          <input
            :id="fieldId(field.name)" v-model="form[field.name]" type="text" class="input"
            :required="field.required" :placeholder="t(`${field.label}Placeholder`)"
          />
        </div>
      </div>

      <fieldset class="min-w-0">
        <legend class="input-label">
          {{ t('admin.channelMonitor.form.provider') }} <span aria-hidden="true" class="text-red-500">*</span>
        </legend>
        <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <button
            v-for="provider in providers" :key="provider" type="button"
            :data-testid="`monitor-provider-${provider}`" :aria-pressed="form.provider === provider"
            class="flex min-h-11 min-w-0 items-center justify-center gap-2 rounded-full px-2 py-2 text-sm font-medium transition-colors"
            :class="providerPickerClass(provider, form.provider === provider)"
            @click="changeProvider(form, provider)"
          >
            <ProviderIcon :provider="provider" :size="18" class="shrink-0" />
            <span class="min-w-0 [overflow-wrap:anywhere]">{{ providerLabel(provider) }}</span>
          </button>
        </div>
      </fieldset>

      <div>
        <div class="input-label">{{ t('admin.channelMonitor.form.checkMode') }}</div>
        <SegmentedControl
          :model-value="form.check_mode" :options="checkModes" :label="t('admin.channelMonitor.form.checkMode')"
          class="monitor-modes grid w-full grid-cols-3" data-testid="monitor-check-mode" test-id-prefix="monitor-check-mode"
          :aria-describedby="fieldId('check-mode-hint')" @update:model-value="changeCheckMode(form, $event)"
        />
        <p :id="fieldId('check-mode-hint')" class="input-hint">{{ t(`${modeLabel[form.check_mode]}Hint`) }}</p>
      </div>

      <MonitorLinkedAccountField
        v-if="fields.quota" :key="form.provider" :id="fieldId('account_id')"
        v-model="form.account_id" :provider="form.provider"
      />

      <template v-if="fields.probe">
        <div v-if="fields.protocol">
          <div class="input-label">{{ t('admin.channelMonitor.form.apiMode') }}</div>
          <SegmentedControl
            :model-value="form.api_mode" :options="apiModes" :label="t('admin.channelMonitor.form.apiMode')"
            class="monitor-modes grid w-full grid-cols-2" test-id-prefix="monitor-api-mode"
            :aria-describedby="fieldId('api-mode-hint')" @update:model-value="changeApiMode(form, $event)"
          />
          <p :id="fieldId('api-mode-hint')" class="input-hint">{{ t(`${modeLabel[form.api_mode]}Hint`) }}</p>
        </div>

        <div>
          <label :for="fieldId('endpoint')" class="input-label">
            {{ t('admin.channelMonitor.form.endpoint') }} <span aria-hidden="true" class="text-red-500">*</span>
          </label>
          <div class="flex flex-col gap-2 sm:flex-row">
            <input
              :id="fieldId('endpoint')" v-model="form.endpoint" data-testid="monitor-endpoint" type="text"
              inputmode="url" required class="input min-w-0 sm:flex-1" :placeholder="t('admin.channelMonitor.form.endpointPlaceholder')"
            />
            <button type="button" class="btn btn-secondary" @click="useCurrentDomain">
              {{ t('admin.channelMonitor.form.useCurrentDomain') }}
            </button>
          </div>
        </div>

        <div>
          <label :for="fieldId('api_key')" class="input-label">
            {{ t('admin.channelMonitor.form.apiKey') }} <span v-if="!monitor" aria-hidden="true" class="text-red-500">*</span>
          </label>
          <div class="flex flex-col gap-2 sm:flex-row">
            <input
              :id="fieldId('api_key')" v-model="form.api_key" type="password" :required="!monitor"
              class="input min-w-0 sm:flex-1" autocomplete="new-password"
              :placeholder="t(monitor ? 'admin.channelMonitor.form.apiKeyEditPlaceholder' : 'admin.channelMonitor.form.apiKeyPlaceholder')"
            />
            <button type="button" class="btn btn-secondary" @click="openKeyPicker">
              {{ t('admin.channelMonitor.form.useMyKey') }}
            </button>
          </div>
          <p v-if="monitor?.api_key_masked" class="input-hint break-all">{{ monitor.api_key_masked }}</p>
        </div>

        <div>
          <label :for="fieldId('primary_model')" class="input-label">
            {{ t('admin.channelMonitor.form.primaryModel') }} <span aria-hidden="true" class="text-red-500">*</span>
          </label>
          <input
            :id="fieldId('primary_model')" v-model="form.primary_model" data-testid="monitor-primary-model"
            type="text" required class="input font-medium" :class="getPlatformTextClass(form.provider)"
            :placeholder="t('admin.channelMonitor.form.primaryModelPlaceholder')"
          />
        </div>

        <fieldset class="min-w-0">
          <legend class="input-label">{{ t('admin.channelMonitor.form.extraModels') }}</legend>
          <ModelTagInput
            v-model:models="form.extra_models" :platform="form.provider"
            :placeholder="t('admin.channelMonitor.form.extraModelsPlaceholder')"
          />
        </fieldset>

        <div v-if="fields.streaming">
          <label for="monitor-stream-probe" class="flex flex-wrap items-center gap-2 font-medium">
            <input
              id="monitor-stream-probe" v-model="form.stream" data-testid="monitor-stream-probe" type="checkbox"
              :aria-label="t('admin.channelMonitor.form.streamProbe')" :aria-describedby="fieldId('stream-hint')"
            />
            {{ t('admin.channelMonitor.form.streamProbe') }}
            <NewFeatureBadge class="monitor-notice" :notice-id="NEW_FEATURE_NOTICES.channelMonitorStreamProbe" :user-id="auth.user?.id" />
          </label>
          <p :id="fieldId('stream-hint')" class="text-sm text-ink-muted [overflow-wrap:anywhere]">
            {{ t('admin.channelMonitor.form.streamProbeHint') }}
          </p>
        </div>

        <details class="monitor-advanced rounded-2xl bg-surface-2 px-4 py-2">
          <summary class="min-h-11 font-medium">{{ t('admin.channelMonitor.advanced.section') }}</summary>
          <p class="input-hint">{{ t('admin.channelMonitor.advanced.sectionHint') }}</p>
          <div class="my-4">
            <label :for="fieldId('template_id')" class="input-label">{{ t('admin.channelMonitor.templateField.label') }}</label>
            <Select
              :id="fieldId('template_id')" :model-value="form.template_id" :options="templateOptions"
              :aria-label="t('admin.channelMonitor.templateField.label')" :loading="templatesLoading" match-trigger-width
              :placeholder="t('admin.channelMonitor.templateField.placeholder')" @update:model-value="selectTemplate"
            />
            <p class="input-hint">{{ t('admin.channelMonitor.templateField.applyHint') }}</p>
          </div>
          <MonitorAdvancedRequestConfig
            :provider="form.provider" :api-mode="form.api_mode"
            v-model:extra-headers="form.extra_headers"
            v-model:body-override-mode="form.body_override_mode"
            v-model:body-override="form.body_override"
          />
        </details>
      </template>

      <div class="grid gap-4 sm:grid-cols-2">
        <div v-for="field in scheduleFields" :key="field.name" class="min-w-0">
          <label :for="fieldId(field.name)" class="input-label">
            {{ t(field.label) }} <span v-if="field.required" aria-hidden="true" class="text-red-500">*</span>
          </label>
          <input
            :id="fieldId(field.name)" v-model.number="form[field.name]" type="number" inputmode="numeric" class="input"
            :required="field.required" :min="field.min" :max="field.max" :aria-describedby="fieldId(`${field.name}-hint`)"
          />
          <p :id="fieldId(`${field.name}-hint`)" class="input-hint">{{ t(`${field.label}Hint`) }}</p>
        </div>
      </div>
      <label class="flex min-h-11 cursor-pointer items-center justify-between gap-3 font-medium">
        {{ t('admin.channelMonitor.form.enabled') }}
        <Toggle v-model="form.enabled" :aria-label="t('admin.channelMonitor.form.enabled')" />
      </label>
    </form>

    <template #footer>
      <div class="flex flex-wrap justify-end gap-3">
        <button type="button" class="btn btn-secondary" @click="emit('close')">{{ t('common.cancel') }}</button>
        <button type="submit" form="channel-monitor-form" :disabled="submitting" class="btn btn-primary">
          {{ t(submitting ? 'common.submitting' : monitor ? 'common.update' : 'common.create') }}
        </button>
      </div>
    </template>
  </BaseDialog>

  <MonitorKeyPickerDialog
    :show="showKeyPicker" :loading="keysLoading" :keys="activeKeys" :provider="form.provider"
    :user-group-rates="groupRates" @close="showKeyPicker = false" @pick="pickKey"
  />
</template>

<script setup lang="ts">
import { computed, ref, shallowRef, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import type { APIMode, ChannelMonitor, CheckMode } from '@/api/admin/channelMonitor'
import type { ChannelMonitorTemplate } from '@/api/admin/channelMonitorTemplate'
import { userGroupsAPI } from '@/api/groups'
import { keysAPI } from '@/api/keys'
import type { ApiKey } from '@/types'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { extractApiErrorMessage } from '@/utils/apiError'
import { API_MODES, CHECK_MODES, PROVIDER_ANTHROPIC, PROVIDER_OPENAI, PROVIDERS } from '@/constants/channelMonitor'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useChannelMonitorFormat } from '@/composables/useChannelMonitorFormat'
import BaseDialog from '@/components/common/BaseDialog.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import Select from '@/components/common/Select.vue'
import Toggle from '@/components/common/Toggle.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import ProviderIcon from '@/components/user/monitor/ProviderIcon.vue'
import ModelTagInput from '@/components/admin/channel/ModelTagInput.vue'
import { getPlatformTextClass } from '@/components/admin/channel/types'
import MonitorLinkedAccountField from '@/features/admin-monitor-form/MonitorLinkedAccountField.vue'
import {
  applyTemplate, canCheck, changeApiMode, changeCheckMode, changeProvider, matchesTemplate,
  maxInterval, minInterval, monitorDraft, monitorFields, normalizeApiMode, prepareMonitorSave,
} from '@/features/admin-monitor-form/monitorForm'
import MonitorKeyPickerDialog from './MonitorKeyPickerDialog.vue'
import MonitorAdvancedRequestConfig from './MonitorAdvancedRequestConfig.vue'

const props = defineProps<{ show: boolean; monitor: ChannelMonitor | null }>()
const emit = defineEmits<{ close: []; saved: [] }>()
const { t } = useI18n()
const app = useAppStore()
const auth = useAuthStore()
const { providerLabel, providerPickerClass } = useChannelMonitorFormat()
const scope = useId()
const fieldId = (name: string) => `monitor-${scope}-${name}`
const session = ref(0)
const form = ref(monitorDraft(null))
const fields = computed(() => monitorFields(form.value))
const submitting = ref(false)
const providers = [PROVIDER_ANTHROPIC, ...PROVIDERS.filter(value => value !== PROVIDER_ANTHROPIC)]

const identityFields = [
  { name: 'name', label: 'admin.channelMonitor.form.name', required: true },
  { name: 'group_name', label: 'admin.channelMonitor.form.groupName', required: false },
] as const
const scheduleFields = computed(() => [
  { name: 'interval_seconds', label: 'admin.channelMonitor.form.intervalSeconds', required: true, min: minInterval, max: maxInterval },
  { name: 'jitter_seconds', label: 'admin.channelMonitor.form.jitterSeconds', required: false, min: 0, max: fields.value.maxJitter },
] as const)
const modeLabel: Record<CheckMode | APIMode, string> = {
  probe: 'admin.channelMonitor.form.checkModeProbe',
  quota: 'admin.channelMonitor.form.checkModeQuota',
  quota_probe: 'admin.channelMonitor.form.checkModeQuotaProbe',
  chat_completions: 'admin.channelMonitor.form.apiModeChatCompletions',
  responses: 'admin.channelMonitor.form.apiModeResponses',
}
const checkModes = computed(() => CHECK_MODES.map(value => ({
  value, label: t(modeLabel[value]), disabled: !canCheck(form.value.provider, value),
})))
const apiModes = computed(() => API_MODES.map(value => ({ value, label: t(modeLabel[value]) })))

const templates = shallowRef<ChannelMonitorTemplate[]>([])
const templatesLoading = ref(false)
const templateOptions = computed(() => [
  { value: null, label: t('admin.channelMonitor.templateField.none') },
  ...templates.value.filter(item => matchesTemplate(form.value, item)).map(item => ({
    value: item.id,
    label: item.provider === PROVIDER_OPENAI ? `${item.name} · ${t(modeLabel[normalizeApiMode(item.api_mode)])}` : item.name,
  })),
])

async function loadTemplates() {
  if (templates.value.length || templatesLoading.value) return
  templatesLoading.value = true
  try {
    templates.value = (await adminAPI.channelMonitorTemplate.list()).items
  } catch (error) {
    // A template is optional. Keep the existing snapshot and retry on the next open.
    console.warn('load monitor templates failed', error)
  } finally {
    templatesLoading.value = false
  }
}

function selectTemplate(id: number | null) {
  const template = templates.value.find(item => item.id === id)
  if (id == null || template) applyTemplate(form.value, template ?? null)
}

function useCurrentDomain() {
  form.value.endpoint = window.location.origin
}

const showKeyPicker = ref(false)
const keysLoading = ref(false)
const activeKeys = shallowRef<ApiKey[]>([])
const groupRates = shallowRef<Record<number, number>>({})

async function openKeyPicker() {
  showKeyPicker.value = true
  if (activeKeys.value.length || keysLoading.value) return
  keysLoading.value = true
  try {
    const [result, rates] = await Promise.all([
      keysAPI.list(1, 100, { status: 'active' }),
      userGroupsAPI.getUserGroupRates(),
    ])
    const now = Date.now()
    activeKeys.value = (result.items ?? []).filter(key =>
      key.status === 'active' && (!key.expires_at || new Date(key.expires_at).getTime() > now),
    )
    groupRates.value = rates
  } catch (error) {
    if (showKeyPicker.value) app.showError(extractApiErrorMessage(error, t('admin.channelMonitor.form.noActiveKey')))
  } finally {
    keysLoading.value = false
  }
}

function pickKey(key: ApiKey) {
  form.value.api_key = key.key
  showKeyPicker.value = false
}

watch([() => props.show, () => props.monitor], ([show, monitor]) => {
  showKeyPicker.value = false
  if (!show) return
  session.value++
  submitting.value = false
  form.value = monitorDraft(monitor, app.cachedPublicSettings?.channel_monitor_default_interval_seconds)
  void loadTemplates()
}, { immediate: true })

async function submit() {
  if (submitting.value) return
  const request = prepareMonitorSave(form.value, props.monitor?.id)
  if (request.kind === 'invalid') {
    app.showError(t(request.message))
    document.getElementById(fieldId(request.field))?.focus()
    return
  }
  const started = session.value
  submitting.value = true
  try {
    if (request.kind === 'update') await adminAPI.channelMonitor.update(request.id, request.payload)
    else await adminAPI.channelMonitor.create(request.payload)
    app.showSuccess(t(request.kind === 'update' ? 'admin.channelMonitor.updateSuccess' : 'admin.channelMonitor.createSuccess'))
    emit('saved')
    if (props.show && started === session.value) emit('close')
  } catch (error) {
    app.showError(extractApiErrorMessage(error, t('common.error')))
  } finally {
    if (started === session.value) submitting.value = false
  }
}
</script>

<style scoped>
.monitor-notice { min-height: 44px; }
.monitor-modes :deep(button) {
  min-width: 0;
  padding: 8px;
  white-space: normal;
  overflow-wrap: anywhere;
  font-size: .9375rem;
}

/* The shared header editor has a fixed-width name column. Stack each pair in
   narrow dialogs and keep the delete target alongside its own row. */
.monitor-advanced :deep(button) { min-height: 44px; min-width: 44px; }
@media (max-width: 639px) {
  .monitor-advanced :deep(div:has(> input + input)) {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
  }
  .monitor-advanced :deep(div:has(> input + input) > input) { width: 100%; min-width: 0; }
  .monitor-advanced :deep(div:has(> input + input) > button) { grid-area: 1 / 2 / 3; }
  .monitor-advanced :deep(.grid > button) { min-width: 0; padding-inline: 4px; overflow-wrap: anywhere; }
}
</style>
