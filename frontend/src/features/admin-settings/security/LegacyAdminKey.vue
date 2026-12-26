<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api'
import TotpStepUpDialog from '@/components/auth/TotpStepUpDialog.vue'
import ConfirmationPrompt from '@/components/common/ConfirmationPrompt.vue'
import { useClipboard } from '@/composables/useClipboard'
import { useConfirmation } from '@/composables/useConfirmation'
import { isStepUpCancelled, useStepUp } from '@/composables/useStepUp'
import { useAppStore } from '@/stores'
import { extractApiErrorMessage } from '@/utils/apiError'
import SettingsSection from '../SettingsSection.vue'

const props = defineProps<{ active: boolean }>()
const { t } = useI18n()
const appStore = useAppStore()
const { copyToClipboard } = useClipboard()
const confirmation = useConfirmation(() => ({ active: props.active }))
const stepUp = useStepUp()
const existingKey = ref<string | null>(null)
const newKey = ref('')
const operation = ref<'regenerate' | 'delete' | null>(null)

onMounted(async () => {
  try {
    const status = await adminAPI.settings.getAdminApiKey()
    if (status.exists) existingKey.value = status.masked_key
  } catch {
    // Legacy keys are optional. Never offer creation on a failed status check.
  }
})

// A challenge can arrive after this tab has already been left.
watch([() => props.active, stepUp.visible], ([active, visible]) => {
  if (!active && visible) stepUp.onCancel()
})
onBeforeUnmount(stepUp.onCancel)

function confirmChange(action: 'regenerate' | 'delete') {
  if (existingKey.value === null) return
  const deleting = action === 'delete'
  const title = deleting ? t('common.delete') : t('common.confirm')
  return confirmation.run({
    title,
    confirmText: title,
    message: deleting ? t('admin.settings.adminApiKey.deleteConfirm') : t('admin.settings.adminApiKey.regenerateConfirm'),
    danger: true,
  }, async isCurrent => {
    operation.value = action
    try {
      if (deleting) {
        await stepUp.run(() => adminAPI.settings.deleteAdminApiKey())
        if (!isCurrent()) return
        existingKey.value = null
        newKey.value = ''
        appStore.showSuccess(t('admin.settings.adminApiKey.keyDeleted'))
      } else {
        const { key } = await stepUp.run(() => adminAPI.settings.regenerateAdminApiKey())
        if (!isCurrent()) return
        existingKey.value = `${key.slice(0, 10)}...${key.slice(-4)}`
        newKey.value = key
        appStore.showSuccess(t('admin.settings.adminApiKey.keyGenerated'))
      }
    } catch (error) {
      if (isCurrent() && !isStepUpCancelled(error)) {
        appStore.showError(extractApiErrorMessage(error, t('common.error')))
      }
    } finally {
      operation.value = null
    }
  })
}
</script>

<template>
  <SettingsSection
    v-if="existingKey !== null"
    anchor="settings-section-admin-api-key"
    :title="t('admin.settings.adminApiKey.title')"
    :description="t('admin.settings.adminApiKey.description')"
  >
    <details>
      <summary class="font-medium">{{ t('adminAccessKeys.legacy') }}</summary>
      <div class="mt-3 space-y-4">
        <p class="text-sm text-[var(--ritel-orange-deep)]">{{ t('admin.settings.adminApiKey.securityWarning') }}</p>
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p class="mb-1 text-sm font-medium text-ink">{{ t('admin.settings.adminApiKey.currentKey') }}</p>
            <code class="break-all font-mono text-sm">{{ existingKey }}</code>
          </div>
          <div class="flex flex-wrap gap-2">
            <button type="button" class="btn btn-secondary btn-sm" :disabled="!!operation" @click="confirmChange('regenerate')">
              {{ operation === 'regenerate' ? t('admin.settings.adminApiKey.regenerating') : t('admin.settings.adminApiKey.regenerate') }}
            </button>
            <button type="button" class="btn btn-secondary btn-sm text-[var(--ritel-danger)]" :disabled="!!operation" @click="confirmChange('delete')">
              {{ operation === 'delete' ? t('admin.settings.adminApiKey.deleting') : t('admin.settings.adminApiKey.delete') }}
            </button>
          </div>
        </div>
        <div v-if="newKey" class="space-y-3 rounded-2xl bg-surface-2 p-4">
          <p role="status" class="text-sm font-medium">{{ t('admin.settings.adminApiKey.keyWarning') }}</p>
          <code class="block select-all break-all font-mono text-sm">{{ newKey }}</code>
          <button type="button" class="btn btn-tonal btn-sm" @click="copyToClipboard(newKey, t('admin.settings.adminApiKey.keyCopied'))">
            {{ t('admin.settings.adminApiKey.copyKey') }}
          </button>
          <p class="text-sm text-ink-muted">{{ t('admin.settings.adminApiKey.usage') }}</p>
        </div>
      </div>
    </details>
    <ConfirmationPrompt :confirmation="confirmation" />
    <TotpStepUpDialog :controller="stepUp" />
  </SettingsSection>
</template>
