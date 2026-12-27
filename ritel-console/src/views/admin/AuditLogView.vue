<template>
  <AppLayout>
    <TablePageLayout open>
      <!-- Filters -->
      <template #filters>
        <FilterBar :active="moreActive" :disabled="loading" @submit="search" @reset="resetFilters">
          <SearchInput v-model="filters.q" class="filter-bar-search" :label="t('admin.audit.filters.q')" :placeholder="t('admin.audit.filters.qPlaceholder')" @search="search" />
          <Select class="select" :model-value="timeRange" :options="timeRangeOptions" :aria-label="t('admin.dashboard.timeRange')" @update:model-value="handleTimeRangeChange" />
          <Select v-model="filters.success" class="select" :options="resultOptions" :aria-label="t('admin.audit.filters.result')" @change="search" />
          <template #more>
            <label>{{ t('admin.audit.filters.actorEmail') }}<input v-model.trim="filters.actor_email" type="text" class="input" /></label>
            <label>{{ t('admin.audit.filters.action') }}<input v-model.trim="filters.action" type="text" class="input" /></label>
            <label>{{ t('admin.audit.filters.clientIp') }}<input v-model.trim="filters.client_ip" type="text" class="input" /></label>
            <label>{{ t('admin.audit.filters.method') }}<Select v-model="filters.method" :options="methodOptions" :aria-label="t('admin.audit.filters.method')" @change="search" /></label>
            <label>{{ t('admin.audit.filters.authMethod') }}<Select v-model="filters.auth_method" :options="authMethodOptions" :aria-label="t('admin.audit.filters.authMethod')" @change="search" /></label>
          </template>
          <template #tools>
            <MoreActions><button type="button" class="btn btn-danger" @click="openClearDialog">
              <Icon name="trash" size="sm" />{{ t('admin.audit.clearAll') }}
            </button></MoreActions>
          </template>
        </FilterBar>
      </template>

      <!-- Table -->
      <template #table>
        <DataTable column-order-key="table-columns:audit-log:v1" :columns="columns" :data="logs" :loading="loading" row-key="id">
          <template #cell-created_at="{ value }">
            <span class="whitespace-nowrap text-ink-muted">{{ formatTime(value) }}</span>
          </template>

          <template #cell-actor="{ row }">
            <div class="min-w-0 max-w-[220px]">
              <div class="truncate font-medium text-ink" :title="row.actor_email">
                {{ row.actor_email || '—' }}
              </div>
              <div class="mt-0.5 truncate text-xs text-ink-muted">
                {{ row.actor_role }}<span v-if="row.auth_method"> · {{ authMethodLabel(row.auth_method) }}</span>
              </div>
            </div>
          </template>

          <template #cell-action="{ row }">
            <div class="min-w-0 max-w-xs">
              <div class="truncate font-mono text-sm text-ink" :title="row.action">
                {{ row.action }}
              </div>
              <div class="mt-0.5 truncate font-mono text-xs text-ink-muted" :title="`${row.method} ${row.path}`">
                {{ row.method }} {{ row.path }}
              </div>
            </div>
          </template>

          <template #cell-status_code="{ row }">
            <StatusBadge :status="String(row.status_code)" :tone="statusTone(row.status_code)" :label="String(row.status_code)" />
          </template>

          <template #cell-latency_ms="{ value }">
            <span class="whitespace-nowrap text-ink-muted">{{ value }} ms</span>
          </template>

          <template #cell-client_ip="{ value }">
            <span class="whitespace-nowrap font-mono text-ink-muted">{{ value || '—' }}</span>
          </template>

          <template #cell-actions="{ row }">
            <button
              type="button"
              class="btn btn-ghost btn-md"
              @click="openDetail(row.id)"
            >
              <Icon name="eye" size="sm" />
              {{ t('admin.audit.columns.detail') }}
            </button>
          </template>

          <template #empty>
            <EmptyState v-if="!list.error.value" icon="shield" :title="t('admin.audit.empty')" />
            <p v-else role="alert">{{ t('admin.audit.loadFailed') }}</p>
          </template>
        </DataTable>
      </template>

      <!-- Pagination -->
      <template #pagination>
        <InfiniteListSentinel :loading="list.loading.value || list.loadingMore.value" :error="list.error.value" :has-more="list.hasMore.value" @load-more="list.loadMore" @retry="list.retry" />
      </template>
    </TablePageLayout>

    <!-- Detail dialog -->
    <BaseDialog
      :show="detailVisible"
      :title="t('admin.audit.detail.title')"
      width="wide"
      :close-on-click-outside="true"
      @close="detailVisible = false"
    >
      <div v-if="detailLoading" class="flex items-center justify-center py-16">
        <div class="flex flex-col items-center gap-3">
          <LoadingSpinner />
          <div class="text-sm font-medium text-ink-muted">{{ t('common.loading') }}</div>
        </div>
      </div>

      <div v-else-if="detail" class="space-y-5 py-2">
        <!-- Hero: action + result at a glance -->
        <div class="rounded-2xl p-5 bg-surface-2">
          <div class="flex flex-wrap items-center gap-3">
            <StatusBadge :status="String(detail.status_code)" :tone="statusTone(detail.status_code)" :label="`${detail.status_code} ${statusText(detail.status_code)}`" />
            <span class="break-all font-mono text-base font-semibold text-ink">
              {{ detail.action }}
            </span>
          </div>

          <div class="mt-3 flex items-center gap-2 rounded-[18px] bg-surface-3 px-3 py-2">
            <span class="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-xs font-bold text-ink">
              {{ detail.method }}
            </span>
            <span class="break-all font-mono text-xs text-ink-muted">{{ detail.path }}</span>
          </div>

          <div class="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-ink-muted">
            <span class="inline-flex items-center gap-1.5">
              <Icon name="clock" size="xs" />
              {{ formatTime(detail.created_at) }}
            </span>
            <span>{{ t('admin.audit.detail.latency') }} {{ detail.latency_ms }} ms</span>
            <span v-if="detail.request_id" class="inline-flex items-center gap-1">
              {{ t('admin.audit.detail.requestId') }}
              <span class="break-all font-mono">{{ detail.request_id }}</span>
            </span>
          </div>
        </div>

        <!-- Actor / auth / source -->
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div class="rounded-[22px] bg-surface-2 p-4">
            <div class="text-xs font-bold uppercase tracking-wider text-ink-muted">
              {{ t('admin.audit.columns.actor') }}
            </div>
            <div class="mt-1 break-all text-sm font-medium text-ink">
              {{ detail.actor_email || '—' }}
            </div>
            <div class="mt-0.5 text-xs text-ink-muted">{{ detail.actor_role }}</div>
          </div>

          <div class="rounded-[22px] bg-surface-2 p-4">
            <div class="text-xs font-bold uppercase tracking-wider text-ink-muted">
              {{ t('admin.audit.filters.authMethod') }}
            </div>
            <div class="mt-1 text-sm font-medium text-ink">
              {{ authMethodLabel(detail.auth_method) || '—' }}
            </div>
            <div v-if="detail.credential_masked" class="mt-0.5 break-all font-mono text-xs text-ink-muted">
              {{ detail.credential_masked }}
            </div>
          </div>

          <div class="rounded-[22px] bg-surface-2 p-4">
            <div class="text-xs font-bold uppercase tracking-wider text-ink-muted">
              {{ t('admin.audit.columns.clientIp') }}
            </div>
            <div class="mt-1 break-all font-mono text-sm font-medium text-ink">
              {{ detail.client_ip || '—' }}
            </div>
          </div>
        </div>

        <!-- User-Agent -->
        <section>
          <AppHeading variant="minor" as="h4" class="mb-1.5 text-ink-muted">
            {{ t('admin.audit.detail.userAgent') }}
          </AppHeading>
          <div class="break-all rounded-[22px] bg-surface-2 p-3 font-mono text-xs leading-relaxed text-ink-muted">
            {{ detail.user_agent || '—' }}
          </div>
        </section>

        <!-- Request body (redacted) -->
        <section v-if="detail.request_body">
          <AppHeading variant="minor" as="h4" class="mb-1.5 text-ink-muted">
            {{ t('admin.audit.detail.requestBody') }}
          </AppHeading>
          <pre class="max-h-72 overflow-auto rounded-[22px] bg-surface-2 p-4 font-mono text-xs leading-relaxed text-ink-muted">{{ prettyBody(detail.request_body) }}</pre>
        </section>

        <!-- Extra -->
        <section v-if="detail.extra && Object.keys(detail.extra).length">
          <AppHeading variant="minor" as="h4" class="mb-1.5 text-ink-muted">
            {{ t('admin.audit.detail.extra') }}
          </AppHeading>
          <pre class="max-h-48 overflow-auto rounded-[22px] bg-surface-2 p-4 font-mono text-xs leading-relaxed text-ink-muted">{{ JSON.stringify(detail.extra, null, 2) }}</pre>
        </section>
      </div>
    </BaseDialog>

    <!-- Custom time range dialog (与 /admin/ops 时间下拉一致的自定义范围，支持时分) -->
    <BaseDialog
      :show="showCustomTimeRangeDialog"
      :title="t('admin.ops.timeRange.custom')"
      width="narrow"
      @close="handleCustomTimeRangeCancel"
    >
      <div class="space-y-4 py-2">
        <div>
          <label :id="'field-' + fieldLabelScope + '-9'" class="input-label">{{ t('admin.ops.customTimeRange.startTime') }}</label>
          <input :aria-labelledby="'field-' + fieldLabelScope + '-9'" v-model="customStartTimeInput" type="datetime-local" class="input" />
        </div>
        <div>
          <label :id="'field-' + fieldLabelScope + '-10'" class="input-label">{{ t('admin.ops.customTimeRange.endTime') }}</label>
          <input :aria-labelledby="'field-' + fieldLabelScope + '-10'" v-model="customEndTimeInput" type="datetime-local" class="input" />
        </div>
      </div>
      <template #footer>
        <button type="button" class="btn btn-secondary" @click="handleCustomTimeRangeCancel">
          {{ t('common.cancel') }}
        </button>
        <button
          type="button"
          class="btn btn-primary"
          :disabled="!customStartTimeInput || !customEndTimeInput"
          @click="handleCustomTimeRangeConfirm"
        >
          {{ t('common.confirm') }}
        </button>
      </template>
    </BaseDialog>

    <!-- Clear confirmation → step-up TOTP -->
    <ConfirmDialog :busy="clearConfirmationAction.busy.value"
      :show="clearConfirmVisible"
      :title="t('admin.audit.clearConfirm.title')"
      :message="t('consoleExperience.auditScope')"
      :confirm-text="t('admin.audit.clearAll')"
      :cancel-text="t('common.cancel')"
      danger
      @confirm="onClearConfirmed"
      @cancel="clearConfirmVisible = false"
    />

    <!-- TOTP prompt for the clear operation -->
    <BaseDialog
      :show="clearTotpVisible"
      :title="t('admin.audit.clearConfirm.totpTitle')"
      width="narrow"
      :z-index="60"
      @close="cancelClearTotp"
    >
      <div class="py-2">
        <p class="text-sm text-ink-muted">{{ t('admin.audit.clearConfirm.totpHint') }}</p>
        <label class="block min-w-0"><span class="mb-1 block text-xs text-ink-muted">{{ t('consoleFields.verificationCode') }}</span><input
          v-model.trim="clearTotpCode"
          type="text"
          inputmode="numeric"
          maxlength="6"
          autocomplete="one-time-code"
          class="input mt-4 text-center text-lg tracking-[0.5em]"
          placeholder="••••••"
          @keyup.enter="submitClear"
        /></label>
      </div>
      <template #footer>
        <button type="button" class="btn btn-secondary" :disabled="clearing" @click="cancelClearTotp">
          {{ t('common.cancel') }}
        </button>
        <button
          type="button"
          class="btn btn-danger"
          :disabled="clearing || clearTotpCode.length !== 6"
          @click="submitClear"
        >
          {{ clearing ? t('common.loading') : t('admin.audit.clearAll') }}
        </button>
      </template>
    </BaseDialog>
  </AppLayout>
