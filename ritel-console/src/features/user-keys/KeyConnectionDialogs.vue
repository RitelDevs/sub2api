<template>
  <BaseDialog :show="step.kind === 'picker' || step.kind === 'lookup'" :title="kc.chooseKey" width="normal" @close="close">
    <form class="flex gap-2" @submit.prevent="searchKeys">
      <input id="connection-key-search" v-model="search" type="search" class="input min-w-0 flex-1" :aria-label="copy.search" :placeholder="copy.search" />
      <button type="submit" class="btn btn-secondary shrink-0">{{ kc.search }}</button>
    </form>
    <p v-if="error" role="alert" class="input-error-text">{{ error }}</p>
    <DocumentRows v-if="keys.length" as="ul" :items="keys" item-key="id" :estimate-height="68" item-class="connection-key" class="mt-4">
      <template #default="{ item: key }">
        <div v-if="key.pelican_self_test" class="connection-row">
          <strong>{{ key.name }}</strong><span>{{ t('pelicanTests.self.managedKey') }}</span>
        </div>
        <RouterLink v-else-if="!isPersonalKey(key)" to="/settings/app-grants" class="connection-row">
          <strong>{{ key.name }}</strong><span>{{ t('apps.managed') }}</span>
        </RouterLink>
        <button v-else type="button" class="connection-row" :data-testid="`choose-connection-key-${key.id}`"
          :disabled="!!connectionStatus(key)" @click="choose({ kind: 'setup', record: key })">
          <strong>{{ key.name }}</strong>
          <span v-if="connectionStatus(key)">{{ t(connectionStatus(key)) }}</span>
          <code v-else>{{ maskApiKey(key.key) }}</code>
        </button>
      </template>
    </DocumentRows>
    <p v-else-if="!loading && !error" class="py-8 text-center text-ink-muted">{{ query ? copy.noMatch : copy.empty }}</p>
    <InfiniteListSentinel :loading="loading || loadingMore" :error="error" :has-more="step.kind === 'picker' && hasMore"
      :progress="keys.length" @load-more="list.loadMore" @retry="retry" />
    <template #footer>
      <button type="button" class="btn btn-secondary" @click="close(); emit('create')">{{ t('keys.createKey') }}</button>
    </template>
  </BaseDialog>

  <UseKeyModal :checking-access="access.loading.value" :show="step.kind === 'setup'" :api-key="selected?.key || ''" :key-record="selected" :public-settings="settings"
    :initial-client="resumeModel ? 'codex' : undefined" :initial-model="resumeModel"
    :base-url="settings?.api_base_url || ''" :site-name="settings?.site_name" :platform="selected?.group?.platform || null"
    :allow-messages-dispatch="selected?.group?.allow_messages_dispatch || false" @close="close">
    <template #footer-actions="{ selection }">
      <button type="button" class="btn btn-ghost" data-testid="change-connection-key" @click="searchKeys">{{ kc.changeKey }}</button>
      <button v-if="quickPlatform" type="button" class="btn btn-secondary" data-testid="quick-config-button"
        :disabled="!canStartQuick(selection)" @click="quickSetup(selection)">
        {{ t('keys.quickConfigure') }}
      </button>
    </template>
  </UseKeyModal>
  <CodexQuickConfigModal :checking-access="access.loading.value" :show="step.kind === 'quick'" :api-key="selected?.key || ''" :base-url="settings?.api_base_url || ''"
    :site-name="settings?.site_name" :platform="quickPlatform" :selection="step.kind === 'quick' ? step.selection : undefined"
    @close="returnToSetup" />
</template>

<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { keysAPI, userGroupsAPI } from '@/api'
import BaseDialog from '@/components/common/BaseDialog.vue'
import DocumentRows from '@/components/common/DocumentRows.vue'
import InfiniteListSentinel from '@/components/common/InfiniteListSentinel.vue'
import CodexQuickConfigModal from '@/components/keys/CodexQuickConfigModal.vue'
import UseKeyModal from '@/components/keys/UseKeyModal.vue'
import type { CodexQuickConfigSelection } from '@/components/keys/keyConnection'
import { useKeyConnectionCopy } from '@/components/keys/keyConnectionCopy'
import { keyWorkbenchText } from '@/components/keys/keyWorkbenchTypes'
import { useInfiniteList } from '@/composables/useInfiniteList'
import { useDashboardRequest } from '@/composables/useDashboardRequest'
import { useConsoleResume } from '@/composables/useConsoleResume'
import type { ApiKey, PublicSettings } from '@/types'
import { maskApiKey } from '@/utils/maskApiKey'
import { isCodexQuickConfigPlatform } from '@/utils/codexQuickConfig'
import { availableSetupGroupIds, connectionStatus, hasAvailablePrimaryGroup, isPersonalKey, redactManagedKey, requiresSetupGroup } from './keyAccess'
import { useKeyLookup } from './useKeyLookup'

export type ConnectionRequest = { id: number | null } | { record: ApiKey }
type Configuration = { kind: 'setup'; record: ApiKey; model?: string }
  | { kind: 'quick'; record: ApiKey; selection?: CodexQuickConfigSelection }
type Step = { kind: 'closed' | 'picker' }
  | { kind: 'lookup'; id: number; error?: string; model?: string }
  | Configuration

