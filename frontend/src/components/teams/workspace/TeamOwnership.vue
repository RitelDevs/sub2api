<template>
  <details class="card card-body" :open="!access.manager" data-testid="team-danger-zone">
    <summary class="min-h-11 font-semibold">{{ t('teams.settings.dangerTitle') }}</summary>
    <div class="segmented mt-3">
      <div v-for="action in actions" :key="action" class="segmented-row flex-wrap">
        <div class="min-w-0 flex-1 basis-56">
          <p class="font-semibold">{{ t(`teams.settings.${action}Title`) }}</p>
          <p class="text-sm text-muted">{{ t(`teams.settings.${action}Description`) }}</p>
        </div>
        <UButton :color="action === 'transfer' ? 'warning' : 'error'" :label="t(`teams.settings.${action}Action`)"
          :disabled="!access[action] || (action === 'transfer' && !candidates.length) || busy"
          :data-testid="testIds[action]" @click="action === 'leave' ? leave() : mode = action" />
      </div>
    </div>
    <TeamLoadError v-if="access.transfer && roster.error" :message="roster.error" @retry="roster.load" />
  </details>
  <ConfirmationPrompt :confirmation="confirmation" />
  <TeamFormDialog v-if="mode" :form-id="`team-${mode}-form`" :title="t(`teams.settings.${mode}Title`)" width="narrow"
    :description="t('teams.workspace.targetTeam', { name: team.name, id: team.id })" :busy="busy" :disabled="!ready"
    :submit-label="t(`teams.settings.${mode}Action`)" :color="mode === 'transfer' ? 'warning' : 'error'"
    :submit-test="mode === 'dissolve' ? 'confirm-dissolve-team-btn' : undefined" @close="close" @submit="save">
    <TeamWalletCheck v-model="preview" :team-id="team.id" :action="mode" />
    <UFormField v-if="mode === 'transfer'" :label="t('teams.settings.targetOwnerLabel')" required>
      <Select v-model="target" :options="candidates" :aria-label="t('teams.settings.targetOwnerLabel')" searchable />
    </UFormField>
    <UAlert v-else color="error" icon="i-lucide-triangle-alert" :title="t('teams.settings.dissolveWarning')" />
    <TeamVerification ref="verification" :factors="factors" :busy="busy" />
  </TeamFormDialog>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/stores/auth'
import { useTeamsStore } from '@/stores/teams'
import { teamsAPI } from '@/api/teams'
import type { ApiKeyVerificationFactors } from '@/api/teamKeyVerification'
import type { TeamDetail, TeamWalletPreview } from '@/types/teams'
import { formatTeamRole } from '@/utils/teamFormat'
import { invalidateViewCache } from '@/utils/viewCache'
import ConfirmationPrompt from '@/components/common/ConfirmationPrompt.vue'
import Select from '@/components/common/Select.vue'
import UFormField from '../FormField.vue'
import UButton from '../Button.vue'
import UAlert from '../Alert.vue'
import TeamLoadError from '../TeamLoadError.vue'
import TeamWalletCheck from '../TeamWalletCheck.vue'
import TeamFormDialog from './TeamFormDialog.vue'
import TeamVerification from './TeamVerification.vue'
import { useTeamAction, useTeamConfirmation } from './useTeamAction'
import { workspaceAccess } from './workspaceAccess'
import type { Roster } from './useWorkspacePanels'

const props = defineProps<{ team: TeamDetail; roster: Roster; factors: ApiKeyVerificationFactors | null }>()
const emit = defineEmits<{ changed: []; left: [] }>()
const { t, te } = useI18n()
const auth = useAuthStore()
const teams = useTeamsStore()
const { busy, submit } = useTeamAction()
const { confirmation, confirm } = useTeamConfirmation()
const testIds = { transfer: 'open-transfer-ownership-btn', dissolve: 'open-dissolve-team-btn', leave: 'leave-team-btn' }
const access = computed(() => workspaceAccess(props.team))
const actions = computed(() => access.value.owner ? ['transfer', 'dissolve'] as const : ['leave'] as const)
const mode = ref<'transfer' | 'dissolve' | null>(null)
const target = ref<number | null>(null)
const preview = ref<TeamWalletPreview | null>(null)
const verification = ref<InstanceType<typeof TeamVerification>>()
const candidates = computed(() => props.roster.data
  .filter(m => m.status === 'active' && m.user_id !== auth.user?.id && m.role !== 'owner')
  .map(m => ({ value: m.user_id, label: `${m.username || m.email || `#${m.user_id}`} (${formatTeamRole(t, m.role, te)})` })))
const ready = computed(() => mode.value === 'transfer'
  ? access.value.transfer && !!preview.value?.can_transfer && candidates.value.some(c => c.value === target.value)
  : access.value.dissolve && !!preview.value?.can_dissolve)
function close() {
  mode.value = target.value = preview.value = null
}
function refreshTeams() {
  invalidateViewCache('user:teams')
  void teams.fetchMyTeams(true).catch(() => {})
}
async function leave() {
  if (!access.value.leave) return
  const done = await confirm({ title: t('teams.settings.leaveTitle'), message: t('teams.settings.leaveConfirmMessage'),
    confirmText: t('teams.settings.leaveAction') }, () => teamsAPI.leaveTeam(props.team.id),
    'teams.settings.leftSuccess', 'teams.settings.leaveFailed')
  if (done) {
    refreshTeams()
    emit('left')
  }
}
async function save() {
  const action = mode.value
  if (!action || !ready.value || busy.value) return
  const credentials = verification.value?.read()
  if (!credentials) return
  const done = await submit(async () => {
    if (action === 'transfer' && target.value) {
      await teamsAPI.transferOwnership(props.team.id, { target_user_id: target.value, ...credentials })
    } else if (action === 'dissolve') {
      await teamsAPI.dissolveTeam(props.team.id, credentials)
      invalidateViewCache('user:billing')
      invalidateViewCache('user:dashboard')
      void auth.refreshUser().catch(() => {})
    }
    refreshTeams()
  }, action === 'transfer' ? 'teams.settings.transferSuccess' : 'teams.settings.dissolvedSuccess', `teams.settings.${action}Failed`)
  if (!done) return verification.value?.reset()
  close()
  if (action === 'transfer') {
    void props.roster.load()
    emit('changed')
  } else emit('left')
}
</script>
