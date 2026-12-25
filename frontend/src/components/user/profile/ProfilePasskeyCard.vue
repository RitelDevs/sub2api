<template>
  <div v-if="enabled && !supported && !loading && !loadFailed && !credentials.length" id="passkey" tabindex="-1" class="segmented-row">
    <BrandShape shape="cookie6" tone="neutral" :size="44"><Icon name="key" size="md" aria-hidden="true" /></BrandShape>
    <div class="min-w-0">
      <strong>{{ t('profile.passkey.title') }}</strong>
      <p class="text-sm text-ink-muted">{{ t('profile.passkey.unsupported') }}</p>
    </div>
  </div>
  <details v-else-if="enabled" id="passkey" ref="panel">
    <summary class="segmented-row">
      <BrandShape shape="cookie6" :tone="credentials.length ? 'leaf' : 'neutral'" :size="44"><Icon name="key" size="md" aria-hidden="true" /></BrandShape>
      <span class="min-w-0 flex-1">
        <span class="flex flex-wrap items-center gap-2">
          <strong>{{ t('profile.passkey.title') }}</strong>
          <StatusBadge v-if="!loading && !loadFailed && credentials.length" status="active" :label="String(credentials.length)" />
        </span>
        <span v-if="loadFailed" role="alert" class="block text-sm text-ink-muted">{{ t('profile.passkey.loadFailed') }}</span>
        <span v-else-if="!supported" class="block text-sm text-ink-muted">{{ t('profile.passkey.unsupported') }}</span>
        <span v-else-if="!loading && !credentials.length" class="block text-sm text-ink-muted">{{ t('profile.passkey.description') }}</span>
      </span>
      <span v-if="loading" class="spinner" role="status" :aria-label="t('common.loading')" />
    </summary>
    <div v-if="!loading && (loadFailed || supported)" class="px-4 pb-3">
      <button v-if="loadFailed" type="button" class="btn btn-secondary btn-sm" @click="loadCredentials">{{ t('common.retry') }}</button>
      <button v-else type="button" class="btn btn-tonal btn-sm" :disabled="busy" @click="showAddForm = true">
        <Icon name="plus" size="sm" aria-hidden="true" />{{ t('profile.passkey.add') }}
      </button>
    </div>
    <ul v-if="credentials.length" class="passkey-list">
      <li v-for="credential in credentials" :key="credential.id">
        <span class="flex flex-wrap items-center gap-x-2 gap-y-1 self-end">
          <strong class="[overflow-wrap:anywhere]">{{ credential.name }}</strong>
          <StatusBadge v-if="credential.backup" status="active" :label="t('profile.passkey.synced')" />
        </span>
        <span class="passkey-date self-start text-sm text-ink-muted">
          {{ credential.last_used_at ? t('profile.passkey.lastUsed', { date: formatDate(credential.last_used_at) }) : t('profile.passkey.createdAt', { date: formatDate(credential.created_at) }) }}
        </span>
        <span class="passkey-actions">
          <button type="button" class="btn btn-ghost btn-icon btn-sm !px-0" :disabled="busy" aria-haspopup="dialog"
            :title="copy.renamePasskey" :aria-label="`${copy.renamePasskey} ${credential.name}`" @click="renamePasskey(credential)">
            <Icon name="edit" size="md" aria-hidden="true" />
          </button>
          <button type="button" class="btn btn-danger btn-icon btn-sm" :disabled="busy" aria-haspopup="dialog"
            :title="t('profile.passkey.deleteTitle')" :aria-label="`${t('profile.passkey.deleteTitle')} ${credential.name}`" @click="deletePasskey(credential)">
            <Icon name="trash" size="md" aria-hidden="true" />
          </button>
        </span>
      </li>
    </ul>

    <BaseDialog
      :show="showAddForm"
      :title="t('profile.passkey.add')"
      width="narrow"
      :show-close-button="!busy"
      :close-on-escape="!busy"
      :close-on-click-outside="!busy"
      @close="cancelAdd"
    >
      <form :id="addFormId" class="grid gap-5" @submit.prevent="addPasskey">
        <div>
          <label for="passkey-name" class="input-label">{{ t('profile.passkey.name') }}</label>
          <input id="passkey-name" v-model="newName" class="input" maxlength="100" :placeholder="t('profile.passkey.namePlaceholder')" :disabled="busy" autofocus />
        </div>
        <AuthField id="passkey-add-password" v-model="newPassword" type="password" autocomplete="current-password" :label="t('profile.currentPassword')" :disabled="busy" />
      </form>
      <template #footer>
        <button type="button" class="btn btn-secondary" :disabled="busy" @click="cancelAdd">{{ t('common.cancel') }}</button>
        <button type="submit" :form="addFormId" class="btn btn-primary" :disabled="busy || newPassword.length === 0">{{ busy ? t('common.processing') : t('profile.passkey.continue') }}</button>
      </template>
    </BaseDialog>

    <BaseDialog
      :show="!!renameTarget"
      :title="copy.renamePasskey"
      width="narrow"
      :show-close-button="!busy"
      :close-on-escape="!busy"
      :close-on-click-outside="!busy"
      @close="closeRenameDialog"
    >
      <form :id="renameFormId" @submit.prevent="confirmRename">
        <label :for="renameInputId" class="input-label">{{ t('profile.passkey.name') }}</label>
        <input
          :id="renameInputId"
          v-model="renameName"
          class="input"
          maxlength="100"
          :disabled="busy"
          autofocus
        />
      </form>
      <template #footer>
        <button type="button" class="btn btn-secondary" :disabled="busy" @click="closeRenameDialog">
          {{ t('common.cancel') }}
        </button>
        <button type="submit" :form="renameFormId" class="btn btn-primary" :disabled="busy || !canRename">
          {{ busy ? t('common.processing') : t('common.save') }}
        </button>
      </template>
    </BaseDialog>

    <!-- Revocation retains the current-password confirmation and original request flow. -->
    <BaseDialog :show="!!deleteTarget" :title="t('profile.passkey.deleteTitle')" width="narrow"
      :show-close-button="!busy" :close-on-escape="!busy" :close-on-click-outside="!busy" @close="requestDeleteClose">
      <p v-if="deleteTarget">
        {{ t('profile.passkey.deleteConfirm', { name: deleteTarget.name }) }}
      </p>
      <form :id="deleteFormId" class="mt-5" @submit.prevent="confirmDelete">
        <AuthField id="passkey-delete-password" v-model="deletePassword" type="password" autocomplete="current-password" :label="t('profile.currentPassword')" :disabled="busy" autofocus />
      </form>
      <template #footer>
        <button type="button" class="btn btn-secondary" :disabled="busy" @click="requestDeleteClose">{{ t('common.cancel') }}</button>
        <button type="submit" :form="deleteFormId" class="btn btn-danger" :disabled="busy || deletePassword.length === 0">
          {{ busy ? t('common.processing') : t('common.delete') }}
        </button>
      </template>
    </BaseDialog>
  </details>
