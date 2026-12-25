<template>
  <div class="backup-sections">
    <div v-for="item in failedConfigs" :key="item.id" role="alert" class="open-section flex flex-wrap items-center justify-between gap-3">
      <span>{{ t(`admin.backup.${item.id}.title`) }} · {{ t('admin.settings.failedToLoad') }}</span>
      <button type="button" class="btn btn-secondary" :disabled="busy || pendingLoads.has(item.id)" @click="loadConfig(item)">{{ t('common.retry') }}</button>
    </div>
    <StorageEditor
      v-for="storage in storages" :key="storage.id" v-model="storage.form"
      :disabled="busy || !ready(storage.id)" :testing="storage.testing" :secret-configured="storage.secretConfigured"
      @test="storage.test" @guide="showR2Guide = true"
    />

    <fieldset class="open-section" :disabled="busy || !ready('schedule')" data-testid="backup-schedule">
      <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
        <AppHeading variant="subsection">{{ t('admin.backup.schedule.title') }}</AppHeading>
        <label class="flex min-h-11 items-center gap-3 text-sm">
          {{ t('admin.backup.schedule.enabled') }}
          <Toggle v-model="scheduleForm.enabled" :aria-label="t('admin.backup.schedule.enabled')" />
        </label>
      </div>
      <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div>
          <label>
            <span class="input-label">{{ t('admin.backup.schedule.cronExpr') }}</span>
            <input v-model="scheduleForm.cron_expr" class="input" placeholder="0 2 * * *" />
          </label>
          <p class="input-hint">{{ t('admin.backup.schedule.cronHint') }}</p>
        </div>
        <AppHeading variant="minor" class="mt-2 md:col-span-2">{{ t('admin.backup.schedule.ordinaryRetention') }}</AppHeading>
        <div v-for="field in retentionFields" :key="field.key">
          <label>
            <span class="input-label">{{ t(`admin.backup.schedule.${field.label}`) }}</span>
            <input v-model.number="scheduleForm[field.key]" :data-testid="field.testId" type="number" min="0" step="1" class="input" />
          </label>
          <p class="input-hint">{{ t(`admin.backup.schedule.${field.label}Hint`) }}</p>
        </div>
      </div>
      <p class="input-hint">{{ t('admin.backup.schedule.ordinaryHint') }}</p>
      <BackupArchiveSettings v-model="archiveForm" />
      <p v-if="scheduleValidationError" class="input-error-text" role="alert">{{ scheduleValidationError }}</p>
      <div v-else class="mt-4 rounded-3xl bg-surface-2 p-4 text-sm text-ink" aria-live="polite">
        <p class="font-medium">{{ t('admin.backup.schedule.preview') }}</p>
        <p>{{ retentionPreview }}</p>
      </div>
    </fieldset>

    <section class="open-section">
      <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
        <AppHeading variant="subsection">{{ t('admin.backup.operations.title') }}</AppHeading>
        <div class="flex flex-wrap items-center gap-2">
          <label class="flex items-center gap-2 text-sm text-ink-muted">
            {{ t('admin.backup.operations.expireDays') }}
            <input v-model.number="manualExpireDays" type="number" min="0" class="input w-20" />
          </label>
          <button type="button" class="btn btn-tonal btn-sm" :disabled="creatingBackup" @click="createBackup">
            {{ t(creatingBackup ? 'admin.backup.operations.backing' : 'admin.backup.operations.createBackup') }}
          </button>
          <button type="button" class="btn btn-secondary btn-sm" :disabled="loadingBackups" @click="loadBackups()">
            {{ t(loadingBackups ? 'common.loading' : 'common.refresh') }}
          </button>
        </div>
      </div>
      <DataTable
        column-order-key="admin-backup-archives" row-key="id" :columns="openRecordColumns"
        :primary-columns="['id', 'status', 'file_name', 'size', 'started_at', 'actions']"
        :data="backups" :loading="loadingBackups"
      >
        <template #cell-id="{ row }"><span class="font-mono text-xs">{{ row.id }}</span></template>
        <template #cell-status="{ row }">
          <StatusBadge :status="row.status" :tone="statusTone(row.status)"
            :label="row.status === 'running' && row.progress ? t(`admin.backup.progress.${row.progress}`) : t(`admin.backup.status.${row.status}`)" />
        </template>
        <template #cell-file_name="{ row }">
          <span class="text-xs [overflow-wrap:anywhere]">{{ row.file_name }}</span>
          <template v-if="row.monthly_archive">
            <StatusBadge status="archived" tone="primary" class="ml-1" :label="t('admin.backup.archive.badge')" />
            <div class="mt-1 text-xs text-ink-muted">{{ row.monthly_archive.dates.join(' / ') }}</div>
          </template>
        </template>
        <template #cell-size="{ row }">{{ formatSize(row.size_bytes) }}</template>
        <template #cell-parts="{ row }">{{ row.parts?.length || (row.status === 'running' ? '-' : 1) }}</template>
        <template #cell-expires_at="{ row }">
          {{ row.monthly_archive ? archiveRetention(row.monthly_archive.retain_count)
            : row.expires_at ? formatDate(row.expires_at) : t('admin.backup.neverExpire') }}
        </template>
        <template #cell-triggered_by="{ row }">{{ t(row.triggered_by === 'scheduled' ? 'admin.backup.trigger.scheduled' : 'admin.backup.trigger.manual') }}</template>
        <template #cell-started_at="{ row }">{{ formatDate(row.started_at) }}</template>
        <template #cell-actions="{ row }">
          <div class="flex flex-wrap gap-1">
            <button v-if="row.status === 'completed'" type="button" class="workspace-icon-action theme-action-button"
              :aria-label="t('admin.backup.actions.download')" :title="t('admin.backup.actions.download')" @click="downloadBackup(row.id)">
              <Icon name="download" size="sm" /><span class="sr-only">{{ t('admin.backup.actions.download') }}</span>
            </button>
            <button v-if="row.status === 'completed'" type="button" class="workspace-icon-action theme-action-button"
              :aria-label="t(restoringId === row.id ? 'common.loading' : 'admin.backup.actions.restore')"
              :title="t('admin.backup.actions.restore')" :disabled="restoringId === row.id" @click="restoreBackup(row.id)">
              <Icon name="refresh" size="sm" /><span class="sr-only">{{ t(restoringId === row.id ? 'common.loading' : 'admin.backup.actions.restore') }}</span>
            </button>
            <button v-if="row.status !== 'running'" type="button" class="workspace-icon-action text-[var(--ritel-danger)]"
              :aria-label="t('common.delete')" :title="t('common.delete')" @click="removeBackup(row.id)">
              <Icon name="trash" size="sm" /><span class="sr-only">{{ t('common.delete') }}</span>
            </button>
          </div>
        </template>
        <template #empty><p class="py-6 text-sm text-ink-muted">{{ t('admin.backup.empty') }}</p></template>
      </DataTable>
    </section>
  </div>

  <R2GuideDialog v-model="showR2Guide" />
  <BaseDialog :show="downloadPartsModalOpen" :title="t('admin.backup.actions.downloadParts')" width="normal" close-on-click-outside @close="closeDownloadParts">
    <p class="mb-4 text-sm text-ink-muted [overflow-wrap:anywhere]">{{ t('admin.backup.actions.downloadPartsHint') }}</p>
    <div class="space-y-2">
      <div v-for="part in downloadParts" :key="part.index" class="flex items-center justify-between gap-3 rounded-2xl bg-surface-2 px-3 py-2">
        <span class="text-sm text-ink">
          {{ t('admin.backup.actions.partLabel', { index: part.index }) }}
          <span class="ml-2 text-xs text-ink-muted">{{ formatSize(part.size_bytes) }}</span>
        </span>
        <a :href="part.url" class="btn btn-secondary btn-sm" rel="noopener">{{ t('admin.backup.actions.download') }}</a>
      </div>
    </div>
    <template #footer>
      <button type="button" class="btn btn-primary" @click="closeDownloadParts">{{ t('common.close') }}</button>
    </template>
  </BaseDialog>
  <SettingsSaveBar v-if="!managed" :dirty="dirty" :busy="busy" :disabled="!valid" :label="t('admin.settings.tabs.backup')" @save="save" @discard="discard" />
  <TotpStepUpDialog :controller="backupStepUp" />
  <ConfirmationPrompt :confirmation="confirmation">
    <label v-if="restoreTarget" class="block text-sm">
      {{ t('admin.backup.actions.restorePasswordPrompt') }}
      <input v-model="restorePassword" type="password" autocomplete="off" class="input mt-2" />
    </label>
  </ConfirmationPrompt>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api'
