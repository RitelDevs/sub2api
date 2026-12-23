<template>
  <details class="rounded-[18px] bg-surface-2 p-4">
    <summary class="font-medium">{{ t('admin.riskControl.flaggedHashCount', { count: formatNumber(count) }) }}</summary>
    <p class="input-hint">{{ t('admin.riskControl.flaggedHashHint') }}</p>
    <div class="mt-4 flex flex-wrap items-end gap-2">
      <label class="min-w-0 flex-1 basis-64">
        <span class="input-label">{{ t('admin.riskControl.flaggedHashPlaceholder') }}</span>
        <input v-model.trim="hash" class="input font-mono" :disabled="busy" />
      </label>
      <button type="button" class="btn btn-secondary" :disabled="busy || !valid" @click="remove">
        {{ t('admin.riskControl.deleteFlaggedHash') }}
      </button>
      <button type="button" class="btn btn-secondary text-[var(--ritel-rose-deep)]" :disabled="busy || !count" @click="clear">
        {{ t('admin.riskControl.clearFlaggedHashes') }}
      </button>
    </div>
  </details>
  <ConfirmationPrompt :confirmation="confirmation" />
</template>

<script setup lang="ts">
import { computed, onScopeDispose, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import ConfirmationPrompt from '@/components/common/ConfirmationPrompt.vue'
import { useConfirmation } from '@/composables/useConfirmation'
import { useAppStore } from '@/stores/app'
import { extractApiErrorMessage } from '@/utils/apiError'
import type { RefreshStatus } from './types'
import { formatNumber } from './riskControlPresentation'

const props = defineProps<{ count: number; refreshStatus: RefreshStatus }>()
const { t } = useI18n()
const app = useAppStore()
const confirmation = useConfirmation()
const hash = ref('')
const valid = computed(() => /^[a-fA-F0-9]{64}$/.test(hash.value))
const busy = ref(false)
let disposed = false
onScopeDispose(() => { disposed = true })

async function mutate(action: () => Promise<string>, fallback: string, isCurrent = () => !disposed) {
  if (busy.value) return
  busy.value = true
  try {
    const message = await action()
    if (!isCurrent()) return
    await props.refreshStatus(true, isCurrent)
    if (isCurrent()) app.showSuccess(message)
  } catch (error) {
    if (isCurrent()) app.showError(extractApiErrorMessage(error, t(fallback)))
  } finally {
    busy.value = false
  }
}

function remove() {
  if (!valid.value) return
  return mutate(async () => {
    const result = await adminAPI.riskControl.deleteFlaggedHash(hash.value)
    hash.value = ''
    return t(result.deleted ? 'admin.riskControl.flaggedHashDeleted' : 'admin.riskControl.flaggedHashNotFound')
  }, 'admin.riskControl.flaggedHashDeleteFailed')
}

function clear() {
  if (!props.count || busy.value) return
  return confirmation.run({
    title: t('common.clear'), message: t('admin.riskControl.clearFlaggedHashesConfirm'), confirmText: t('common.clear'), danger: true,
  }, isCurrent => mutate(async () => {
    const result = await adminAPI.riskControl.clearFlaggedHashes()
    return t('admin.riskControl.flaggedHashesCleared', { count: result.deleted })
  }, 'admin.riskControl.flaggedHashesClearFailed', isCurrent))
}
</script>
