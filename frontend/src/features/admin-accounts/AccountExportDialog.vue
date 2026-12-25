<script setup lang="ts">
import { ref, onScopeDispose } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { useConfirmedAction } from '@/composables/useConfirmation'
import { useStepUp, isStepUpBlocked, isStepUpCancelled, stepUpBlockReason } from '@/composables/useStepUp'
import TotpStepUpDialog from '@/components/auth/TotpStepUpDialog.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import type { AccountQueryFilters } from './accountQuery'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import { useAppStore } from '@/stores/app'

const props = defineProps<{ ids: number[]; filters: AccountQueryFilters }>()
const emit = defineEmits<{ close: [] }>()
const authStore = useAuthStore()
const appStore = useAppStore()
const { t } = useI18n()
const accountExportStepUp = useStepUp()
const includeProxyOnExport = ref(true)
const exportAction = useConfirmedAction(() => ({ active: true, identity: [props.ids, authStore.user?.id, authStore.isAdmin] }))
onScopeDispose(accountExportStepUp.onCancel)
const formatExportTimestamp = () => {
  const now = new Date()
  const pad2 = (value: number) => String(value).padStart(2, '0')
  return `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}${pad2(now.getHours())}${pad2(now.getMinutes())}${pad2(now.getSeconds())}`
}

async function handleExportData() {
  const { ids, filters } = props
  const includeProxies = authStore.isAdmin && includeProxyOnExport.value
  await exportAction.run(async (isCurrent) => {
    try {
      const request = ids.length > 0 ? { ids, includeProxies } : { includeProxies, filters }
      const dataPayload = await accountExportStepUp.run(() => {
        if (!isCurrent()) throw new Error('Confirmation context changed')
        return adminAPI.accounts.exportData(request)
      })
      if (!isCurrent()) return
      const timestamp = formatExportTimestamp()
      const filename = `sub2api-account-${timestamp}.json`
      const blob = new Blob([JSON.stringify(dataPayload, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      link.click()
      URL.revokeObjectURL(url)
      // spark 影子账号被后端排除出备份(其凭据透传母账号、调度配置不可经凭据型导入重建);
      // 跳过非零时明确提示用户,避免「下载成功但少了账号」的静默丢失。
      if (dataPayload.skipped_shadows && dataPayload.skipped_shadows > 0) {
        appStore.showWarning(t('admin.accounts.dataExportedSkippedShadows', { count: dataPayload.skipped_shadows }))
      } else {
        appStore.showSuccess(t('admin.accounts.dataExported'))
      }
    } catch (error: any) {
      if (!isCurrent()) return
      if (isStepUpCancelled(error)) {
        // 用户主动取消 step-up 验证，静默返回，不弹错误提示。
      } else if (isStepUpBlocked(error)) {
        appStore.showError(
          stepUpBlockReason(error) === 'STEP_UP_ADMIN_API_KEY_FORBIDDEN'
            ? t('stepUp.adminApiKeyForbidden')
            : t('stepUp.notEnabled')
        )
      } else {
        appStore.showError(error?.message || t('admin.accounts.dataExportFailed'))
      }
    } finally {
      if (isCurrent()) emit('close')
    }
  })
}
</script>

<template>
  <ConfirmDialog show :busy="exportAction.busy.value" :title="t('admin.accounts.dataExport')"
    :message="t('admin.accounts.dataExportConfirmMessage')" :confirm-text="t('admin.accounts.dataExportConfirm')"
    @confirm="handleExportData" @cancel="emit('close')">
    <p v-if="ids.length">{{ t('admin.accounts.bulkActions.selected', { count: ids.length }) }}</p>
    <label v-if="authStore.isAdmin" class="flex min-h-11 items-center gap-2 text-sm text-ink">
      <input type="checkbox" v-model="includeProxyOnExport" />
      {{ t('admin.accounts.dataExportIncludeProxies') }}
    </label>
  </ConfirmDialog>
  <TotpStepUpDialog :controller="accountExportStepUp" />
</template>
