<script setup lang="ts">
import { computed, onScopeDispose, reactive, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api'
import type { WebSearchProviderConfig, WebSearchTestResult } from '@/api/admin/settings'
import QuotaBar from '@/components/brand/QuotaBar.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import ConfirmationPrompt from '@/components/common/ConfirmationPrompt.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import ProxySelector from '@/components/common/ProxySelector.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import Toggle from '@/components/common/Toggle.vue'
import Icon from '@/components/icons/Icon.vue'
import { useClipboard } from '@/composables/useClipboard'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useAppStore, useAuthStore } from '@/stores'
import { extractApiErrorMessage } from '@/utils/apiError'
import { sanitizeUrl } from '@/utils/url'
import { formatSubscribedAt, parseSubscribedAt, useWebSearchSettings } from './useWebSearchSettings'

const props = withDefaults(defineProps<{ active?: boolean }>(), { active: true })
const { t } = useI18n()
const authStore = useAuthStore()
const appStore = useAppStore()
const { copyToClipboard } = useClipboard()
const {
  webSearchConfig, ready, loading, load, proxies, loadingProxies, proxyLoadFailed, loadProxies,
  addProvider, confirmation, resetUsage, saving, dirty, save, discard,
} = useWebSearchSettings(() => props.active)

defineExpose({ dirty, save, discard })

const types = { brave: 'Brave Search', tavily: 'Tavily', deepseek: 'DeepSeek', exa: 'Exa', searchapi: 'SearchApi' } satisfies Record<WebSearchProviderConfig['type'], string>
const notices: Partial<Record<WebSearchProviderConfig['type'], string>> = {
  deepseek: NEW_FEATURE_NOTICES.deepSeekSearch,
  exa: NEW_FEATURE_NOTICES.exaSearch,
}

// Keep expansion and secret visibility on the row, outside the draft and independent of its index.
const scope = useId()
let nextId = 0
const rowState = new WeakMap<WebSearchProviderConfig, { id: string; expanded: boolean; visible: boolean }>()
function stateFor(provider: WebSearchProviderConfig) {
  let state = rowState.get(provider)
  if (!state) {
    state = reactive({ id: `web-search-${scope}-${nextId++}`, expanded: false, visible: false })
    rowState.set(provider, state)
  }
  return state
}
const rows = computed(() => webSearchConfig.providers.map(provider => {
  const used = provider.quota_used ?? 0
  const limit = Number(provider.quota_limit)
  return {
    provider, ui: stateFor(provider), notice: notices[provider.type],
    usage: `${used} / ${limit > 0 ? limit : '∞'}`,
    percent: limit > 0 ? used / limit * 100 : null,
  }
}))

const wsTestDialogOpen = ref(false)
const wsTestLoading = ref(false)
const wsTestQuery = ref('')
const wsTestResult = ref<WebSearchTestResult | null>(null)

function openTestDialog() {
  wsTestResult.value = null
  wsTestDialogOpen.value = true
}

async function testWebSearchProvider() {
  if (wsTestLoading.value || !wsTestDialogOpen.value) return
  wsTestLoading.value = true
  wsTestResult.value = null
  try {
    const query = wsTestQuery.value.trim() || t('admin.settings.webSearchEmulation.testDefaultQuery')
    const result = await adminAPI.settings.testWebSearchEmulation(query)
    if (wsTestDialogOpen.value) wsTestResult.value = result
  } catch (error) {
    if (wsTestDialogOpen.value) appStore.showError(extractApiErrorMessage(error, t('common.error')))
  } finally {
    wsTestLoading.value = false
  }
}

watch([() => props.active, saving], ([active, busy]) => {
  if (!active) wsTestDialogOpen.value = false
  if (!active || busy) {
    for (const { ui } of rows.value) ui.visible = false
  }
})
onScopeDispose(() => { wsTestDialogOpen.value = false })
</script>