import type { BackupDownloadPart, BackupMonthlyArchiveConfig, BackupRecord, BackupScheduleConfig } from '@/api/admin/backup'
import BackupArchiveSettings from '@/components/admin/BackupArchiveSettings.vue'
import TotpStepUpDialog from '@/components/auth/TotpStepUpDialog.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import ConfirmationPrompt from '@/components/common/ConfirmationPrompt.vue'
import DataTable from '@/components/common/DataTable.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import Toggle from '@/components/common/Toggle.vue'
import Icon from '@/components/icons/Icon.vue'
import SettingsSaveBar from '@/components/settings/SettingsSaveBar.vue'
import { useConfirmation } from '@/composables/useConfirmation'
import { useSettingsDrafts } from '@/composables/useSettingsDrafts'
import { isStepUpBlocked, isStepUpCancelled, stepUpBlockReason, useStepUp } from '@/composables/useStepUp'
import { useAppStore } from '@/stores'
import { extractApiErrorMessage } from '@/utils/apiError'
import { formatTimestamp as formatDate } from '@/utils/consoleDisplay'
import R2GuideDialog from './R2GuideDialog.vue'
import StorageEditor from './StorageEditor.vue'
import { useBackupStorage } from './useBackupStorage'

withDefaults(defineProps<{ managed?: boolean }>(), { managed: false })
const { t } = useI18n()
const appStore = useAppStore()
const backupStepUp = useStepUp()
const drafts = useSettingsDrafts()
const storages = useBackupStorage(drafts, backupStepUp)
const showR2Guide = ref(false)

