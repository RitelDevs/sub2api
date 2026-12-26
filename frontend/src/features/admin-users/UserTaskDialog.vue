<script setup lang="ts">
import { computed, ref } from 'vue'
import DialogLoadError from '@/components/common/DialogLoadError.vue'
import { useTaskDialogs } from '@/composables/useTaskDialogs'
import UserBalanceModal from '@/components/admin/user/UserBalanceModal.vue'
import DeleteUsersDialog from './DeleteUsersDialog.vue'
import type { AdminUser, AdminGroup } from '@/types'
import type { UserTask } from './userTasks'

const props = defineProps<{ task: UserTask; users: AdminUser[]; groups: AdminGroup[] }>()
const emit = defineEmits<{
  close: []; refresh: []; attributesChanged: []; limitsChanged: [ids: number[]]
  balanceChanged: [user: AdminUser]; deleted: [ids: number[]]
}>()
// Legacy editors initialize on the first false → true transition after mount.
const { lazy, ready, retry } = useTaskDialogs()
const UserCreateModal = lazy(() => import('@/components/admin/user/UserCreateModal.vue'))
const UserEditModal = lazy(() => import('@/components/admin/user/UserEditModal.vue'))
const BulkEditUserModal = lazy(() => import('@/components/admin/user/BulkEditUserModal.vue'))
const UserPlatformQuotaModal = lazy(() => import('@/components/admin/user/UserPlatformQuotaModal.vue'))
const UserApiKeysModal = lazy(() => import('@/components/admin/user/UserApiKeysModal.vue'))
const UserAllowedGroupsModal = lazy(() => import('@/components/admin/user/UserAllowedGroupsModal.vue'))
const UserAutoCreditModal = lazy(() => import('@/components/admin/user/UserAutoCreditModal.vue'))
const UserBalanceHistoryModal = lazy(() => import('@/components/admin/user/UserBalanceHistoryModal.vue'))
const TeamDepositReviewModal = lazy(() => import('@/components/admin/user/TeamDepositReviewModal.vue'))
const GroupReplaceModal = lazy(() => import('@/components/admin/user/GroupReplaceModal.vue'))
const UserAttributesConfigModal = lazy(() => import('@/components/user/UserAttributesConfigModal.vue'))
const nestedOperation = ref<'add' | 'subtract' | null>(null)
const historyVersion = ref(0)
const historyUser = computed(() => {
  if (props.task.kind !== 'history') return null
  const original = props.task.user
  return props.users.find(row => row.id === original.id) ?? original
})
function close() { emit('close') }
function balanceChanged(user: AdminUser) {
  emit('balanceChanged', user)
  historyVersion.value++
}
</script>

<template>
  <UserCreateModal v-if="task.kind === 'create'" :show="ready" @vue:mounted="ready = true" @close="close" @success="emit('refresh')" />
  <UserAttributesConfigModal v-else-if="task.kind === 'attributes'" :show="ready" @vue:mounted="ready = true" @close="close(); emit('attributesChanged')" />
  <BulkEditUserModal v-else-if="task.kind === 'limits'" :show="true" :selected-ids="task.ids" @close="close" @success="emit('limitsChanged', task.ids); close()" />
  <DeleteUsersDialog v-else-if="task.kind === 'bulkDelete' || task.kind === 'delete'" :users="users"
    :ids="'ids' in task ? task.ids : [task.user.id]" :single="task.kind === 'delete' ? task.user : undefined"
    @close="close" @deleted="emit('deleted', $event)" />
  <UserEditModal v-else-if="task.kind === 'edit'" :show="true" :user="task.user" @close="close" @success="emit('refresh')" />
  <UserPlatformQuotaModal v-else-if="task.kind === 'quota'" :show="ready" @vue:mounted="ready = true" :user="task.user" @close="close" @success="emit('refresh')" />
  <UserApiKeysModal v-else-if="task.kind === 'keys'" :show="ready" @vue:mounted="ready = true" :user="task.user" @close="close" />
  <UserAllowedGroupsModal v-else-if="task.kind === 'groups'" :show="ready" @vue:mounted="ready = true" :user="task.user" @close="close" @success="emit('refresh')" />
  <GroupReplaceModal v-else-if="task.kind === 'replace'" :show="true" :user="task.user" :old-group="task.group" :all-groups="groups" @close="close" @success="emit('refresh')" />
  <TeamDepositReviewModal v-else-if="task.kind === 'review'" :user="task.user" @close="close" />
  <UserAutoCreditModal v-else-if="task.kind === 'credit'" :show="true" :user="task.user" @close="close" @success="emit('refresh')" />
  <UserBalanceModal v-else-if="task.kind === 'add' || task.kind === 'subtract'" :show="true" :user="task.user" :operation="task.kind"
    @close="close" @success="balanceChanged" />
  <template v-else-if="task.kind === 'history' && historyUser">
    <UserBalanceHistoryModal :key="historyVersion" :show="true" :user="historyUser" @close="close"
      @deposit="nestedOperation = 'add'" @withdraw="nestedOperation = 'subtract'" />
    <UserBalanceModal v-if="nestedOperation" :show="true" :user="historyUser" :operation="nestedOperation"
      @close="nestedOperation = null" @success="balanceChanged" />
  </template>
  <DialogLoadError v-if="retry" @retry="retry" @close="emit('close')" />
</template>
