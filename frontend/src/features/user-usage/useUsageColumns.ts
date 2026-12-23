import { computed, reactive, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTableColumns } from '@/composables/useTableColumns'
import type { UsageQuery } from './usageQuery'

export type UsageColumns = ReturnType<typeof useUsageColumns>['value']

export function useUsageColumns(query: Readonly<Ref<UsageQuery>>) {
  const { t } = useI18n()
  const ALWAYS_VISIBLE = ['created_at']
  const ERR_ALWAYS_VISIBLE = ['status', 'created_at']

  const allColumns = computed(() => [
    { key: 'created_at', label: t('usage.time'), width: 168, sortable: true },
    { key: 'api_key', label: t('usage.apiKeyFilter'), width: 150, sortable: false },
    { key: 'model', label: t('usage.model'), sortable: true },
    { key: 'tokens', label: t('usage.tokens'), width: 190, sortable: false },
    { key: 'cost', label: t('usage.cost'), width: 130, sortable: false },
    { key: 'latency', label: t('usage.latency'), width: 176, sortable: false },
    { key: 'group', label: t('admin.usage.group'), sortable: false },
    { key: 'reasoning_effort', label: t('usage.reasoningEffort'), sortable: false },
    { key: 'endpoint', label: t('usage.endpoint'), sortable: false },
    { key: 'stream', label: t('usage.type'), sortable: false },
    { key: 'billing_mode', label: t('admin.usage.billingMode'), sortable: false },
    { key: 'request_id', label: t('admin.usage.requestId'), sortable: false },
    { key: 'ip_address', label: 'IP', sortable: false },
    { key: 'user_agent', label: t('usage.userAgent'), sortable: false },
  ])

  const usage = reactive({
    required: ALWAYS_VISIBLE,
    ...useTableColumns('table-columns:user-usage:v2', allColumns, {
      required: ALWAYS_VISIBLE,
      primary: ['created_at', 'api_key', 'model', 'tokens', 'cost', 'latency'],
    }),
  })

  const errAllColumns = computed(() => [
    { key: 'created_at', label: t('usage.errors.time') },
    { key: 'key_name', label: t('usage.errors.keyName') },
    { key: 'model', label: t('usage.errors.model') },
    { key: 'status', label: t('usage.errors.status') },
    { key: 'message', label: t('usage.errors.message') },
    { key: 'category', label: t('usage.errors.category') },
    { key: 'group', label: t('admin.usage.group') },
    { key: 'type', label: t('usage.type') },
    { key: 'platform', label: t('usage.errors.platform') },
    { key: 'endpoint', label: t('usage.errors.endpoint') },
    { key: 'client_ip', label: 'IP' },
    { key: 'user_agent', label: t('usage.userAgent') },
  ])

  const errors = reactive({
    required: ERR_ALWAYS_VISIBLE,
    ...useTableColumns('table-columns:user-errors:v1', errAllColumns, {
      required: ERR_ALWAYS_VISIBLE,
      primary: ['created_at', 'key_name', 'model', 'status', 'message'],
    }),
  })
  return computed(() => query.value.task === 'errors' ? errors : usage)
}
