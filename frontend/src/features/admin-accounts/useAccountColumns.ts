import { computed, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTableColumns } from '@/composables/useTableColumns'
import { useAuthStore } from '@/stores/auth'

export const requiredColumns = ['id', 'name', 'actions']
export const primaryColumns = ['id', 'platform_type', 'name', 'status', 'schedulable', 'usage', 'capacity', 'groups', 'actions']

export function useAccountColumns(isDesktopViewport: Ref<boolean>, performanceMinutes: Ref<number>) {
  const { t } = useI18n()
  const authStore = useAuthStore()
  const allColumns = computed(() => [
    { key: 'id', label: 'ID', sortable: true, width: 68 },
    { key: 'platform_type', label: t('admin.accounts.columns.platformType'), sortable: false, width: 88 },
    { key: 'name', label: t('admin.accounts.columns.name'), sortable: true, weight: 1.8, minWidth: 168 },
    { key: 'status', label: t('admin.accounts.columns.status'), sortable: true, width: 122 },
    { key: 'schedulable', label: t('admin.accounts.columns.schedulable'), sortable: true, width: 112 },
    { key: 'usage', label: t('admin.accounts.columns.usageWindows'), sortable: false, weight: 2.2, minWidth: 202 },
    { key: 'capacity', label: t('admin.accounts.columns.capacity'), sortable: true, width: 96 },
    { key: 'groups', label: t('admin.accounts.columns.groups'), sortable: false, weight: 1.3, minWidth: 136 },
    { key: 'links', label: t('common.view'), sortable: false },
    { key: 'performance', label: t('accountPerformance.column', { minutes: performanceMinutes.value }), sortable: false },
    { key: 'today_stats', label: t('admin.accounts.columns.todayStats'), sortable: false },
    { key: 'priority', label: t('admin.accounts.columns.priority'), sortable: true },
    { key: 'proxy', label: t('admin.accounts.columns.proxy'), sortable: false },
    { key: 'scheduler_score', label: t('admin.accounts.columns.schedulerScore'), sortable: false },
    { key: 'rate_multiplier', label: t('admin.accounts.columns.billingRateMultiplier'), sortable: true },
    { key: 'upstream_billing_rate', label: t('admin.accounts.columns.upstreamBillingRate'), sortable: true },
    { key: 'last_used_at', label: t('admin.accounts.columns.lastUsed'), sortable: true },
    { key: 'expires_at', label: t('admin.accounts.columns.expiresAt'), sortable: true },
    { key: 'notes', label: t('admin.accounts.columns.notes'), sortable: false },
    { key: 'created_at', label: t('admin.accounts.columns.createdAt'), sortable: true },
    { key: 'actions', label: t('admin.accounts.columns.actions'), sortable: false, width: 98 }
  ].filter(column => column.key !== 'groups' || !authStore.isSimpleMode))

  const preferences = useTableColumns('table-columns:accounts:v1', allColumns, {
    primary: primaryColumns, required: requiredColumns
  })
  const tableColumns = computed(() => isDesktopViewport.value ? preferences.columns.value :
    preferences.columns.value.map(column => column.key === 'groups' ? { ...column, primary: false } : column))
  return { ...preferences, tableColumns }
}
