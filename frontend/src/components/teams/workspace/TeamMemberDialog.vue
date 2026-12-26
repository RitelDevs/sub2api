<template>
  <TeamFormDialog :form-id="member ? 'edit-team-member-form' : 'create-team-invite-form'"
    :title="member ? t('teams.members.editDialogTitle', { name: member.username || `#${member.user_id}` }) : t('teams.invitations.createDialogTitle')"
    :description="t('teams.workspace.targetTeam', { name: team.name, id: team.id })"
    :placement="member ? 'right' : 'center'" :width="member ? 'narrow' : 'normal'" :busy="busy"
    :submit-label="t(member ? 'common.save' : 'teams.invitations.submit')"
    :submit-test="member ? undefined : 'submit-create-invite-btn'" @submit="save" @close="emit('close')">
    <template v-if="!member">
      <SegmentedControl v-model="type" test-id-prefix="invite-type" :label="t('teams.invitations.typeLabel')"
        :options="[{ value: 'direct', label: t('teams.inviteTypes.direct') }, { value: 'link', label: t('teams.inviteTypes.link') }]" />
      <template v-if="type === 'direct'">
        <UFormField :label="t('teams.invitations.emailLabel')" required>
          <UInput v-model.trim="email" type="email" required :placeholder="t('teams.invitations.emailPlaceholder')" data-testid="invite-email-input" />
        </UFormField>
        <SwitchField v-model="sendEmail" data-testid="invite-send-email" :label="t('teams.invitations.sendEmail')" :hint="t('teams.invitations.directHint')" />
      </template>
      <p v-else class="text-sm text-ink-muted">{{ t('teams.invitations.linkHint') }}</p>
    </template>
    <div class="grid items-end gap-4" :class="{ 'sm:grid-cols-2': canAssign || type === 'link' }">
      <template v-if="!member">
        <UFormField :label="t('teams.invitations.expiresHoursLabel')">
          <UInput v-model.number="hours" type="number" min="1" max="720" step="1" />
        </UFormField>
        <UFormField v-if="type === 'link'" :label="t('teams.invitations.maxUsesLabel')">
          <UInput v-model.number="uses" type="number" min="1" max="1000" step="1" />
        </UFormField>
      </template>
      <UFormField v-if="canAssign" :label="t(member ? 'teams.members.roleLabel' : 'teams.invitations.roleLabel')">
        <select v-model="form.role" class="input">
          <option v-for="value in ['member', 'admin']" :key="value" :value="value">{{ t(`teams.roles.${value}`) }}</option>
        </select>
      </UFormField>
      <UFormField v-if="member" :label="t('teams.members.statusLabel')">
        <select v-model="form.status" class="input">
          <option v-for="value in ['active', 'suspended']" :key="value" :value="value">{{ t(`teams.memberStatus.${value}`) }}</option>
        </select>
      </UFormField>
    </div>
    <details :open="!!member" class="rounded-[22px] bg-surface-2 p-5 [&[open]]:space-y-4">
      <summary class="font-semibold">{{ t(member ? 'teams.members.columns.quota' : 'teams.invitations.policy') }}</summary>
      <TeamPolicyFields v-model:quota="form.quota_limit" v-model:period="form.quota_period" v-model:selected="form.allowed_group_ids"
        :groups="groups" :editing="!!member" :was-restricted="!!member?.allowed_group_ids?.length" />
    </details>
  </TeamFormDialog>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/stores/auth'
import { useAppStore } from '@/stores/app'
import { teamsAPI } from '@/api/teams'
import type { Group } from '@/types'
import type { TeamDetail, TeamMember, TeamInviteType } from '@/types/teams'
import { defaultTeamPolicy, memberChanges, validQuota, type TeamPolicyForm } from '@/utils/teamPolicy'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import UFormField from '../FormField.vue'
import UInput from '../Input.vue'
import SwitchField from '@/components/common/SwitchField.vue'
import TeamPolicyFields from '../TeamPolicyFields.vue'
import TeamFormDialog from './TeamFormDialog.vue'
import { useTeamAction } from './useTeamAction'
import type { Receive } from './useTeamReceipts'
import { workspaceAccess } from './workspaceAccess'

const props = defineProps<{ team: TeamDetail; member?: TeamMember; groups: Group[]; receive: Receive }>()
const emit = defineEmits<{ close: []; saved: []; invited: [] }>()
const { t } = useI18n()
const auth = useAuthStore()
const app = useAppStore()
const { submit, busy } = useTeamAction()
const access = computed(() => workspaceAccess(props.team))
const actor = computed(() => auth.user?.id ?? 0)
const type = ref<TeamInviteType>('direct')
const email = ref('')
const sendEmail = ref(false)
const hours = ref<number | string>(168)
const uses = ref<number | string>(5)
const canAssign = computed(() => props.member ? access.value.member(actor.value, props.member, 'edit_role') : access.value.owner && type.value === 'direct')
const form = reactive<TeamPolicyForm & { role: 'member' | 'admin'; status: 'active' | 'suspended' }>({
  ...defaultTeamPolicy(), role: 'member', status: 'active',
})
if (props.member) {
  const m = props.member
  form.role = m.role === 'admin' ? 'admin' : 'member'
  form.status = m.status === 'suspended' ? 'suspended' : 'active'
  form.quota_limit = m.quota_limit ?? 0
  form.quota_period = m.quota_period || 'lifetime'
  form.allowed_group_ids = [...(m.allowed_group_ids ?? [])]
}

async function save() {
  const { member, team, receive } = props
  if (member) {
    if (!access.value.member(actor.value, member, 'edit')) return
    const changes = memberChanges(member, form, canAssign.value)
    if (!changes) return app.showError(t('teams.members.invalidQuota'))
    if (!Object.keys(changes).length) return emit('close')
    const done = await submit(() => teamsAPI.updateMember(team.id, member.user_id, changes), 'teams.members.updated', 'teams.members.updateFailed')
    if (done) emit('saved')
    return
  }
  if (!access.value.invite) return
  if (!validQuota(form.quota_limit)) return app.showError(t('teams.members.invalidQuota'))
  const inviteType = type.value
  const direct = inviteType === 'direct'
  const role = canAssign.value ? form.role : 'member'
  const done = await submit(async () => {
    const result = await teamsAPI.createInvitation(team.id, {
      role, invite_type: inviteType, send_email: direct && sendEmail.value,
      invitee_email: direct ? email.value.trim() : undefined,
      expires_in_hours: Number(hours.value) || undefined, max_uses: direct ? undefined : Number(uses.value) || undefined,
      quota_limit: Number(form.quota_limit), quota_period: form.quota_period, allowed_group_ids: [...form.allowed_group_ids],
    })
    if (result.token) receive({ kind: 'invite', token: result.token, role, type: inviteType, delivery: result.invitation?.delivery_status || 'not_requested' })
  }, 'teams.invitations.createdSuccess', 'teams.invitations.createFailed')
  if (done) emit('invited')
}
</script>