function reportError(error: unknown) {
  if (isStepUpCancelled(error)) return
  if (isStepUpBlocked(error)) {
    appStore.showError(t(stepUpBlockReason(error) === 'STEP_UP_ADMIN_API_KEY_FORBIDDEN'
      ? 'stepUp.adminApiKeyForbidden' : 'stepUp.notEnabled'))
  } else {
    appStore.showError(extractApiErrorMessage(error, t('errors.networkError')))
  }
}

const retentionFields = [
  { key: 'retain_days', label: 'retainDays', testId: 'backup-retain-days' },
  { key: 'retain_count', label: 'retainCount', testId: 'backup-retain-count' },
] as const
function archiveRetention(count: number) {
  return count === 0 ? t('admin.backup.archive.forever') : t('admin.backup.archive.retainLatest', { count })
}
const scheduleForm = ref<BackupScheduleConfig>({
  enabled: false,
  cron_expr: '0 2 * * *',
  retain_days: 14,
  retain_count: 10,
})
const archiveForm = ref<BackupMonthlyArchiveConfig>({ enabled: false, days: [1], include_month_end: false, retain_count: 0 })
// Disabling hides the archive parameters, so a save while disabled keeps the
// persisted parameters and only turns the rule off.
const savedArchive = ref<BackupMonthlyArchiveConfig>(cloneArchive(archiveForm.value))
const archivePayload = computed<BackupMonthlyArchiveConfig>(() =>
  archiveForm.value.enabled ? cloneArchive(archiveForm.value) : { ...cloneArchive(savedArchive.value), enabled: false },
)
function cloneArchive(config: BackupMonthlyArchiveConfig): BackupMonthlyArchiveConfig {
  return { ...config, days: [...config.days] }
}
const scheduleValidationError = computed(() => {
  const counts = [scheduleForm.value.retain_days, scheduleForm.value.retain_count]
  if (archiveForm.value.enabled) counts.push(archiveForm.value.retain_count)
  if (!counts.every(value => Number.isSafeInteger(value) && value >= 0)) {
    return t('admin.backup.archive.invalidRetention')
  }
  if (archiveForm.value.enabled && !archiveForm.value.days.length && !archiveForm.value.include_month_end) {
    return t('admin.backup.archive.selectDates')
  }
  return ''
})
const retentionPreview = computed(() => {
  const { retain_days: days, retain_count: count } = scheduleForm.value
  const ordinary = days > 0 && count > 0
    ? t('admin.backup.schedule.previewBoth', { days, count })
    : days > 0 ? t('admin.backup.schedule.previewDays', { days })
      : count > 0 ? t('admin.backup.schedule.previewCount', { count }) : t('admin.backup.schedule.previewUnlimited')
  if (!archiveForm.value.enabled) return ordinary
  const dates = [
    ...[...archiveForm.value.days].sort((a, b) => a - b).map(day => t('admin.backup.archive.day', { day })),
    ...(archiveForm.value.include_month_end ? [t('admin.backup.archive.monthEnd')] : []),
  ].join(', ')
  const retention = archiveRetention(archiveForm.value.retain_count)
  return `${ordinary} ${t('admin.backup.archive.preview', { dates, retention })}`
})

