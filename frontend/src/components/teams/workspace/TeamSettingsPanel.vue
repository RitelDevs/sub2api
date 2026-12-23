<template>
  <section id="team-workspace-panel-settings" role="tabpanel" aria-labelledby="team-workspace-tab-settings" class="open-page" data-testid="team-panel-settings">
    <form v-if="access.manager" class="open-page" id="team-settings-form" data-testid="team-settings-form" @submit.prevent="save">
      <div class="open-settings-section">
        <AppHeading variant="subsection" as="h2">{{ t('teams.settings.limitsTitle') }}</AppHeading>
        <div class="min-w-0 space-y-5">
          <div class="grid gap-5 sm:grid-cols-2">
            <UFormField v-for="[key,label] in budgets" :key="key" :label="t(`teams.fields.${label}`)">
              <UInput v-model.number="form[key]" :name="key" type="number" min="0" step="any" :disabled="!access.owner || !access.settings || busy"
                :placeholder="t('teams.common.unlimited')" />
            </UFormField>
            <UFormField v-for="[key,label] in capacity" :key="key" :label="t(`teams.fields.${label}`)">
              <UInput v-model.number="form[key]" :name="key" type="number" min="1" max="10000" step="1" required :disabled="!access.owner || !access.settings || busy" />
            </UFormField>
          </div>
          <USwitch v-model="form.allow_member_key_creation" :disabled="!access.settings || busy" :label="t('teams.fields.allowMemberKeyCreation')" />
          <UFormField :label="t('teams.fields.status')" :hint="t(locked ? 'teams.settings.platformLock' : 'teams.settings.pauseHint')">
            <select v-model="form.status" name="status" class="input" :disabled="!access.changeStatus || busy">
              <option value="active">{{ t('teams.status.active') }}</option>
              <option value="disabled">{{ t(locked ? 'teams.status.disabled' : 'teams.settings.pause') }}</option>
            </select>
          </UFormField>
        </div>
      </div>
      <div class="open-settings-section">
        <AppHeading variant="subsection" as="h2">{{ t('teams.settings.profileTitle') }}</AppHeading>
        <div class="min-w-0 space-y-5">
          <UFormField :label="t('teams.fields.name')" required>
            <UInput v-model.trim="form.name" name="name" maxlength="100" required :disabled="!access.settings || busy" />
          </UFormField>
          <UFormField :label="t('teams.fields.description')">
            <UTextarea v-model.trim="form.description" name="description" :rows="3" maxlength="1000" :disabled="!access.settings || busy" />
          </UFormField>
        </div>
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
import UInput from '../Input.vue'
import USwitch from '../Switch.vue'
import UTextarea from '../Textarea.vue'
import TeamOwnership from './TeamOwnership.vue'
import { useTeamSettings } from './useTeamSettings'
import type { Roster } from './useWorkspacePanels'

const props = defineProps<{ team: TeamDetail; roster: Roster; factors: ApiKeyVerificationFactors | null }>()
const emit = defineEmits<{ changed: [] }>()
const { t } = useI18n()
const router = useRouter()
const budgets = [['daily_limit_usd', 'dailyLimitUsd'], ['monthly_limit_usd', 'monthlyLimitUsd']] as const
const capacity = [['max_members', 'maxMembers'], ['max_api_keys', 'maxApiKeys']] as const
const locked = computed(() => props.team.status === 'disabled' && !props.team.paused_by_owner)
const { access, form, dirty, busy, confirmation, save, confirmExit, discard } = useTeamSettings(() => props.team, () => emit('changed'))
function leave() {
  discard()
  void router.push('/teams')
}
defineExpose({ dirty, busy, confirmExit })
</script>