</template>

<script setup lang="ts">
import { formatTimestamp as displayTimestamp } from '@/utils/consoleDisplay'

import StatusBadge from '@/components/common/StatusBadge.vue'
import { profileCopy } from '@/i18n/profileTasks'
import AuthField from '@/components/auth/AuthField.vue'
import BrandShape from '@/components/brand/BrandShape.vue'
import { computed, ref, watch, useId } from 'vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import { useConfirmedAction, useConfirmationContext } from '@/composables/useConfirmation'
import { useI18n } from 'vue-i18n'
import { passkeyAPI, type PasskeyCredentialSummary } from '@/api'
import { Icon } from '@/components/icons'
import { useAppStore } from '@/stores/app'

const props = defineProps<{ enabled: boolean }>()

const { t, locale } = useI18n()
const copy = computed(() => profileCopy(locale?.value))
const appStore = useAppStore()
const addFormId = useId()
const deleteFormId = useId()
const renameFormId = useId()
const renameInputId = useId()
const renameTarget = ref<PasskeyCredentialSummary | null>(null)
const renameName = ref('')
const canRename = computed(() => !!renameName.value.trim() && renameName.value.trim() !== renameTarget.value?.name)
const supported = passkeyAPI.isSupported()
const loading = ref(false)
const loadFailed = ref(false)
const panel = ref<HTMLDetailsElement>()
let loadId = 0
const busy = ref(false)
const showAddForm = ref(false)
const newName = ref('')
const newPassword = ref('')
const deleteTarget = ref<PasskeyCredentialSummary | null>(null)
const deletePassword = ref('')
const credentials = ref<PasskeyCredentialSummary[]>([])
const deleteContext = useConfirmationContext(() => ({ active: props.enabled }))
const deleteAction = useConfirmedAction(deleteContext)
watch(deleteContext, () => { closeDeleteDialog() }, { deep: true, flush: 'sync' })

