<template>
  <details v-if="error || data.total" class="min-w-0 rounded-[22px] bg-surface-2 px-5 py-3 [&[open]]:space-y-3" :open="!!error" data-testid="team-invitations-panel">
    <summary class="font-semibold">{{ t('teams.invitations.title') }} · {{ data.total }}</summary>
    <TeamLoadError v-if="error" :message="error" @retry="refresh" />
    <DataTable v-else :columns="invitationColumns" :data="data.items" :loading="loading" :sticky-actions-column="false" row-key="id">
      <template #cell-invite_type="{ row }">
        <UBadge color="neutral" size="xs">
          {{ t(`teams.inviteTypes.${row.invite_type}`) }}
        </UBadge>
      </template>

      <template #cell-target="{ row }">
        <span class="font-semibold break-all">
          {{ row.invitee_email || `${row.token_prefix}...` }}
        </span>
        <div class="mt-1 text-sm text-muted">
          {{ (row.quota_limit ?? 0) > 0 ? formatTeamUsd(row.quota_limit) : t('teams.common.unlimited') }} · {{ t(`teams.members.${row.quota_period || 'lifetime'}`) }}
          <template v-if="row.allowed_group_ids?.length"> · {{ t('teams.invitations.groupCount', { count: row.allowed_group_ids.length }) }}</template>
        </div>
        <p v-if="row.invite_type === 'direct'" class="max-w-60 whitespace-normal text-sm text-muted">
          {{ t(`teams.invitations.${row.delivery_status || 'not_requested'}`) }}
        </p>
      </template>

      <template #cell-role="{ row }">
        <UBadge :color="teamRoleColor(row.role)" size="xs">
          {{ formatTeamRole(t, row.role, te) }}
        </UBadge>
      </template>

      <template #cell-uses="{ row }">
        <span class="tabular-nums">{{ row.used_count }} / {{ row.max_uses }}</span>
      </template>

      <template #cell-status="{ row }">
        <UBadge :color="teamInviteStatusColor(row.status)" size="xs">
          {{ t(`teams.inviteStatus.${row.status}`) }}
        </UBadge>
      </template>

      <template #cell-expires_at="{ row }">
        <span class="tabular-nums text-muted">{{ formatTeamDateTime(row.expires_at) }}</span>
      </template>

      <template #cell-actions="{ row }">
        <div class="flex items-center justify-end gap-1">
          <UButton
            v-if="access.revoke(row)"
            color="error"
            variant="ghost"
            size="xs"
            icon="i-lucide-ban"
            :label="t('teams.invitations.revoke')"
            :data-testid="`revoke-invite-${row.id}`"
            @click="revoke(row)"
          />
          <span v-else class="text-sm text-muted">—</span>
        </div>
      </template>

      <template #empty>
        <EmptyState icon="mail" :title="t('teams.invitations.empty')">
        </EmptyState>
      </template>
    </DataTable>
    <Pagination v-if="data.total > pagination.pageSize" v-bind="pagination" @update:page="goTo" @update:page-size="resize" />
    <ConfirmationPrompt :confirmation="confirmation" />
  </details>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { teamsAPI } from '@/api/teams'
import type { TeamDetail, TeamInvitation } from '@/types/teams'
import { formatTeamRole, formatTeamDateTime, formatTeamUsd, teamInviteStatusColor, teamRoleColor } from '@/utils/teamFormat'
import ConfirmationPrompt from '@/components/common/ConfirmationPrompt.vue'
import DataTable from '@/components/common/DataTable.vue'
import Pagination from '@/components/common/Pagination.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import type { Column } from '@/components/common/types'
import UBadge from '../Badge.vue'
import UButton from '../Button.vue'
import TeamLoadError from '../TeamLoadError.vue'
import { useTeamPage } from './useTeamWorkspaceResource'
import { useTeamConfirmation } from './useTeamAction'
import { workspaceAccess } from './workspaceAccess'

const props = defineProps<{ team: TeamDetail; active: boolean }>()
const { t, te } = useI18n()
const access = computed(() => workspaceAccess(props.team))
const { confirmation, confirm } = useTeamConfirmation()
const { data, pagination, loading, error, refresh, goTo, resize } = useTeamPage(
  () => props.team.id, () => props.active && access.value.manager,
  (id, params) => teamsAPI.listTeamInvitations(id, params), 'teams.invitations.loadFailed', 10,
)
const invitationColumns = computed<Column[]>(() => [
  { key: 'invite_type', label: t('teams.invitations.columns.type') },
  { key: 'target', label: t('teams.invitations.columns.target') },
  { key: 'role', primary: false, label: t('teams.invitations.columns.role') },
  { key: 'uses', label: t('teams.invitations.columns.uses') },
  { key: 'status', label: t('common.status') },
  { key: 'expires_at', primary: false, label: t('teams.invitations.columns.expiresAt') },
  { key: 'actions', label: t('common.actions'), class: 'text-right' },
])

async function revoke(invite: TeamInvitation) {
  if (!access.value.revoke(invite)) return
  const done = await confirm({ title: t('teams.invitations.revokeConfirmTitle'), message: t('teams.invitations.revokeConfirmMessage'),
    confirmText: t('teams.invitations.revoke') }, () => teamsAPI.revokeInvitation(props.team.id, invite.id),
    'teams.invitations.revoked', 'teams.invitations.revokeFailed')
  if (done) await refresh()
}
defineExpose({ refresh })
</script>
