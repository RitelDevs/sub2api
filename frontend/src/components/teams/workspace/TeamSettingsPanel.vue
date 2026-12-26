<template>
  <section id="team-workspace-panel-settings" role="tabpanel" aria-labelledby="team-workspace-tab-settings" class="open-page" data-testid="team-panel-settings">
    <form v-if="access.manager" class="open-page" id="team-settings-form" data-testid="team-settings-form" @submit.prevent="save">
      <TeamFields :model-value="form" :disabled="!access.settings || busy" :limits-disabled="!access.owner" />
      <div class="open-settings-section">
        <AppHeading variant="subsection" as="h2">{{ t('teams.settings.availability') }}</AppHeading>
        <UFormField :label="t('teams.fields.status')" :hint="t(locked ? 'teams.settings.platformLock' : 'teams.settings.pauseHint')">
          <select v-model="form.status" name="status" class="input" :disabled="!access.changeStatus || busy">
            <option value="active">{{ t('teams.status.active') }}</option>
            <option value="disabled">{{ t(locked ? 'teams.status.disabled' : 'teams.settings.pause') }}</option>
          </select>
        </UFormField>
      </div>
    </form>
    <TeamOwnership :team="team" :roster="roster" :factors="factors" @changed="emit('changed')" @left="leave" />
    <ConfirmationPrompt :confirmation="confirmation" />
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import type { ApiKeyVerificationFactors } from '@/api/teamKeyVerification'
import type { TeamDetail } from '@/types/teams'
import AppHeading from '@/components/common/AppHeading.vue'
import ConfirmationPrompt from '@/components/common/ConfirmationPrompt.vue'
import UFormField from '../FormField.vue'
import TeamFields from './TeamFields.vue'
import TeamOwnership from './TeamOwnership.vue'
import { useTeamSettings } from './useTeamSettings'
import type { Roster } from './useWorkspacePanels'

const props = defineProps<{ team: TeamDetail; roster: Roster; factors: ApiKeyVerificationFactors | null }>()
const emit = defineEmits<{ changed: [] }>()
const { t } = useI18n()
const router = useRouter()
const locked = computed(() => props.team.status === 'disabled' && !props.team.paused_by_owner)
const { access, form, dirty, busy, confirmation, save, confirmExit, discard } = useTeamSettings(() => props.team, () => emit('changed'))
function leave() {
  discard()
  void router.push('/teams')
}
defineExpose({ dirty, busy, confirmExit })
</script>