async function loadSchedule() {
  const cfg = await adminAPI.backup.getSchedule()
  scheduleForm.value = {
    enabled: cfg.enabled,
    cron_expr: cfg.cron_expr || '0 2 * * *',
    retain_days: cfg.retain_days ?? 14,
    retain_count: cfg.retain_count ?? 10,
  }
  archiveForm.value = {
    enabled: cfg.monthly_archive?.enabled ?? false,
    days: cfg.monthly_archive?.days ?? [1],
    include_month_end: cfg.monthly_archive?.include_month_end ?? false,
    retain_count: cfg.monthly_archive?.retain_count ?? 0,
  }
  savedArchive.value = cloneArchive(archiveForm.value)
}

async function saveSchedule() {
  const archive = archivePayload.value
  await adminAPI.backup.updateSchedule({ ...scheduleForm.value, monthly_archive: archive })
  savedArchive.value = cloneArchive(archive)
}

drafts.register('schedule', {
  read: () => ({ schedule: scheduleForm.value, archive: archiveForm.value }),
  write: value => {
    scheduleForm.value = value.schedule
    archiveForm.value = value.archive
  },
})
const configs = [...storages, { id: 'schedule', load: loadSchedule, save: saveSchedule }]
const pendingLoads = ref(new Set<string>())
const failedLoads = ref(new Set<string>())
const failedConfigs = computed(() => configs.filter(item => failedLoads.value.has(item.id)))
const ready = (id: string) => drafts.has(id) && !failedLoads.value.has(id)
const dirty = drafts.anyDirty
const valid = computed(() => !scheduleValidationError.value)
const busy = ref(false)

async function loadConfig(item: typeof configs[number]) {
  if (pendingLoads.value.has(item.id)) return
  pendingLoads.value.add(item.id)
  try {
    await item.load()
    drafts.mark(item.id)
    failedLoads.value.delete(item.id)
  } catch (error) {
    failedLoads.value.add(item.id)
    reportError(error)
  } finally {
    pendingLoads.value.delete(item.id)
  }
}

function discard() {
  if (!busy.value) configs.forEach(({ id }) => drafts.discard(id))
}

async function save() {
  if (busy.value || !valid.value) return
  busy.value = true
  try {
    // Image reuse depends on the saved backup connection. Stop on the first failed write.
    for (const item of configs) {
      if (!drafts.dirty(item.id)) continue
      await item.save()
      drafts.mark(item.id)
      appStore.showSuccess(t(`admin.backup.${item.id}.saved`))
      if (item.id !== 'schedule') await loadConfig(item)
    }
  } catch (error) {
    reportError(error)
  } finally {
    busy.value = false
  }
}
defineExpose({ dirty, valid, busy, save, discard })

