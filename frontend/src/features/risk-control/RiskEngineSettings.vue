<template>
  <fieldset :disabled="busy" class="min-w-0 space-y-4">
    <div class="flex flex-wrap items-center gap-x-5 gap-y-2">
      <AppHeading as="h3" variant="subsection">{{ t('admin.riskControl.engine') }}</AppHeading>
      <SegmentedControl :model-value="profile.engine" data-test="audit-engine-select" @update:model-value="$emit('switch-engine', $event)" :label="t('admin.riskControl.engine')"
        :options="engineOptions" :disabled="busy" />
      <span class="min-w-0 font-mono text-sm text-ink-muted [overflow-wrap:anywhere]">{{ profile.model }}</span>
    </div>
    <p v-if="engine === 'typesafe'" class="text-sm text-[var(--ritel-orange-deep)]" role="status">{{ t('admin.riskControl.typeSafeNotice') }}</p>
    <details ref="connection" class="rounded-[18px] bg-surface-2 px-4" data-test="audit-connection">
      <summary class="text-sm font-medium">{{ urlLabel }} · {{ t('admin.riskControl.model') }} · {{ t('admin.riskControl.proxy') }} · {{ t('admin.riskControl.sampleRate') }}</summary>
      <div class="grid gap-4 py-4 sm:grid-cols-2 lg:grid-cols-3">
        <label class="min-w-0 sm:col-span-2">
          <span class="input-label">{{ urlLabel }}</span>
          <input ref="baseUrlInput" v-model.trim="profile.base_url" data-test="audit-base-url" type="url" class="input" :placeholder="engineDefaults[engine].base_url" />
          <span v-if="engine === 'typesafe'" data-test="audit-base-url-hint" class="input-hint block">{{ t('admin.riskControl.typeSafeBaseUrlHint') }}</span>
        </label>
        <label><span class="input-label">{{ t('admin.riskControl.model') }}</span>
          <input v-model.trim="profile.model" data-test="audit-model" type="text" class="input" :placeholder="engineDefaults[engine].model" />
        </label>
        <label><span class="input-label">{{ t('admin.riskControl.timeoutMs') }}</span>
          <input v-model.number="profile.timeout_ms" type="number" min="500" max="30000" class="input" />
        </label>
        <label><span class="input-label">{{ t('admin.riskControl.retryCount') }}</span>
          <input v-model.number="profile.retry_count" type="number" min="0" max="5" class="input" />
        </label>
        <label><span class="input-label">{{ t('admin.riskControl.sampleRate') }} (%)</span>
          <input v-model.number="sampleRate" type="number" min="0" max="100" step="1" class="input" />
        </label>
        <div class="sm:col-span-2">
          <span :id="proxyLabel" class="input-label">{{ t('admin.riskControl.proxy') }}</span>
          <ProxySelector v-model="profile.proxy_id" :disabled="busy" :proxies="proxies" :aria-labelledby="proxyLabel" />
          <p class="input-hint">{{ t('admin.riskControl.proxyHint') }}</p>
        </div>
      </div>
    </details>
    <div class="grid gap-6 lg:grid-cols-2">
      <div class="min-w-0 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <AppHeading as="h3" variant="subsection">{{ t('admin.riskControl.apiKeys') }}</AppHeading>
          <button v-if="profile.api_key_configured" type="button" class="btn btn-ghost btn-sm" @click="toggleClear">
            {{ t(profile.clear_api_key ? 'admin.riskControl.keepApiKey' : 'admin.riskControl.clearApiKey') }}
          </button>
        </div>
        <p v-if="profile.clear_api_key" role="status" class="text-[var(--ritel-rose-deep)]">{{ t('admin.riskControl.apiKeyWillClear') }}</p>
        <template v-else>
          <details :key="engine" :open="!profile.api_key_configured || !!keys.length || replacing" data-test="key-input" class="rounded-[18px] bg-surface-2 px-4">
            <summary class="text-sm font-medium">
              {{ t(replacing ? 'admin.riskControl.apiKeysModeReplace' : 'admin.riskControl.apiKeysModeAppend') }} · {{ t('admin.riskControl.inputApiKeyCount', { count: keys.length }) }}
            </summary>
            <div class="space-y-3 py-3">
              <SegmentedControl :model-value="profile.api_keys_mode" :label="t('admin.riskControl.apiKeysWriteMode')"
                :options="writeOptions" @update:model-value="setWriteMode" />
              <p class="input-hint" :class="{ 'text-[var(--ritel-orange-deep)]': replacing }">
                {{ t(replacing ? 'admin.riskControl.apiKeysModeReplaceHint' : 'admin.riskControl.apiKeysModeAppendHint') }}
              </p>
              <label class="block">
                <span class="sr-only">{{ t('consoleFields.apiKeys') }}</span>
                <textarea v-model="profile.api_keys_text" class="input resize-y font-mono text-sm" autocomplete="new-password"
                  :placeholder="t(replacing ? 'admin.riskControl.apiKeysPlaceholderReplace' : 'admin.riskControl.apiKeysPlaceholder')" />
              </label>
            </div>
          </details>
          <p v-if="profile.pendingDeletes.length" role="status" class="text-sm text-[var(--ritel-orange-deep)]">
            {{ t('admin.riskControl.apiKeyPendingDeleteCount', { count: profile.pendingDeletes.length }) }}
          </p>
          <AuditTestInput v-model:prompt="prompt" v-model:image="image" :has-result="!!result" :disabled="busy"
            @reading="reading = $event" @clear="clearInput" />
          <div class="flex flex-wrap gap-2">
            <button v-if="profile.api_key_count" type="button" class="btn btn-secondary" :disabled="busy || reading || !canTestStored" @click="test(false)">
              {{ t(testing ? 'admin.riskControl.testingApiKeys' : hasInput ? 'admin.riskControl.testContentWithStoredApiKey' : 'admin.riskControl.testStoredApiKeys') }}
            </button>
            <button v-if="keys.length || !profile.api_key_configured" type="button" class="btn btn-tonal" :disabled="busy || reading || !keys.length" @click="test(true)">
              {{ t(testing ? 'admin.riskControl.testingApiKeys' : 'admin.riskControl.testInputApiKeys') }}
            </button>
          </div>
        </template>
      </div>
      <RiskKeyHealth :key="engine" v-model:deletes="profile.pendingDeletes" :profile="profile" :tested="tested"
        :persist-url="persistUrl" :busy="busy" @edit-url="editUrl" />
    </div>
    <section v-if="result" class="space-y-3 rounded-[18px] bg-surface-2 p-4" aria-live="polite">
      <div class="flex flex-wrap items-center gap-3">
        <AppHeading as="h3" variant="subsection">{{ t('admin.riskControl.auditTestResult') }}</AppHeading>
        <StatusBadge :status="result.flagged ? 'danger' : 'success'" :label="t(result.flagged ? 'admin.riskControl.auditTestFlagged' : 'admin.riskControl.auditTestPassed')" />
      </div>
      <p class="text-sm">{{ t('admin.riskControl.auditTestHighest', { category: result.highest_category || '-', score: percent(result.highest_score) }) }}
        · {{ t('admin.riskControl.auditTestComposite') }} {{ percent(result.composite_score) }}</p>
      <QuotaBar :label="t('admin.riskControl.auditTestComposite')" :value="result.composite_score * 100" :tone="result.flagged ? 'danger' : 'primary'" />
      <AuditSnapshot :entry="result" :engine="engine" />
    </section>
  </fieldset>
