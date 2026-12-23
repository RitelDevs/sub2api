<script setup lang="ts">
import { useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/stores/auth'
import { useFloatingMenu } from '@/composables/useFloatingMenu'
import { focusableElements } from '@/composables/overlayLifecycle'
import Icon from '@/components/icons/Icon.vue'
import ConsoleObjectLinks from '@/components/admin/ConsoleObjectLinks.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import type { AdminUser } from '@/types'
import type { RowAction } from './userTasks'

const props = defineProps<{ user: AdminUser; changing: boolean; canReview: boolean }>()
const emit = defineEmits<{ action: [kind: RowAction]; toggleStatus: [] }>()
const auth = useAuthStore()
const { t } = useI18n()
const menuId = useId()
const { trigger, panel, open, position, toggle, onKeydown, close, closeAndFocus } = useFloatingMenu({
  width: 284, height: el => el?.scrollHeight || 560, teleported: true
})
const accountActions = [
  { kind: 'keys', icon: 'key', label: 'admin.users.apiKeys' },
  { kind: 'groups', icon: 'grid', label: 'admin.users.groups' },
  { kind: 'quota', icon: 'chartBar', label: 'admin.users.platformQuota.menuItem' }
] as const
function choose(kind: RowAction) {
  closeAndFocus()
  if (!auth.isAdmin || (kind === 'review' && !props.canReview) || (kind === 'delete' && props.user.role === 'admin')) return
  emit('action', kind)
}
function navigate(event: KeyboardEvent) {
  // The portal also contains ordinary navigation links. Keep them in the Tab order
  // and hand the two edges back to the shared trigger-relative tab handler.
  if (event.key === 'Tab' && !event.defaultPrevented) {
    const items = focusableElements(panel.value)
    const index = items.indexOf(event.target as HTMLElement)
    const next = items[index + (event.shiftKey ? -1 : 1)]
    if (next) {
      event.preventDefault()
      next.focus()
      return
    }
  }
  onKeydown(event)
}
</script>

<template>
  <div class="workspace-row-actions" role="group" :aria-label="user.email">
    <button type="button" class="workspace-icon-action" :title="t('common.edit')" :aria-label="t('common.edit')" @click.stop="emit('action', 'edit')">
      <Icon name="edit" size="sm" />
    </button>
    <button v-if="user.role !== 'admin'" type="button" class="workspace-icon-action disabled:opacity-50" :disabled="changing" :aria-busy="changing"
      :title="t(user.status === 'active' ? 'admin.users.disable' : 'admin.users.enable')" @click.stop="emit('toggleStatus')">
      <Icon :name="user.status === 'active' ? 'ban' : 'checkCircle'" size="sm" />
      <span class="sr-only">{{ t(user.status === 'active' ? 'admin.users.disable' : 'admin.users.enable') }}</span>
    </button>
    <button ref="trigger" type="button" class="action-menu-trigger workspace-icon-action" :title="t('common.more')" :aria-label="t('common.more')"
      :aria-expanded="open" :aria-controls="open ? menuId : undefined" @click.stop="toggle" @keydown="onKeydown">
      <Icon name="more" size="sm" />
    </button>
    <Teleport to="body">
      <div v-if="open" :id="menuId" ref="panel" role="group" :aria-label="user.email" :style="position" @keydown="navigate"
        class="action-menu-content dropdown overflow-y-auto overscroll-contain [overflow-wrap:anywhere]">
        <div class="px-3.5 py-2 text-sm font-semibold text-ink-muted">{{ user.email }}</div>
        <button type="button" class="dropdown-item" @click="choose('add')"><Icon name="plus" size="sm" />{{ t('admin.users.deposit') }}</button>
        <button type="button" class="dropdown-item" @click="choose('subtract')"><Icon name="arrowDown" size="sm" />{{ t('admin.users.withdraw') }}</button>
        <button type="button" class="dropdown-item" @click="choose('history')"><Icon name="dollar" size="sm" />{{ t('admin.users.balanceHistory') }}</button>
        <div class="flex items-center gap-1">
          <button type="button" class="dropdown-item min-w-0 flex-1" @click="choose('credit')"><Icon name="creditCard" size="sm" />{{ t('autoCredit.title') }}</button>
          <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.vipAutoCredit" :user-id="auth.user?.id" />
        </div>
        <div v-if="canReview" class="flex items-center gap-1">
          <button type="button" class="dropdown-item min-w-0 flex-1" @click="choose('review')"><Icon name="users" size="sm" />{{ t('teams.billing.holdReview.title') }}</button>
          <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.teamDepositReview" :user-id="auth.user?.id" />
        </div>
        <div class="my-1 rounded-[18px] bg-surface-3">
          <button v-for="item in accountActions" :key="item.kind" type="button" class="dropdown-item" @click="choose(item.kind)">
            <Icon :name="item.icon" size="sm" />{{ t(item.label) }}
          </button>
        </div>
        <ConsoleObjectLinks kind="user" :id="user.id" class="px-3.5 py-2" @navigate="close" />
        <button v-if="user.role !== 'admin'" type="button" class="dropdown-item text-[var(--ritel-danger)]" @click="choose('delete')">
          <Icon name="trash" size="sm" />{{ t('common.delete') }}
        </button>
      </div>
    </Teleport>
  </div>
</template>
