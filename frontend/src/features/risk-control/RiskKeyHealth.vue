<template>
  <section data-test="audit-key-statuses" class="min-w-0 space-y-3">
    <div class="flex flex-wrap items-center justify-between gap-x-3">
      <AppHeading as="h3" variant="subsection">{{ t('admin.riskControl.apiKeyHealth') }}</AppHeading>
      <span class="text-sm text-ink-muted">{{ t('admin.riskControl.apiKeyRows', { count: rows.length }) }}</span>
    </div>
    <p class="input-hint">{{ t('admin.riskControl.apiKeyFreezeRule') }}</p>
    <button v-if="profile.engine === 'typesafe'" data-test="audit-edit-base-url" type="button" class="btn btn-secondary" @click="$emit('edit-url')">
      {{ t('admin.riskControl.editBaseUrl') }}
    </button>
    <div v-if="!rows.length" class="rounded-[18px] bg-surface-2 p-4">
      <p class="font-medium">{{ t('admin.riskControl.apiKeyHealthEmpty') }}</p>
      <p class="input-hint">{{ t('admin.riskControl.apiKeyHealthEmptyHint') }}</p>
    </div>
    <div v-else class="segmented" :class="{ 'max-h-80 overflow-y-auto': expanded }">
      <div v-for="(row, index) in visible" :key="`${row.configured}-${row.key_hash || index}`" class="space-y-2 bg-surface-2 p-3 [overflow-wrap:anywhere]">
        <div class="flex flex-wrap items-center gap-2">
          <span class="font-mono text-sm font-semibold">{{ row.masked || '-' }}</span>
          <span class="text-xs">{{ t(pending(row) ? 'admin.riskControl.apiKeyPendingDelete' : row.configured ? 'admin.riskControl.apiKeyConfigured' : 'admin.riskControl.apiKeyTemporary') }}</span>
          <StatusBadge :status="row.status" :tone="keyStates[row.status].tone" :label="t(`admin.riskControl.${keyStates[row.status].label}`)" />
          <button v-if="row.configured && row.key_hash && !profile.clear_api_key && profile.api_keys_mode !== 'replace'" type="button"
            class="btn btn-ghost btn-icon ml-auto" :title="deleteLabel(row)" :aria-label="deleteLabel(row)" @click="toggleDelete(row.key_hash)">
            <Icon :name="pending(row) ? 'refresh' : 'trash'" size="sm" />
          </button>
        </div>
        <p class="text-xs text-ink-muted">{{ statusMeta(row) }}</p>
        <ModerationKeyURLEditor v-if="profile.engine === 'typesafe' && row.configured && row.key_hash && row.base_url"
          :row="row" :disabled="busy || profile.clear_api_key || pending(row)" :persist="persistUrl" />
        <p v-if="row.last_error" class="text-sm text-[var(--ritel-orange-deep)]">{{ row.last_error }}</p>
      </div>
    </div>
    <button v-if="rows.length > previewCount" type="button" class="btn btn-secondary" :aria-expanded="expanded" @click="expanded = !expanded">
      {{ expanded ? t('admin.riskControl.collapseApiKeyRows') : t('admin.riskControl.expandApiKeyRows') }}
      <span v-if="!expanded">+{{ rows.length - previewCount }}</span>
    </button>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ContentModerationAPIKeyStatus as KeyStatus } from '@/api/admin/riskControl'
import ModerationKeyURLEditor from '@/components/admin/ModerationKeyURLEditor.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import Icon from '@/components/icons/Icon.vue'
import { formatDateTime } from '@/utils/format'
import { keyStates } from './riskControlPresentation'
import type { EngineDraft, PersistKeyUrl } from './types'

const props = defineProps<{
  profile: Pick<EngineDraft, 'engine' | 'api_key_statuses' | 'clear_api_key' | 'api_keys_mode'>
  tested: KeyStatus[]
  busy: boolean
  persistUrl: PersistKeyUrl
}>()
const deletes = defineModel<string[]>('deletes', { required: true })
defineEmits<{ 'edit-url': [] }>()
const { t } = useI18n()
const previewCount = 3
const expanded = ref(false)
const rows = computed(() => [...props.tested, ...props.profile.api_key_statuses])
const visible = computed(() => expanded.value ? rows.value : rows.value.slice(0, previewCount))
const pending = (row: KeyStatus) => row.configured && deletes.value.includes(row.key_hash)
const deleteLabel = (row: KeyStatus) => t(pending(row) ? 'admin.riskControl.undoDeleteApiKey' : 'admin.riskControl.deleteApiKey')
function toggleDelete(hash: string) {
  deletes.value = deletes.value.includes(hash) ? deletes.value.filter(item => item !== hash) : [...deletes.value, hash]
}
function statusMeta(row: KeyStatus) {
  const parts = [t('admin.riskControl.apiKeyFailureCount', { count: row.failure_count || 0 })]
  if (row.last_latency_ms > 0) parts.push(t('admin.riskControl.apiKeyLatency', { ms: row.last_latency_ms }))
  if (row.last_http_status > 0) parts.push(t('admin.riskControl.apiKeyHTTPStatus', { status: row.last_http_status }))
  if (row.frozen_until) parts.push(t('admin.riskControl.apiKeyFrozenUntil', { time: formatDateTime(row.frozen_until) }))
  else if (row.last_checked_at) parts.push(t('admin.riskControl.apiKeyLastChecked', { time: formatDateTime(row.last_checked_at) }))
  else parts.push(t('admin.riskControl.apiKeyNotTested'))
  return parts.join(' / ')
}
</script>
