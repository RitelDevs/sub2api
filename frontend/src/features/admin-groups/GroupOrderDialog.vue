<template>
  <BaseDialog :show="true" :title="t('admin.groups.sortOrder')" :show-close-button="!saving" :close-on-escape="!saving" @close="emit('close')">
    <p class="mb-3 text-sm text-ink-muted">{{ t('admin.groups.sortOrderHint') }}</p>
    <LoadingSpinner v-if="loading" />
    <div v-else-if="failed" role="alert">
      {{ t('admin.groups.failedToLoad') }}
      <button type="button" class="btn btn-secondary" @click="load">{{ t('common.retry') }}</button>
    </div>
    <VueDraggable v-else v-model="groups" handle=".drag-handle" :disabled="saving" class="space-y-1">
      <div v-for="(group, index) in groups" :key="group.id" class="flex items-center gap-1 rounded-2xl bg-surface-2 p-2">
        <span class="drag-handle grid size-11 shrink-0 cursor-grab touch-none place-items-center"><Icon name="menu" /></span>
        <div class="min-w-0 flex-1 [overflow-wrap:anywhere]">
          {{ group.name }}
          <div class="text-sm text-ink-muted">{{ t(`admin.groups.platforms.${group.platform}`, platformLabel(group.platform)) }} #{{ group.id }}</div>
        </div>
        <button v-for="offset in offsets" :key="offset" type="button" class="btn btn-ghost btn-icon" :disabled="saving || !groups[index + offset]"
          :aria-label="`${t(offset < 0 ? 'consoleFields.moveUp' : 'consoleFields.moveDown')} ${group.name}`" @click="move(index, offset)">
          <Icon :name="offset < 0 ? 'arrowUp' : 'arrowDown'" size="sm" />
        </button>
      </div>
    </VueDraggable>
    <template #footer>
      <div class="flex flex-wrap justify-end gap-3">
        <button type="button" class="btn btn-secondary" :disabled="saving" @click="emit('close')">{{ t('common.cancel') }}</button>
        <button type="button" class="btn btn-primary" :disabled="saving || !groups.length" @click="save">{{ t(saving ? 'common.saving' : 'common.save') }}</button>
      </div>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { onScopeDispose, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { VueDraggable } from 'vue-draggable-plus'
import { adminAPI } from '@/api/admin'
import type { AdminGroup } from '@/types'
import { useAppStore } from '@/stores/app'
import { platformLabel } from '@/utils/platformColors'
import { extractApiErrorMessage } from '@/utils/apiError'
import BaseDialog from '@/components/common/BaseDialog.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import Icon from '@/components/icons/Icon.vue'

const emit = defineEmits<{ close: [], saved: [] }>()
const { t } = useI18n()
const app = useAppStore()
const groups = ref<AdminGroup[]>([])
const loading = ref(false)
const failed = ref(false)
const saving = ref(false)
const offsets = [-1, 1]
const controller = new AbortController()
onScopeDispose(() => controller.abort())
async function load() {
  loading.value = true
  failed.value = false
  try {
    const rows = await adminAPI.groups.getAll(undefined, controller.signal)
    groups.value = [...rows].sort((a, b) => a.sort_order - b.sort_order)
  } catch {
    failed.value = true
  } finally {
    loading.value = false
  }
}
void load()
function move(index: number, offset: number) {
  const [row] = groups.value.splice(index, 1)
  groups.value.splice(index + offset, 0, row)
}
async function save() {
  if (saving.value || !groups.value.length) return
  saving.value = true
  try {
    await adminAPI.groups.updateSortOrder(groups.value.map(({ id }, index) => ({ id, sort_order: index * 10 })))
    if (controller.signal.aborted) return
    app.showSuccess(t('admin.groups.sortOrderUpdated'))
    emit('saved')
  } catch (error) {
    if (!controller.signal.aborted) app.showError(extractApiErrorMessage(error, t('admin.groups.failedToUpdateSortOrder')))
  } finally {
    saving.value = false
  }
}
</script>