const restorePassword = ref('')
const restoreTarget = ref('')
const confirmation = useConfirmation(() => ({ active: true, identity: restoreTarget.value }))
watch(confirmation.show, show => { if (!show) restorePassword.value = '' }, { flush: 'sync' })

// Backups
const backups = ref<BackupRecord[]>([])
const loadingBackups = ref(false)
const creatingBackup = ref(false)
const restoringId = ref('')
const manualExpireDays = ref(14)
const downloadParts = ref<BackupDownloadPart[]>([])
const downloadPartsModalOpen = ref(false)

const MAX_POLL_COUNT = 900
let disposed = false
const backupPoll = createPoller('backup')
const restorePoll = createPoller('restore')

function updateRecordInList(updated: BackupRecord) {
  const idx = backups.value.findIndex(record => record.id === updated.id)
  if (idx >= 0) backups.value[idx] = updated
}

function createPoller(operation: 'backup' | 'restore') {
  const restore = operation === 'restore'
  let timer: ReturnType<typeof setInterval> | undefined

  function stop() {
    clearInterval(timer)
    timer = undefined
  }

  function setActive(id: string) {
    if (restore) restoringId.value = id
    else creatingBackup.value = !!id
  }

  function start(id = '') {
    stop()
    if (disposed || document.hidden) return
    setActive(id)
    if (!id) return
    let ticks = 0
    let pending = false
    const current = setInterval(async () => {
      if (ticks++ >= MAX_POLL_COUNT) {
        stop()
        setActive('')
        appStore.showWarning(t(`admin.backup.operations.${operation}Running`))
        return
      }
      if (pending) return
      pending = true
      try {
        const record = await adminAPI.backup.getBackup(id)
        if (timer !== current) return
        updateRecordInList(record)
        const status = restore ? record.restore_status : record.status
        if (status !== 'completed' && status !== 'failed') return
        stop()
        setActive('')
        if (status === 'completed') {
          appStore.showSuccess(t(restore ? 'admin.backup.actions.restoreSuccess' : 'admin.backup.operations.backupCreated'))
        } else {
          const error = restore ? record.restore_error : record.error_message
          appStore.showError(error || t(`admin.backup.operations.${operation}Failed`))
        }
        await loadBackups()
      } catch {
        // A transient failure can be retried on the next tick.
      } finally {
        pending = false
      }
    }, 2000)
    timer = current
  }
  return { start, stop }
}

async function resumePolling() {
  await loadBackups()
  if (disposed || document.hidden) return
  backupPoll.start(backups.value.find(record => record.status === 'running')?.id)
  restorePoll.start(backups.value.find(record => record.restore_status === 'running')?.id)
}

function handleVisibilityChange() {
  if (!document.hidden) return resumePolling()
  backupPoll.stop()
  restorePoll.stop()
}

let backupListLoadVersion = 0
async function loadBackups(isCurrent: () => boolean = () => true) {
  const owner = ++backupListLoadVersion
  loadingBackups.value = true
  try {
    const result = await adminAPI.backup.listBackups()
    if (disposed || owner !== backupListLoadVersion || !isCurrent()) return
    backups.value = result.items || []
  } catch (error) {
    if (disposed || owner !== backupListLoadVersion || !isCurrent()) return
    reportError(error)
  } finally {
    if (owner === backupListLoadVersion) loadingBackups.value = false
  }
}

async function createBackup() {
  creatingBackup.value = true
  try {
    const record = await backupStepUp.run(() => adminAPI.backup.createBackup({ expire_days: manualExpireDays.value }))
    // 插入到列表顶部
    backups.value.unshift(record)
    backupPoll.start(record.id)
  } catch (error) {
    creatingBackup.value = false
    reportConflict(error, 'admin.backup.operations.alreadyInProgress')
  }
}

function reportConflict(error: unknown, message: string) {
  const conflict = error as { status?: number; response?: { status?: number } }
  if (conflict?.status === 409 || conflict?.response?.status === 409) appStore.showWarning(t(message))
  else reportError(error)
}

