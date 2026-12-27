<template>
  <BaseDialog :show="show" :title="t('usage.personal.failures')" width="normal" close-on-click-outside @close="emit('update:show', false)">
    <div v-if="loading" class="flex justify-center py-12"><LoadingSpinner /></div>

    <div v-else-if="loadError" class="grid justify-items-center gap-4 py-10 text-center" role="alert">
      {{ t('usage.errors.detail.loadFailed') }}
      <button v-if="errorId != null" type="button" class="btn btn-secondary" @click="fetchDetail(errorId)">{{ t('usage.troubleshooting.retry') }}</button>
    </div>

    <div v-else-if="detail && failure" class="error-detail">
      <UsageRequestHeader :id="detail.id" :model="detail.model" :created-at="detail.created_at" :group="detail.group_name" />
      <div class="diagnosis card-tone-orange">
        <div class="diagnosis-result">
          <StatusBadge v-if="detail.status_code" :status="String(detail.status_code)" :tone="failure.tone" :label="`HTTP ${detail.status_code}`" />
          <span v-if="failure.interrupted" class="interruption" aria-hidden="true"><Icon name="xCircle" /></span>
          <AppHeading as="h3" variant="subsection">{{ failure.title }}</AppHeading>
        </div>
        <p v-if="failure.warning">{{ failure.warning }}</p>
        <p v-if="detail.key_deleted" class="flex flex-wrap items-center gap-2">
          {{ detail.key_name || t('usage.apiKeyFilter') }}
          <StatusBadge status="deleted" tone="danger" :label="t('usage.errors.keyDeleted')" />
        </p>
      </div>
      <UsageTroubleshooting :key="detail.id" :detail="detail" @compare="emit('compare', detail)" />
      <details class="error-evidence">
        <summary>{{ t('usage.personal.technical') }}</summary>
        <dl>
          <div v-for="fact in facts" :key="fact.label"><dt>{{ fact.label }}</dt><dd>{{ fact.value }}</dd></div>
        </dl>
        <p v-if="failure.interrupted && detail.status_code === 200">{{ t('usage.errors.detail.streamFailedAfterHeaders') }}</p>
        <p v-if="message">{{ message }}</p>
        <details v-if="detail.error_body">
          <summary>{{ t(detail.category === 'transport_error' ? 'usage.errors.detail.gatewayErrorBody' : 'usage.errors.detail.responseBody') }}</summary>
          <pre tabindex="0">{{ detail.error_body }}</pre>
        </details>
      </details>
    </div>
  </BaseDialog>
</template>

<script setup lang="ts">
import { ref, watch, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import { getMyErrorDetail } from '@/api/usage'
import Icon from '@/components/icons/Icon.vue'
import UsageRequestHeader from '@/features/user-usage/UsageRequestHeader.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import { formatErrorMessageForStatus } from '@/utils/errorBadges'
import { userErrorMessage } from '@/utils/userErrorMessage'
import { publicFailure } from '@/features/user-usage/usageLabels'
import { failurePresentation } from '@/features/user-usage/failurePresentation'
import type { UserErrorRequestDetail } from '@/types'
import UsageTroubleshooting from './UsageTroubleshooting.vue'

const props = defineProps<{
  show: boolean
  errorId: number | null
}>()

const emit = defineEmits<{
  (e: 'update:show', v: boolean): void
  (e: 'compare', row: UserErrorRequestDetail): void
}>()

const { t } = useI18n()

const loading = ref(false)
const loadError = ref(false)
const detail = ref<UserErrorRequestDetail | null>(null)
let request: AbortController | undefined
const failure = computed(() => detail.value && failurePresentation(detail.value, t))
const message = computed(() => {
  const item = detail.value
  return item && formatErrorMessageForStatus(item.status_code, userErrorMessage(item, t), t)
})
const facts = computed(() => {
  const item = detail.value
  if (!item) return []
  return [
    { label: t('usage.personal.errorId'), value: item.request_id && `#${item.id}` },
    { label: t('usage.apiKeyFilter'), value: !item.key_deleted && item.key_name },
    { label: t('usage.errors.category'), value: failure.value?.classification },
    { label: t(item.category === 'transport_error' ? 'usage.errors.detail.clientHttpStatus' : 'usage.errors.status'), value: item.status_code },
    { label: t('usage.errors.detail.upstreamStatus'), value: item.upstream_status_code },
    { label: t('usage.errors.platform'), value: item.platform },
    { label: t('usage.errors.endpoint'), value: item.inbound_endpoint },
  ].filter(fact => fact.value)
})

watch(
  () => [props.show, props.errorId] as const,
  ([show, id], _, onCleanup) => {
    onCleanup(() => {
      request?.abort()
      request = undefined
    })
    detail.value = null
    loadError.value = false
    loading.value = false
    if (show && id != null) void fetchDetail(id)
  },
  { immediate: true }
)

async function fetchDetail(id: number) {
  if (request || !props.show || id !== props.errorId) return
  request = new AbortController()
  const { signal } = request
  loading.value = true
  loadError.value = false
  try {
    const result = await getMyErrorDetail(id, { signal })
    if (signal.aborted) return
    if (result?.id !== id) {
      loadError.value = true
      return
    }
    detail.value = publicFailure(result)
  } catch (e) {
    if (signal.aborted) return
    console.error('[UserErrorDetailModal] Failed to load error detail:', e)
    loadError.value = true
  } finally {
    if (!signal.aborted) {
      request = undefined
      loading.value = false
    }
  }
}

</script>

<style scoped>
.error-detail { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; overflow-wrap: anywhere; }
.diagnosis { display: grid; gap: 6px; padding: 14px 16px; border-radius: var(--ritel-radius-tile); }
.diagnosis-result { display: flex; align-items: center; gap: 8px; }
.diagnosis-result h3 { text-wrap: balance; }
.interruption { display: flex; flex: 1 0 30px; align-items: center; color: var(--ritel-orange-deep); }
.interruption::before { content: ''; flex: 1; height: 3px; border-radius: 3px; background: currentColor; }
.error-evidence { background: var(--ritel-surface-2); padding: 2px 14px; border-radius: var(--ritel-radius-field); font-size: .875rem; }
.error-evidence summary { font-weight: 600; }
.error-evidence dl { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; padding-block: 6px 12px; }
.error-evidence dt { color: var(--ritel-muted); }
.error-evidence dd { font-weight: 600; }
.error-evidence p { margin-bottom: 10px; white-space: pre-wrap; }
.error-evidence pre { max-height: 40vh; padding: 12px; margin-bottom: 12px; overflow: auto; border-radius: 14px; background: var(--ritel-surface-3); white-space: pre-wrap; overflow-wrap: anywhere; }
@media (max-width: 360px) {
  .diagnosis { padding-inline: 12px; }
  .diagnosis-result { gap: 6px; }
  .diagnosis-result h3 { font-size: 1rem; }
}
</style>