<template>
  <div v-if="!loading && !ready" role="alert" class="open-section flex flex-wrap items-center justify-between gap-3">
    <span>{{ t('admin.settings.webSearchEmulation.title') }} · {{ t('admin.settings.failedToLoad') }}</span>
    <button type="button" class="btn btn-secondary" data-testid="web-search-retry" @click="load">
      {{ t('common.retry') }}
    </button>
  </div>
  <fieldset class="min-w-0" :disabled="!ready || saving" aria-labelledby="settings-section-web-search-emulation" data-testid="web-search-settings">
    <div class="open-settings-section">
      <div>
        <AppHeading variant="section" as="h2" id="settings-section-web-search-emulation" tabindex="-1" class="text-ink">
          {{ t('admin.settings.webSearchEmulation.title') }}
        </AppHeading>
        <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.deepSeekSearch" :user-id="authStore.user?.id" />
        <p class="mt-3 text-sm text-ink-muted">{{ t('admin.settings.webSearchEmulation.description') }}</p>
      </div>
      <div class="settings-section-fields space-y-5">
        <LoadingSpinner v-if="loading" size="sm" />
        <div v-else class="flex items-center justify-between gap-3">
          <div>
            <span class="text-sm font-medium text-ink">{{ t('admin.settings.webSearchEmulation.enabled') }}</span>
            <p class="mt-0.5 text-xs text-ink-muted">{{ t('admin.settings.webSearchEmulation.enabledHint') }}</p>
          </div>
          <Toggle
            v-model="webSearchConfig.enabled" data-testid="web-search-enabled"
            :aria-label="t('admin.settings.webSearchEmulation.enabled')" :disabled="!ready || saving"
          />
        </div>
        <div v-if="webSearchConfig.enabled" class="space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <span class="inline-flex items-center gap-2 text-sm font-medium text-ink">
              {{ t('admin.settings.webSearchEmulation.providers') }}
              <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.searchApiProvider" :user-id="authStore.user?.id" />
            </span>
            <button type="button" class="btn btn-secondary btn-sm" @click="stateFor(addProvider()).expanded = true">
              {{ t('admin.settings.webSearchEmulation.addProvider') }}
            </button>
          </div>
          <div v-if="proxyLoadFailed" role="alert" class="flex flex-wrap items-center justify-between gap-3 text-sm">
            {{ t('admin.proxies.failedToLoad') }}
            <button type="button" class="btn btn-secondary btn-sm" @click="loadProxies">{{ t('common.retry') }}</button>
          </div>
          <p v-if="!rows.length" class="text-center text-sm text-ink-muted">
            {{ t('admin.settings.webSearchEmulation.noProviders') }}
          </p>
          <details
            v-for="({ provider, ui, notice, usage, percent }, index) in rows" :key="ui.id"
            class="rounded-2xl bg-surface-2" :open="ui.expanded"
            @toggle="ui.expanded = ($event.target as HTMLDetailsElement).open"
          >
            <summary class="flex-wrap gap-3 py-3 pl-4">
              <label class="block min-w-0 max-w-full" @click.stop>
                <span class="mb-1 block text-xs text-ink-muted">{{ t('admin.settings.webSearchEmulation.providerType') }}</span>
                <select v-model="provider.type" class="input w-36" :aria-label="t('admin.settings.webSearchEmulation.providerType')">
                  <option v-for="(name, type) in types" :key="type" :value="type">{{ name }}</option>
                </select>
              </label>
              <NewFeatureBadge v-if="notice" :notice-id="notice" :user-id="authStore.user?.id" />
              <span class="text-xs text-ink-muted">{{ usage }}</span>
              <StatusBadge
                v-if="!ui.expanded && provider.api_key_configured" status="active"
                :label="t('admin.settings.webSearchEmulation.apiKeyConfigured')"
              />
              <button
                type="button" class="btn btn-ghost btn-sm ml-auto text-[var(--ritel-danger)]"
                @click.stop.prevent="webSearchConfig.providers.splice(index, 1)"
              >{{ t('admin.settings.webSearchEmulation.removeProvider') }}</button>
            </summary>
            <div v-if="ui.expanded" class="space-y-3 px-4 pb-4 pt-3">
              <p v-if="provider.type === 'deepseek'" class="text-xs text-ink-muted">
                {{ t('admin.settings.webSearchEmulation.deepSeekHint') }}
              </p>
              <div>
                <label :for="ui.id + '-key'" class="text-xs text-ink-muted">{{ t('admin.settings.webSearchEmulation.apiKey') }}</label>
                <div class="relative">
                  <input
                    :id="ui.id + '-key'" v-model="provider.api_key" :type="ui.visible ? 'text' : 'password'"
                    class="input w-full text-sm" :class="{ 'pr-24': provider.api_key || provider.api_key_configured }"
                    autocomplete="new-password"
                    :placeholder="provider.api_key_configured ? '••••••••' : t('admin.settings.webSearchEmulation.apiKeyPlaceholder')"
                  />
                  <div v-if="provider.api_key || provider.api_key_configured" class="absolute inset-y-0 right-0 flex items-center pr-1">
                    <button
                      type="button" class="btn btn-icon btn-ghost"
                      :title="ui.visible ? t('admin.settings.webSearchEmulation.hideApiKey') : t('admin.settings.webSearchEmulation.showApiKey')"
                      @click="ui.visible = !ui.visible"
                    ><Icon :name="ui.visible ? 'eyeOff' : 'eye'" size="sm" /></button>
                    <button
                      type="button" class="btn btn-icon btn-ghost" :disabled="!provider.api_key"
                      :title="t('admin.settings.webSearchEmulation.copyApiKey')"
                      @click="copyToClipboard(provider.api_key, t('admin.settings.webSearchEmulation.copied'))"
                    ><Icon name="copy" size="sm" /></button>
                  </div>
                </div>
              </div>
              <div class="grid gap-3 sm:grid-cols-2">
                <div>
                  <label class="block">
                    <span class="text-xs text-ink-muted">{{ t('admin.settings.webSearchEmulation.quotaLimit') }}</span>
                    <input v-model.number="provider.quota_limit" type="number" min="1" class="input text-sm" placeholder="∞" />
                  </label>
                  <p class="mt-0.5 text-xs text-ink-muted">{{ t('admin.settings.webSearchEmulation.quotaLimitHint') }}</p>
                </div>
                <div>
                  <label class="block">
                    <span class="text-xs text-ink-muted">{{ t('admin.settings.webSearchEmulation.subscribedAt') }}</span>
                    <input
                      type="date" class="input text-sm" :value="formatSubscribedAt(provider.subscribed_at)"
                      @input="provider.subscribed_at = parseSubscribedAt(($event.target as HTMLInputElement).value, provider.subscribed_at)"
                    />
                  </label>
                  <p class="mt-0.5 text-xs text-ink-muted">{{ t('admin.settings.webSearchEmulation.subscribedAtHint') }}</p>
                </div>
              </div>
              <div class="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                <span>{{ t('admin.settings.webSearchEmulation.quotaUsage') }}</span>
                <QuotaBar
                  v-if="percent !== null" class="min-w-16 flex-1" :value="percent"
                  :tone="percent > 90 ? 'danger' : percent > 70 ? 'orange' : 'primary'"
                  :label="t('admin.settings.webSearchEmulation.quotaUsage')"
                />
                <span class="ml-auto">{{ usage }}</span>
                <button
                  v-if="(provider.quota_used ?? 0) > 0" type="button" class="btn btn-ghost btn-sm"
                  :disabled="confirmation.busy.value" @click="resetUsage(provider.type)"
                >{{ t('admin.settings.webSearchEmulation.resetUsage') }}</button>
              </div>
              <div class="flex flex-wrap items-end gap-3">
                <div class="min-w-0 flex-1 basis-40">
                  <span :id="ui.id + '-proxy'" class="text-xs text-ink-muted">{{ t('admin.settings.webSearchEmulation.proxy') }}</span>
                  <ProxySelector
                    v-model="provider.proxy_id" :aria-labelledby="ui.id + '-proxy'" :proxies="proxies"
                    :disabled="!active || saving || loadingProxies || proxyLoadFailed"
                  />
                </div>
                <button
                  type="button" class="btn btn-secondary btn-sm" data-testid="web-search-test"
                  :disabled="wsTestLoading" @click="openTestDialog"
                >{{ t('admin.settings.webSearchEmulation.test') }}</button>
              </div>
            </div>
          </details>
        </div>
      </div>
    </div>
  </fieldset>

  <BaseDialog
    :show="wsTestDialogOpen" :title="t('admin.settings.webSearchEmulation.testResultTitle')"
    :close-on-escape="!wsTestLoading" :close-on-click-outside="!wsTestLoading" :show-close-button="!wsTestLoading"
    @close="!wsTestLoading && (wsTestDialogOpen = false)"
  >
    <div class="flex flex-wrap items-end gap-2">
      <label class="block min-w-0 flex-1 basis-40">
        <span class="mb-1 block text-xs text-ink-muted">{{ t('admin.settings.webSearchEmulation.testDefaultQuery') }}</span>
        <input
          v-model="wsTestQuery" type="text" class="input text-sm" data-testid="web-search-test-query"
          :placeholder="t('admin.settings.webSearchEmulation.testDefaultQuery')"
          @keydown.enter.prevent @keyup.enter="testWebSearchProvider"
        />
      </label>
      <button type="button" class="btn btn-tonal btn-sm" :disabled="wsTestLoading" @click="testWebSearchProvider">
        {{ wsTestLoading ? t('admin.settings.webSearchEmulation.testing') : t('admin.settings.webSearchEmulation.test') }}
      </button>
    </div>
    <div v-if="wsTestResult" class="mt-4 max-h-80 overflow-y-auto rounded-2xl bg-surface-2 p-4" aria-live="polite">
      <p class="mb-2 text-sm font-medium text-ink">
        {{ t('admin.settings.webSearchEmulation.testResultProvider') }}: {{ wsTestResult.provider }}
      </p>
      <p v-if="!wsTestResult.results?.length" class="text-sm text-ink-muted">{{ t('admin.settings.webSearchEmulation.testNoResults') }}</p>
      <div v-for="(result, index) in wsTestResult.results" :key="index" class="mt-2 pt-2">
        <a :href="sanitizeUrl(result.url) || undefined" target="_blank" rel="noopener noreferrer" class="theme-action-link text-sm font-medium hover:underline">
          {{ result.title }}
        </a>
        <p class="mt-0.5 text-xs text-ink-muted">{{ result.snippet }}</p>
      </div>
    </div>
    <template #footer>
      <button type="button" class="btn btn-secondary btn-sm" :disabled="wsTestLoading" @click="wsTestDialogOpen = false">
        {{ t('common.close') }}
      </button>
    </template>
  </BaseDialog>
  <ConfirmationPrompt :confirmation="confirmation" />
</template>