const props = defineProps<{ request?: ConnectionRequest; settings: PublicSettings | null }>()
const emit = defineEmits<{ close: []; create: [] }>()
const { t, locale } = useI18n()
const kc = useKeyConnectionCopy()
const copy = computed(() => keyWorkbenchText(locale.value))
const step = shallowRef<Step>({ kind: 'closed' })
const selected = computed(() => 'record' in step.value ? step.value.record : null)
const resumeModel = computed(() => step.value.kind === 'setup' ? step.value.model : undefined)
const quickPlatform = computed(() => {
  const group = selected.value?.group
  return !group?.claude_code_only && isCodexQuickConfigPlatform(group?.platform) ? group.platform : null
})
const search = ref('')
const query = ref('')
const pageSize = 10
const list = useInfiniteList<ApiKey>({
  pageSize,
  keyOf: key => key.id,
  async fetchPage(page, signal) {
    const result = await keysAPI.list(page, pageSize, {
      search: query.value || undefined, sort_by: 'created_at', sort_order: 'desc',
    }, { signal })
    return { ...result, items: result.items.map(redactManagedKey) }
  },
})
const { items: keys, hasMore, loadingMore } = list
const loading = computed(() => step.value.kind === 'lookup' ? !step.value.error : list.loading.value)
const message = (cause: unknown) => (cause as Error)?.message || t('keys.failedToLoad')
const error = computed(() => step.value.kind === 'lookup' ? step.value.error : list.error.value ? message(list.error.value) : '')
const lookup = useKeyLookup()
const access = useDashboardRequest(async signal => availableSetupGroupIds(await userGroupsAPI.getAvailable(signal)))

function reset() {
  lookup.cancel()
  access.reset()
  list.clear()
  step.value = { kind: 'closed' }
}
function close() {
  reset()
  emit('close')
}
function searchKeys() {
  lookup.cancel()
  access.reset()
  query.value = search.value.trim()
  step.value = { kind: 'picker' }
  void list.reset()
}
function retry() {
  if (step.value.kind === 'lookup') void resolveKey(step.value.id, step.value.model)
  else if (step.value.kind === 'picker') void list.retry()
}
async function checkAccess(target: Configuration) {
  const current = step.value
  const { record } = target
  await access.load(true)
  if (step.value !== current) return
  const reason = connectionStatus(record)
  if (!reason && hasAvailablePrimaryGroup(record, access.data.value)) {
    step.value = target
    return
  }
  // Carry only a model hint across retries. The panel verifies it against the new catalog.
  step.value = {
    kind: 'lookup', id: record.id,
    model: target.kind === 'quick' ? target.selection?.model : target.model,
    error: reason ? t(reason) : access.error.value ? kc.value.groupReadError : kc.value.primaryUnavailable,
  }
}
useConsoleResume(() => {
  const current = step.value
  if ('record' in current && requiresSetupGroup(current.record) && !access.loading.value) void checkAccess(current)
})
function choose(target: Configuration) {
  list.clear()
  const { record } = target
  const reason = connectionStatus(record)
  if (reason) {
    step.value = { kind: 'lookup', id: record.id, error: t(reason) }
    return
  }
  if (requiresSetupGroup(record)) {
    step.value = { kind: 'lookup', id: record.id }
    void checkAccess(target)
  } else step.value = target
}
async function resolveKey(id: number, model?: string) {
  const current: Step = { kind: 'lookup', id, model }
  step.value = current
  try {
    const record = await lookup.resolve(id)
    if (record && step.value === current) choose({ kind: 'setup', record, model })
  } catch (cause) {
    if (step.value === current) step.value = { ...current, error: message(cause) }
  }
}
function canStartQuick(selection?: CodexQuickConfigSelection) {
  // Legacy routed shortcuts verify the platform default in the dialog when there is no Codex selection.
  return !access.loading.value && !!quickPlatform.value && (!!selection || (quickPlatform.value !== 'openai' && !resumeModel.value))
}
function quickSetup(selection?: CodexQuickConfigSelection) {
  if (step.value.kind !== 'setup' || !canStartQuick(selection)) return
  choose({ kind: 'quick', record: step.value.record, selection })
}
function returnToSetup() {
  if (step.value.kind === 'quick') choose({ kind: 'setup', record: step.value.record, model: step.value.selection?.model })
}
watch(() => props.request, request => {
  reset()
  search.value = ''
  if (!request) return
  if ('record' in request) choose({ kind: 'setup', record: request.record })
  else if (request.id === null) searchKeys()
  else void resolveKey(request.id)
}, { immediate: true })
</script>

<style scoped>
:deep(.connection-key) { padding-bottom: 4px; }
.connection-row { display: flex; width: 100%; min-height: 60px; align-items: center; justify-content: space-between; gap: 16px; padding: 10px 22px; border-radius: 10px; background: var(--ritel-surface-2); text-align: left; transition: border-radius var(--ritel-move-fast), background-color var(--ritel-duration-fx); }
.connection-row:hover { border-radius: 30px; background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); }
.connection-row strong { min-width: 0; font-weight: 600; overflow-wrap: anywhere; }
.connection-row code, .connection-row span { flex: none; font-size: .875rem; opacity: .75; }
:deep(.connection-key:first-child) .connection-row { border-top-left-radius: 26px; border-top-right-radius: 26px; }
:deep(.connection-key:last-child) .connection-row { border-bottom-left-radius: 26px; border-bottom-right-radius: 26px; }
.connection-row:disabled { color: var(--ritel-muted); cursor: not-allowed; }
@media (max-width: 480px) {
  .connection-row { flex-wrap: wrap; gap: 4px 12px; }
  .connection-row code, .connection-row span { max-width: 100%; overflow-wrap: anywhere; }
}
</style>