</template>

<script setup lang="ts">
import { computed, ref, toRef, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Proxy } from '@/types'
import type { ModerationEngine } from '@/api/admin/riskControl'
import AppHeading from '@/components/common/AppHeading.vue'
import ProxySelector from '@/components/common/ProxySelector.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import QuotaBar from '@/components/brand/QuotaBar.vue'
import RiskKeyHealth from './RiskKeyHealth.vue'
import AuditTestInput from './AuditTestInput.vue'
import AuditSnapshot from './AuditSnapshot.vue'
import { percent } from './riskControlPresentation'
import { engineDefaults } from './riskControlRules'
import { useAuditTest } from './useAuditTest'
import type { EngineDraft, PersistKeyUrl } from './types'

const props = defineProps<{
  profile: EngineDraft
  proxies: Proxy[]
  busy: boolean
  persistUrl: PersistKeyUrl
}>()
const emit = defineEmits<{ refresh: []; 'switch-engine': [value: ModerationEngine] }>()
const profile = toRef(props, 'profile')
const engine = computed(() => profile.value.engine)
const sampleRate = defineModel<number>('sampleRate', { required: true })
const testing = defineModel<boolean>('testing', { required: true })
const { t } = useI18n()
const proxyLabel = useId()
const connection = ref<HTMLDetailsElement>()
const baseUrlInput = ref<HTMLInputElement>()
const reading = ref(false)
const { keys, prompt, image, tested, result, hasInput, canTestStored, test, clearInput } = useAuditTest(() => profile.value, testing, () => emit('refresh'))
const engineOptions = (Object.keys(engineDefaults) as ModerationEngine[]).map(value => ({ value, label: engineDefaults[value].label }))
const replacing = computed(() => profile.value.api_keys_mode === 'replace')
const writeOptions = computed(() => [
  { value: 'append', label: t('admin.riskControl.apiKeysModeAppend') },
  { value: 'replace', label: t('admin.riskControl.apiKeysModeReplace') },
] as const)
const urlLabel = computed(() => t(engine.value === 'typesafe' ? 'admin.riskControl.defaultKeyUrl' : 'admin.riskControl.baseUrl'))

function setWriteMode(mode: EngineDraft['api_keys_mode']) {
  profile.value.api_keys_mode = mode
  if (mode === 'replace') profile.value.pendingDeletes = []
}
function toggleClear() {
  const current = profile.value
  current.clear_api_key = !current.clear_api_key
  if (current.clear_api_key) {
    current.api_keys_text = ''
    current.api_keys_mode = 'append'
    current.pendingDeletes = []
    tested.value = []
    result.value = undefined
  }
}
function editUrl() {
  if (connection.value) connection.value.open = true
  baseUrlInput.value?.focus()
}
</script>