</template>

<script setup lang="ts">
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import { formatTimestamp as formatDisplayTimestamp } from "@/utils/consoleDisplay"

import MoreActions from '@/components/common/MoreActions.vue'
import { useId as useFieldLabelId } from 'vue'
const fieldLabelScope = useFieldLabelId()

import AppHeading from '@/components/common/AppHeading.vue'
import { computed, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI, type AuditLog } from '@/api/admin'
import { totpAPI } from '@/api'
import AppLayout from '@/components/layout/AppLayout.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import DataTable from '@/components/common/DataTable.vue'
import type { Column } from '@/components/common/types'
import InfiniteListSentinel from '@/components/common/InfiniteListSentinel.vue'
import { useInfiniteList } from '@/composables/useInfiniteList'
import FilterBar from '@/components/common/FilterBar.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import Select from '@/components/common/Select.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import { useConfirmedAction } from '@/composables/useConfirmation'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import Icon from '@/components/icons/Icon.vue'
import { useAppStore } from '@/stores'

const { t } = useI18n()
const appStore = useAppStore()

let appliedQuery: ReturnType<typeof buildQuery>
const list = useInfiniteList<AuditLog>({
  keyOf: row => row.id, pageSize: 50,
  fetchPage: async page => adminAPI.audit.list({ ...appliedQuery, page, page_size: 50 }),
})
const { items: logs, loading } = list

