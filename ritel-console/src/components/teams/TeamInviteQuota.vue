<template>
  <span>{{ (invitation.quota_limit ?? 0) > 0 ? formatTeamUsd(invitation.quota_limit) : t('teams.common.unlimited') }} · {{ t(`teams.members.${invitation.quota_period || 'lifetime'}`) }}<template v-if="invitation.allowed_group_ids?.length"> · {{ t('teams.invitations.groupCount', { count: invitation.allowed_group_ids.length }) }}</template></span>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { TeamInvitation } from '@/types/teams'
import { formatTeamUsd } from '@/utils/teamFormat'

defineProps<{ invitation: Pick<TeamInvitation, 'quota_limit' | 'quota_period' | 'allowed_group_ids'> }>()
const { t } = useI18n()
</script>