async function downloadBackup(id: string) {
  try {
    const result = await backupStepUp.run(() => adminAPI.backup.getDownloadURL(id))
    if (result.parts && result.parts.length > 0) {
      downloadParts.value = result.parts
      downloadPartsModalOpen.value = true
      return
    }
    if (!result.url) {
      throw new Error(t('admin.backup.actions.downloadFailed'))
    }
    // 预签名 URL 带 attachment disposition，同页 anchor 导航直接触发下载；
    // 不用 window.open：step-up 弹窗 await 会耗尽瞬态用户激活，新标签页会被浏览器拦截。
    const link = document.createElement('a')
    link.href = result.url
    link.rel = 'noopener'
    link.click()
  } catch (error) {
    reportError(error)
  }
}

function closeDownloadParts() {
  downloadPartsModalOpen.value = false
  downloadParts.value = []
}

async function restoreBackup(id: string) {
  if (confirmation.show.value || confirmation.busy.value) return
  restoreTarget.value = id
  restorePassword.value = ''
  try {
    await confirmation.run({
      message: t('admin.backup.actions.restoreConfirm'), title: t('common.reset'), confirmText: t('common.reset'), danger: true,
    }, async (isCurrent) => {
      const password = restorePassword.value
      restorePassword.value = ''
      if (!password) return
      restoringId.value = id
      try {
        const record = await backupStepUp.run(() => {
          if (!isCurrent()) throw new Error('Confirmation context changed')
          return adminAPI.backup.restoreBackup(id, password)
        })
        if (!isCurrent()) return
        updateRecordInList(record)
        restorePoll.start(id)
      } catch (error) {
        if (!isCurrent()) return
        restoringId.value = ''
        reportConflict(error, 'admin.backup.operations.restoreRunning')
      }
    })
  } finally {
    restorePassword.value = ''
    restoreTarget.value = ''
  }
}

async function removeBackup(id: string) {
  const archived = !!backups.value.find(record => record.id === id)?.monthly_archive
  await confirmation.run({
    message: t(archived ? 'admin.backup.archive.deleteConfirm' : 'admin.backup.actions.deleteConfirm'),
    title: t('common.delete'), confirmText: t('common.delete'), danger: true,
  }, async (isCurrent) => {
    try {
      await adminAPI.backup.deleteBackup(id, archived)
      if (!isCurrent()) return
      appStore.showSuccess(t('admin.backup.actions.deleted'))
      await loadBackups(isCurrent)
    } catch (error) {
      if (isCurrent()) reportError(error)
    }
  })
}

function statusTone(status: BackupRecord['status']) {
  return ({ completed: 'success', running: 'primary', failed: 'danger', pending: 'neutral' } as const)[status]
}

function formatSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '-'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

onMounted(() => {
  document.addEventListener('visibilitychange', handleVisibilityChange)
  configs.forEach(loadConfig)
  void resumePolling()
})

onBeforeUnmount(() => {
  disposed = true
  backupPoll.stop()
  restorePoll.stop()
  document.removeEventListener('visibilitychange', handleVisibilityChange)
})

const openRecordColumns = computed(() => [
  { key: 'id', label: 'ID', sortable: false },
  { key: 'status', label: t('admin.backup.columns.status'), sortable: false },
  { key: 'file_name', label: t('admin.backup.columns.fileName'), sortable: false },
  { key: 'size', label: t('admin.backup.columns.size'), sortable: false },
  { key: 'parts', label: t('admin.backup.columns.parts'), sortable: false },
  { key: 'expires_at', label: t('admin.backup.columns.expiresAt'), sortable: false },
  { key: 'triggered_by', label: t('admin.backup.columns.triggeredBy'), sortable: false },
  { key: 'started_at', label: t('admin.backup.columns.startedAt'), sortable: false },
  { key: 'actions', label: t('admin.backup.columns.actions'), sortable: false },
])
</script>

<style scoped>
.backup-sections { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--ritel-gap); }
.backup-sections .grid > div { min-width: 0; }
.backup-sections :deep(.workspace-icon-action) { min-width: 44px; min-height: 44px; }
</style>
