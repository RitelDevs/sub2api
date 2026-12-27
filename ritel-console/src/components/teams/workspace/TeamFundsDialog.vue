<template>
  <TeamFormDialog :form-id="`team-${action}-form`" :title="t(`teams.billing.${action}Title`)" width="narrow"
    :description="t('teams.workspace.targetTeam', { name: team.name, id: team.id })" :busy="busy" :disabled="!canSubmit"
    :submit-label="t(`teams.billing.${action}Submit`)" :submit-test="`submit-${action}-btn`"
    @submit="submit" @close="emit('close')">
    <template v-if="action === 'deposit'">
      <UAlert v-if="team.my_role !== 'owner'" color="warning">{{ t('teams.billing.contribution') }}</UAlert>
      <TeamDepositCheck v-model="funds" :team-id="team.id" :amount="Number(amount)" :busy="busy" />
    </template>
    <TeamWalletCheck v-else v-model="wallet" :team-id="team.id" action="withdraw" :amount="Number(amount)" />
    <div class="space-y-2">
      <label :for="`team-${action}-amount`" class="input-label">{{ t('teams.billing.amountLabel') }} *</label>
      <div class="flex items-center gap-2">
        <UInput :id="`team-${action}-amount`" v-model.number="amount" type="number" min="0.00000001"
          :step="action === 'deposit' ? '0.00000001' : 'any'" required :disabled="busy"
          class="min-w-0 flex-1" :data-testid="`${action}-amount-input`" />
        <UButton v-if="action === 'deposit' && available > 0" variant="outline" class="shrink-0"
          :label="t('teams.billing.depositFunds.all')" :disabled="busy" data-testid="deposit-all" @click="amount = available" />
      </div>
    </div>
    <UFormField :label="t('teams.billing.noteLabel')" :hint="t('common.optional')">
      <UInput v-model.trim="note" maxlength="500" :disabled="busy" />
    </UFormField>
    <TeamVerification ref="verification" :factors="factors" :busy="busy" />
  </TeamFormDialog>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { teamsAPI } from '@/api/teams'
import type { ApiKeyVerificationFactors } from '@/api/teamKeyVerification'
import type { TeamDepositPreview, TeamDetail, TeamWalletPreview } from '@/types/teams'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { extractTeamErrorMessage } from '@/utils/teamFormat'
import { invalidateViewCache } from '@/utils/viewCache'
import { useConfirmedAction } from '@/composables/useConfirmation'
import UAlert from '../Alert.vue'
import UInput from '../Input.vue'
import UButton from '../Button.vue'
import UFormField from '../FormField.vue'
import TeamDepositCheck from '../TeamDepositCheck.vue'
import TeamWalletCheck from '../TeamWalletCheck.vue'
import TeamFormDialog from './TeamFormDialog.vue'
import TeamVerification from './TeamVerification.vue'
import { workspaceAccess } from './workspaceAccess'

const props = defineProps<{ action: 'deposit' | 'withdraw'; team: TeamDetail; factors: ApiKeyVerificationFactors | null }>()
const emit = defineEmits<{ close: []; changed: [] }>()
const { t } = useI18n()
const app = useAppStore()
const auth = useAuthStore()
const { busy, run } = useConfirmedAction()
const verification = ref<InstanceType<typeof TeamVerification>>()
const amount = ref<number | string>('')
const note = ref('')
const funds = ref<TeamDepositPreview | null>(null)
const wallet = ref<TeamWalletPreview | null>(null)
const available = computed(() => {
  if (props.action === 'withdraw') return wallet.value?.withdrawable ?? 0
  const preview = funds.value
  return preview && !preview.frozen_mismatch && !preview.billing_mismatch ? preview.available : 0
})
const canSubmit = computed(() => {
  const n = Number(amount.value)
  return workspaceAccess(props.team)[props.action] && Number.isFinite(n) && n > 0 && n <= available.value
})
// A retry in the same dialog must reuse its original transaction reference.
const reference = (props.action === 'deposit' ? 'dep_' : 'wd_') +
  (globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`)

async function submit() {
  if (busy.value || !canSubmit.value) return
  const credentials = verification.value?.read()
  if (!credentials) return
  const { action, team } = props
  const transfer = action === 'deposit' ? teamsAPI.depositToTeam : teamsAPI.withdrawFromTeam
  try {
    await run(async current => {
      await transfer(team.id, { amount: Number(amount.value), note: note.value.trim() || undefined, ref_id: reference, ...credentials })
      for (const scope of ['user:teams', 'user:billing', 'user:dashboard']) invalidateViewCache(scope)
      void auth.refreshUser().catch(() => {})
      if (!current()) return
      app.showSuccess(t(`teams.billing.${action}Success`))
      emit('changed')
    })
  } catch (cause) {
    verification.value?.reset()
    const reason = (cause as { reason?: string })?.reason
    if (action === 'deposit' && reason === 'TEAM_UNSETTLED_PERSONAL_BILLING') app.showError(t('teams.billing.depositFunds.blocked'))
    else if (action === 'deposit' && reason === 'USER_INSUFFICIENT_BALANCE') app.showError(t('teams.billing.depositFunds.updated'))
    else app.showError(extractTeamErrorMessage(cause, t(`teams.billing.${action}Failed`)))
  }
}
defineExpose({ depositing: computed(() => busy.value && props.action === 'deposit') })
</script>