const filters = reactive({
  q: '',
  actor_email: '',
  action: '',
  client_ip: '',
  method: '',
  auth_method: '',
  success: ''
})

// 时间范围：预设窗口（同 /admin/ops 时间下拉）+ 自定义起止（datetime-local，支持时分）
const timeRange = ref('')
const customStartTime = ref('')
const customEndTime = ref('')
const showCustomTimeRangeDialog = ref(false)
const customStartTimeInput = ref('')
const customEndTimeInput = ref('')

const TIME_RANGE_MINUTES: Record<string, number> = {
  '30m': 30,
  '1h': 60,
  '6h': 6 * 60,
  '24h': 24 * 60,
  '7d': 7 * 24 * 60,
  '30d': 30 * 24 * 60
}

const timeRangeOptions = computed(() => [
  { value: '', label: t('admin.audit.filters.allTime') },
  { value: '30m', label: t('admin.ops.timeRange.30m') },
  { value: '1h', label: t('admin.ops.timeRange.1h') },
  { value: '6h', label: t('admin.ops.timeRange.6h') },
  { value: '24h', label: t('admin.ops.timeRange.24h') },
  { value: '7d', label: t('admin.ops.timeRange.7d') },
  { value: '30d', label: t('admin.ops.timeRange.30d') },
  {
    value: 'custom',
    label:
      timeRange.value === 'custom' && customStartTime.value && customEndTime.value
        ? `${t('admin.ops.timeRange.custom')} (${formatCustomTimeRangeLabel(customStartTime.value, customEndTime.value)})`
        : t('admin.ops.timeRange.custom')
  }
])