// apiClient 拦截器把错误规范化为 { code, reason, message }；
// 透出后端消息（如密码错误），否则回退到通用文案。
function extractErrorMessage(error: unknown, fallback: string): string {
  const message = (error as { message?: string }).message
  return typeof message === 'string' && message.length > 0 ? message : fallback
}

async function loadCredentials(): Promise<void> {
  const id = ++loadId
  loadFailed.value = false
  if (!props.enabled) {
    loading.value = false
    credentials.value = []
    return
  }
  loading.value = true
  try {
    const result = await passkeyAPI.list()
    if (id === loadId) credentials.value = result
  } catch (error) {
    // 字符串错误码在 reason 字段（code 是数字状态码）；
    // 设置变更竞态下后端仍可能返回 PASSKEY_DISABLED，静默处理
    const reason = (error as { reason?: string }).reason
    if (id === loadId && reason !== 'PASSKEY_DISABLED') {
      loadFailed.value = true
      if (panel.value) panel.value.open = true
    }
  } finally {
    if (id === loadId) loading.value = false
  }
}

async function addPasskey(): Promise<void> {
  if (busy.value || newPassword.value.length === 0) return
  busy.value = true
  try {
    await passkeyAPI.register(newName.value.trim(), newPassword.value)
    appStore.showSuccess(t('profile.passkey.added'))
    cancelAdd()
    await loadCredentials()
  } catch (error) {
    if (!(error instanceof DOMException && error.name === 'NotAllowedError')) {
      appStore.showError(extractErrorMessage(error, t('profile.passkey.addFailed')))
    }
  } finally {
    busy.value = false
  }
}

function cancelAdd(): void {
  showAddForm.value = false
  newName.value = ''
  newPassword.value = ''
}

function renamePasskey(credential: PasskeyCredentialSummary): void {
  if (busy.value) return
  renameTarget.value = credential
  renameName.value = credential.name
}

function closeRenameDialog(): void {
  if (busy.value) return
  renameTarget.value = null
  renameName.value = ''
}

async function confirmRename(): Promise<void> {
  const credential = renameTarget.value
  const name = renameName.value.trim()
  if (busy.value || !credential || !canRename.value) return
  busy.value = true
  try {
    await passkeyAPI.rename(credential.id, name)
    credential.name = name
    renameTarget.value = null
    renameName.value = ''
    appStore.showSuccess(t('profile.passkey.renamed'))
  } catch {
    appStore.showError(t('profile.passkey.renameFailed'))
  } finally {
    busy.value = false
  }
}

function deletePasskey(credential: PasskeyCredentialSummary): void {
  if (busy.value || deleteAction.busy.value || deleteTarget.value || !deleteContext().active) return
  deleteTarget.value = { ...credential }
  deletePassword.value = ''
}

function requestDeleteClose(): void {
  if (!busy.value) closeDeleteDialog()
}

function closeDeleteDialog(): void {
  deleteTarget.value = null
  deletePassword.value = ''
}

async function confirmDelete(): Promise<void> {
  const credential = deleteTarget.value
  const password = deletePassword.value
  if (!credential || busy.value || password.length === 0) return
  await deleteAction.run(async (isCurrent) => {
    busy.value = true
    try {
      await passkeyAPI.remove(credential.id, password)
      if (!isCurrent()) return
      credentials.value = credentials.value.filter((item) => item.id !== credential.id)
      appStore.showSuccess(t('profile.passkey.deleted'))
      closeDeleteDialog()
    } catch (error) {
      // Password failures remain editable in the same live session.
      if (isCurrent()) appStore.showError(extractErrorMessage(error, t('profile.passkey.deleteFailed')))
    } finally {
      busy.value = false
    }
  })
}

function formatDate(value: string): string { return displayTimestamp(value) }

watch(
  () => props.enabled,
  () => {
    void loadCredentials()
  },
  { immediate: true }
)
</script>

<style scoped>
.passkey-list { display: grid; grid-template-columns: minmax(0, 1fr); padding: 0 16px 16px 20px; gap: 14px; }
.passkey-list li { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; column-gap: 8px; min-height: 60px; }
.passkey-actions { display: flex; grid-area: 1 / 2 / 3; }
@media (max-width: 389px) {
  .passkey-actions { grid-row: 1; }
  .passkey-date { grid-column: 1 / -1; }
}
</style>
