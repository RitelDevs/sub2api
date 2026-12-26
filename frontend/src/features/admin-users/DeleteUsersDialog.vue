<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { adminAPI } from '@/api/admin'
import { useConfirmedAction } from '@/composables/useConfirmation'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import { extractApiErrorMessage } from '@/utils/apiError'
import type { AdminUser } from '@/types'

const props = defineProps<{ ids: number[]; users: AdminUser[]; single?: AdminUser }>()
const emit = defineEmits<{ close: []; deleted: [ids: number[]] }>()
const { t } = useI18n()
const app = useAppStore()
const auth = useAuthStore()
const eligible = computed(() => new Set(props.users.filter(user => user.role !== 'admin').map(user => user.id)))
const { busy, run } = useConfirmedAction(() => ({ active: auth.isAdmin, identity: props.ids }))

function confirm() {
  return run(async current => {
    const deleted: number[] = []
    for (const id of props.ids) {
      if (!current()) return
      if (!eligible.value.has(id)) continue
      try {
        await adminAPI.users.delete(id)
        deleted.push(id)
      } catch (error) {
        if (props.single && current()) {
          app.showError(extractApiErrorMessage(error, t('admin.users.failedToDelete')))
          return
        }
      }
    }
    if (!current()) return
    if (props.single) {
      if (deleted.length) app.showSuccess(t('common.success'))
      else app.showError(t('admin.users.failedToDelete'))
    } else {
      if (deleted.length) app.showSuccess(t('admin.users.bulkDelete.success', { count: deleted.length }))
      const failed = props.ids.length - deleted.length
      if (failed) app.showError(t('admin.users.bulkDelete.failed', { count: failed }))
    }
    emit('deleted', deleted)
    emit('close')
  })
}
</script>

<template>
  <ConfirmDialog :show="true" danger :busy="busy" :confirm-text="t('common.delete')"
    :title="t(single ? 'admin.users.deleteUser' : 'admin.users.bulkDelete.title')"
    :message="single ? t('admin.users.deleteConfirm', { email: single.email }) : t('admin.users.bulkDelete.confirm', { count: ids.length })"
    @confirm="confirm" @cancel="!busy && emit('close')" />
</template>