function formatCustomTimeRangeLabel(startTime: string, endTime: string): string {
  const fmt = (raw: string) => {
    const d = new Date(raw)
    if (Number.isNaN(d.getTime())) return raw
    const pad = (n: number) => String(n).padStart(2, '0')
    return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
  }
  return `${fmt(startTime)} ~ ${fmt(endTime)}`
}

function toDatetimeLocal(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function handleTimeRangeChange(val: string | number | boolean | null) {
  const value = String(val ?? '')
  if (value === 'custom') {
    // 预填：已有自定义值沿用，否则默认最近1小时（本地时区）
    const now = new Date()
    customStartTimeInput.value = customStartTime.value || toDatetimeLocal(new Date(now.getTime() - 60 * 60 * 1000))
    customEndTimeInput.value = customEndTime.value || toDatetimeLocal(now)
    showCustomTimeRangeDialog.value = true
    return
  }
  timeRange.value = value
  search()
}

function handleCustomTimeRangeConfirm() {
  if (!customStartTimeInput.value || !customEndTimeInput.value) return
  customStartTime.value = customStartTimeInput.value
  customEndTime.value = customEndTimeInput.value
  timeRange.value = 'custom'
  showCustomTimeRangeDialog.value = false
  search()
}

function handleCustomTimeRangeCancel() {
  // 未确认不改变当前时间范围；Select 是受控组件，展示值保持不变。
  showCustomTimeRangeDialog.value = false
}

const moreActive = computed(() => [filters.actor_email, filters.action, filters.client_ip, filters.method, filters.auth_method].filter(Boolean).length)

const columns = computed<Column[]>(() => [
  { key: 'created_at', label: t('admin.audit.columns.time') },
  { key: 'actor', label: t('admin.audit.columns.actor') },
  { key: 'action', label: t('admin.audit.columns.action') },
  { key: 'status_code', label: t('admin.audit.columns.result') },
  { key: 'latency_ms', label: t('admin.audit.detail.latency') },
  { key: 'client_ip', label: t('admin.audit.columns.clientIp') },
  { key: 'actions', label: t('common.actions') }
])

const methodOptions = computed(() => [
  { value: '', label: t('admin.audit.filters.all') },
  { value: 'POST', label: 'POST' },
  { value: 'PUT', label: 'PUT' },
  { value: 'PATCH', label: 'PATCH' },
  { value: 'DELETE', label: 'DELETE' },
  { value: 'GET', label: 'GET' }
])

const authMethodOptions = computed(() => [
  { value: '', label: t('admin.audit.filters.all') },
  { value: 'jwt', label: 'JWT' },
  { value: 'admin_api_key', label: 'Admin API Key' },
  { value: 'mcp_oauth', label: 'MCP OAuth' }
])

const resultOptions = computed(() => [
  { value: '', label: t('admin.audit.filters.allResults') },
  { value: 'true', label: t('admin.audit.filters.resultSuccess') },
  { value: 'false', label: t('admin.audit.filters.resultFailure') }
])

function authMethodLabel(method: string): string {
  const found = authMethodOptions.value.find((o) => o.value === method)
  return found && found.value ? found.label : method
}

function toRFC3339(local: string): string | undefined {
  if (!local) return undefined
  const d = new Date(local)
  if (Number.isNaN(d.getTime())) return undefined
  return d.toISOString()
}

function buildTimeRangeQuery(): { start_time?: string; end_time?: string } {
  if (timeRange.value === 'custom') {
    return {
      start_time: toRFC3339(customStartTime.value),
      end_time: toRFC3339(customEndTime.value)
    }
  }
  const minutes = TIME_RANGE_MINUTES[timeRange.value]
  if (!minutes) return {}
  return { start_time: new Date(Date.now() - minutes * 60 * 1000).toISOString() }
}

function buildQuery() {
  return {
    page: 1,
    page_size: 50,
    q: filters.q || undefined,
    actor_email: filters.actor_email || undefined,
    action: filters.action || undefined,
    client_ip: filters.client_ip || undefined,
    method: filters.method || undefined,
    auth_method: filters.auth_method || undefined,
    success: filters.success || undefined,
    ...buildTimeRangeQuery()
  }
}

async function fetchLogs() {
  appliedQuery = buildQuery()
  await list.reset()
  if (list.error.value) appStore.showError((list.error.value as Error)?.message || t('admin.audit.loadFailed'))
}

function search() {
  fetchLogs()
}

function resetFilters() {
  filters.q = ''
  filters.actor_email = ''
  filters.action = ''
  filters.client_ip = ''
  filters.method = ''
  filters.auth_method = ''
  filters.success = ''
  timeRange.value = ''
  customStartTime.value = ''
  customEndTime.value = ''
  search()
}

// Detail dialog
const detailVisible = ref(false)
const detailLoading = ref(false)
const detail = ref<AuditLog | null>(null)

let detailRequest = 0
async function openDetail(id: number) {
  const request = ++detailRequest
  detailVisible.value = true
  detailLoading.value = true
  detail.value = null
  try {
    const record = await adminAPI.audit.get(id)
    if (request === detailRequest && detailVisible.value) detail.value = record
  } catch (err: any) {
    if (request !== detailRequest || !detailVisible.value) return
    appStore.showError(err?.message || t('admin.audit.loadFailed'))
    detailVisible.value = false
  } finally {
    if (request === detailRequest) detailLoading.value = false
  }
}

function prettyBody(body: string): string {
  try {
    return JSON.stringify(JSON.parse(body), null, 2)
  } catch {
    return body
  }
}

// Clear-all flow: confirm → TOTP → clear
const clearConfirmVisible = ref(false)
const clearTotpVisible = ref(false)
const clearTotpCode = ref('')
const clearing = ref(false)
const checkingTotpStatus = ref(false)

// 与其他敏感操作一致：未启用 2FA 时直接提示去个人资料启用 TOTP，
// 而不是弹出一个无法完成的验证码输入框（后端会以 TOTP_NOT_SETUP 拒绝）。
async function openClearDialog() {
  if (checkingTotpStatus.value) return
  checkingTotpStatus.value = true
  try {
    const status = await totpAPI.getStatus()
    if (!status.enabled) {
      appStore.showError(t('stepUp.notEnabled'))
      return
    }
  } catch (err: any) {
    appStore.showError(err?.message || t('admin.audit.loadFailed'))
    return
  } finally {
    checkingTotpStatus.value = false
  }
  clearConfirmVisible.value = true
}

function onClearConfirmed() {
  return clearConfirmationAction.run(() => {
    clearConfirmVisible.value = false
    clearTotpCode.value = ''
    clearTotpVisible.value = true
  })
}

function cancelClearTotp() {
  if (clearing.value) return
  clearTotpVisible.value = false
}

async function submitClear() {
  if (clearTotpCode.value.length !== 6) return
  clearing.value = true
  try {
    const res = await adminAPI.audit.clear(clearTotpCode.value)
    clearTotpVisible.value = false
    appStore.showSuccess(t('admin.audit.clearConfirm.success', { count: res.deleted }))
    search()
  } catch (err: any) {
    appStore.showError(err?.message || t('admin.audit.clearConfirm.failed'))
    clearTotpCode.value = ''
  } finally {
    clearing.value = false
  }
}

// Helpers
function formatTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return formatDisplayTimestamp(d)
}

function statusText(status: number): string {
  return status < 400 ? t('admin.audit.filters.resultSuccess') : t('admin.audit.filters.resultFailure')
}

const statusTone = (status: number) => status >= 500 ? 'danger' : status >= 400 ? 'warning' : 'success'

onMounted(fetchLogs)
const clearConfirmationAction = useConfirmedAction(() => ({ active: clearConfirmVisible.value }))
</script>
