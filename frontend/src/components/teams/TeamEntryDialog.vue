<template>
  <TeamFormDialog v-if="mode === 'join'" form-id="join-team-form" width="narrow" :busy="false"
    :title="t('teams.invitePage.acceptAndJoin')" :submit-label="t('teams.join.preview')" @close="emit('close')" @submit="preview">
    <UFormField :label="t('teams.join.field')" :hint="t('teams.join.hint')" :error="joinError" required>
      <input v-model.trim="invitation" class="input w-full" type="text" autocomplete="off" autocapitalize="off" spellcheck="false"
        data-testid="join-team-input" required @input="joinError = ''" />
    </UFormField>
  </TeamFormDialog>
  <TeamFormDialog v-else form-id="create-team-form" :title="t('teams.createDialog.title')" :busy="creating"
    :submit-label="t('teams.createDialog.submit')" submit-test="create-team-submit-btn" @close="emit('close')" @submit="create">
    <TeamFields v-model="form" creating :disabled="creating" :name-error="nameError" />
  </TeamFormDialog>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { teamsAPI } from '@/api/teams'
import { registrationRedirect, teamInvitationPath } from '@/utils/embedded-url'
import UFormField from './FormField.vue'
import TeamFields from './workspace/TeamFields.vue'
import TeamFormDialog from './workspace/TeamFormDialog.vue'
import { newTeamPayload, teamDraft } from './workspace/teamDraft'
import { useTeamAction } from './workspace/useTeamAction'

defineProps<{ mode: 'create' | 'join' }>()
const emit = defineEmits<{ close: []; created: [teamId: number] }>()
const { t } = useI18n()
const router = useRouter()
const invitation = ref('')
const joinError = ref('')
const form = ref(teamDraft())
const attempted = ref(false)
const nameError = computed(() => attempted.value && !form.value.name.trim() ? t('teams.validation.nameRequired') : undefined)
const { busy: creating, submit } = useTeamAction()

function preview() {
  const input = invitation.value
  let token = registrationRedirect(teamInvitationPath(input)) ? input : ''
  if (!token) {
    // Never navigate to pasted URLs or forward their query strings to login.
    try {
      const url = new URL(input, window.location.origin)
      const match = /^\/teams\/invite\/([\w-]+)\/?$/.exec(url.pathname)
      if (match && url.origin !== window.location.origin) {
        joinError.value = t('teams.invitePage.otherSite')
        return
      }
      token = match?.[1] ?? ''
    } catch { /* Malformed URLs use the same inline error as unrelated links. */ }
  }
  if (!token) {
    joinError.value = t('teams.join.invalid')
    return
  }
  void router.push(teamInvitationPath(token))
}

async function create() {
  attempted.value = true
  if (nameError.value || creating.value) return
  let id = 0
  const done = await submit(async () => {
    id = (await teamsAPI.createTeam(newTeamPayload(form.value))).id
  }, 'teams.messages.created', 'teams.messages.createFailed')
  if (done) emit('created', id)
}
</script>
