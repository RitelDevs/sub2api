<script setup lang="ts">
import { computed, ref, shallowRef, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import type { BulkAssignSubscriptionResult } from '@/api/admin/subscriptions'
import BaseDialog from '@/components/common/BaseDialog.vue'
import GroupBadge from '@/components/common/GroupBadge.vue'
import GroupOptionItem from '@/components/common/GroupOptionItem.vue'
import Select from '@/components/common/Select.vue'
import Icon from '@/components/icons/Icon.vue'
import { useConfirmedAction } from '@/composables/useConfirmation'
import { useAppStore } from '@/stores/app'
import type { Group } from '@/types'
import { extractApiErrorMessage } from '@/utils/apiError'
import SubscriptionUserSearch from './SubscriptionUserSearch.vue'
import { assignmentRequest, MAX_DAYS, MAX_TARGETS, type SubscriptionUser } from './subscriptions'

const props = defineProps<{ groups: Group[] }>()
const emit = defineEmits<{ close: []; assigned: [] }>()
const { t } = useI18n()
const app = useAppStore()
const scope = useId()
const batch = ref(false)
const users = shallowRef<SubscriptionUser[]>([])
const groupId = ref<number | null>(null)
const days = ref<number | ''>(30)
const result = shallowRef<BulkAssignSubscriptionResult | null>(null)
const { busy, run } = useConfirmedAction()

const options = computed(() => props.groups
  .filter(group => group.subscription_type === 'subscription' && group.status === 'active')
  .map(group => ({
    value: group.id, label: group.name, description: group.description,
    badge: { name: group.name, platform: group.platform, subscriptionType: group.subscription_type, rateMultiplier: group.rate_multiplier }
  })))
type GroupOption = typeof options.value[number]
const summary = computed(() => result.value ? t('admin.subscriptions.batchAssign.result', {
  success: result.value.success_count, failed: result.value.failed_count
}) : '')

function select(user: SubscriptionUser | null) {
  if (busy.value) return
  if (!batch.value) users.value = user ? [user] : []
  else if (user && users.value.length < MAX_TARGETS && !users.value.some(item => item.id === user.id)) {
    users.value = [...users.value, user]
  }
}

function submit() {
  const { error, request } = assignmentRequest(users.value, batch.value, groupId.value, days.value)
  if (error) return app.showError(t(`admin.subscriptions.${error}`))
  return run(async isCurrent => {
    try {
      if ('user_ids' in request) {
        const outcome = await adminAPI.subscriptions.bulkAssign(request)
        if (!isCurrent()) return
        result.value = outcome
        const assigned = new Set(outcome.subscriptions.map(item => item.user_id))
        users.value = users.value.filter(user => !assigned.has(user.id))
        if (!outcome.success_count) return
        app.showSuccess(summary.value)
      } else {
        await adminAPI.subscriptions.assign(request)
        if (!isCurrent()) return
        app.showSuccess(t('admin.subscriptions.subscriptionAssigned'))
        emit('close')
      }
      emit('assigned')
    } catch (error) {
      if (isCurrent()) app.showError(extractApiErrorMessage(error, t('admin.subscriptions.failedToAssign')))
    }
  })
}
</script>

<template>
  <BaseDialog :show="true" :title="t('admin.subscriptions.assignSubscription')" :show-close-button="!busy" :close-on-escape="!busy" @close="!busy && emit('close')">
    <form id="assign-subscription-form" class="space-y-5" @submit.prevent="submit">
      <div>
        <div class="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <label :for="`${scope}-user`" class="font-semibold">{{ t('admin.subscriptions.form.user') }}</label>
          <label class="flex min-h-11 items-center gap-2" :title="t('admin.subscriptions.batchAssign.hint')">
            <input v-model="batch" type="checkbox" :disabled="busy" @change="users = []; result = null" />
            {{ t('admin.subscriptions.batchAssign.enable') }}
          </label>
        </div>
        <SubscriptionUserSearch
          :id="`${scope}-user`" :key="String(batch)" purpose="assign" data-assign-user-search
          :selected="batch ? null : users[0]" :excluded="batch ? users : undefined"
          :disabled="busy || users.length >= MAX_TARGETS" @select="select"
        />
        <div v-if="batch && users.length" class="mt-3" data-test="assign-users">
          <p class="mb-2 text-sm text-ink-muted">{{ t('admin.subscriptions.batchAssign.selected', { count: users.length }) }}</p>
          <ul class="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
            <li v-for="user in users" :key="user.id" class="badge badge-info max-w-full !pr-1">
              <span class="min-w-0 truncate">{{ user.email }}</span>
              <button type="button" class="grid h-11 w-11 shrink-0 place-items-center rounded-full" :disabled="busy"
                :aria-label="t('admin.subscriptions.batchAssign.removeUser', { email: user.email })" @click="users = users.filter(item => item.id !== user.id)">
                <Icon name="x" size="xs" />
              </button>
            </li>
          </ul>
        </div>
      </div>
      <div>
        <label :for="`${scope}-group`" class="input-label">{{ t('admin.subscriptions.form.group') }}</label>
        <Select :id="`${scope}-group`" v-model="groupId" :aria-label="t('admin.subscriptions.form.group')" :disabled="busy"
          :options="options" :placeholder="t('admin.subscriptions.selectGroup')">
          <template #selected="{ option }">
            <GroupBadge v-if="option" v-bind="(option as GroupOption).badge" />
            <span v-else class="text-ink-muted">{{ t('admin.subscriptions.selectGroup') }}</span>
          </template>
          <template #option="{ option, selected }">
            <GroupOptionItem v-bind="option.badge" :description="option.description" :selected="selected" />
          </template>
        </Select>
      </div>
      <div>
        <label :for="`${scope}-days`" class="input-label">{{ t('admin.subscriptions.form.validityDays') }}</label>
        <input :id="`${scope}-days`" v-model.number="days" type="number" min="1" :max="MAX_DAYS" step="1" :disabled="busy" class="input" />
      </div>
      <div v-if="result" class="space-y-2 rounded-[22px] bg-surface-2 px-5 py-4" role="status" data-test="batch-assign-result">
        <p class="font-semibold">{{ summary }}</p>
        <ul v-if="result.errors.length" class="max-h-40 space-y-1 overflow-y-auto text-sm text-[var(--ritel-danger)] [overflow-wrap:anywhere]">
          <li v-for="(error, index) in result.errors" :key="index">{{ error }}</li>
        </ul>
        <p v-if="result.failed_count" class="text-sm">{{ t('admin.subscriptions.batchAssign.retryHint') }}</p>
      </div>
    </form>
    <template #footer>
      <button type="button" class="btn btn-secondary" :disabled="busy" @click="emit('close')">{{ t(result ? 'common.close' : 'common.cancel') }}</button>
      <button type="submit" form="assign-subscription-form" class="btn btn-primary" :disabled="busy || (batch && !users.length)">
        {{ t(busy ? 'admin.subscriptions.assigning' : 'admin.subscriptions.assign') }}
      </button>
    </template>
  </BaseDialog>
</template>
