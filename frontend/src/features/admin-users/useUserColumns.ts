import { computed, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTableColumns } from '@/composables/useTableColumns'
import type { Column } from '@/components/common/types'
import type { UserAttributeDefinition } from '@/types'

export function useUserColumns() {
  const { t } = useI18n()
  const definitions = shallowRef<UserAttributeDefinition[]>([])
  const required = ['id', 'email', 'actions']
  const allColumns = computed<Column[]>(() => [
    { key: 'email', label: t('admin.users.columns.user'), sortable: true, weight: 2.2, minWidth: 220 },
    { key: 'username', label: t('admin.users.columns.username'), sortable: true },
    { key: 'status', label: t('admin.users.columns.status'), sortable: true },
    { key: 'balance', label: t('admin.users.columns.balance'), sortable: true, width: 156 },
    { key: 'usage', label: t('admin.users.columns.usage'), sortable: false, width: 184 },
    { key: 'concurrency', label: t('admin.users.columns.concurrency'), sortable: true },
    { key: 'live_usage', label: t('admin.users.columns.liveUsage'), sortable: false, width: 152 },
    { key: 'subscriptions', label: t('admin.users.columns.subscriptions'), sortable: false },
    { key: 'groups', label: t('admin.users.columns.groups'), sortable: false },
    { key: 'role', label: t('admin.users.columns.role'), sortable: true },
    { key: 'last_used_at', label: t('admin.users.columns.lastUsed'), sortable: true, width: 156 },
    { key: 'last_active_at', label: t('admin.users.columns.lastActive'), sortable: true },
    { key: 'balance_platform_quota', label: t('admin.users.columns.balancePlatformQuota'), sortable: false },
    { key: 'usage_anthropic', label: t('admin.users.columns.usageAnthropic'), sortable: false },
    { key: 'usage_openai', label: t('admin.users.columns.usageOpenAI'), sortable: false },
    { key: 'usage_gemini', label: t('admin.users.columns.usageGemini'), sortable: false },
    { key: 'usage_antigravity', label: t('admin.users.columns.usageAntigravity'), sortable: false },
    { key: 'notes', label: t('admin.users.columns.notes'), sortable: false },
    ...definitions.value.map(def => ({ key: `attr_${def.id}`, label: def.name })),
    { key: 'id', label: t('admin.users.columns.id'), sortable: true, width: 76 },
    { key: 'created_at', label: t('admin.users.columns.created'), sortable: true },
    { key: 'actions', label: t('admin.users.columns.actions'), sortable: false, width: 144 }
  ])

  const {
    columns, orderedColumns, hiddenColumns, toggleColumn,
    setColumnOrder, resetColumns
  } = useTableColumns('table-columns:users:v1', allColumns, {
    required,
    primary: ['email', 'balance', 'usage', 'live_usage', 'last_used_at']
  })

  return { definitions, required, columns, orderedColumns, hiddenColumns, toggleColumn, setColumnOrder, resetColumns }
}
