<template>
  <TeamFormDialog :form-id="rotate ? 'regenerate-team-key-form' : 'team-api-key-form'" :title="t(`teams.keys.${title}`)"
    :description="rotate ? t('teams.workspace.targetTeam', { name: team.name, id: team.id }) : t('teams.keys.teamScope', { team: team.name })"
    :width="rotate ? 'narrow' : 'normal'" :busy="busy" :disabled="!valid" :color="rotate ? 'warning' : 'primary'"
    :submit-label="t(rotate ? 'teams.keys.regenerateAction' : row ? 'common.save' : 'teams.keys.createSubmit')"
    :submit-test="rotate ? undefined : 'submit-team-key-btn'" @submit="save" @close="emit('close')">
    <p v-if="rotate" class="text-sm text-muted">{{ t('teams.keys.regenerateHint', { name: row?.name }) }}</p>
    <template v-else>
      <UFormField :label="t('teams.keys.nameLabel')" required>
        <UInput v-model.trim="form.name" required :placeholder="t('teams.keys.namePlaceholder')" data-testid="team-key-name-input" />
      </UFormField>
      <UFormField :label="t('teams.keys.groupLabel')" required>
        <Select v-model="form.group_id" :options="options" searchable :placeholder="t('teams.keys.groupPlaceholder')"
          :aria-label="t('teams.keys.groupLabel')" :empty-text="t('teams.access.noGroups')" data-testid="team-key-group-select" />
      </UFormField>
      <details :open="!!row" class="rounded-[22px] bg-surface-2 p-5 [&[open]]:space-y-5">
        <summary class="font-semibold">{{ t('teams.keys.advanced') }}</summary>
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <UFormField v-for="[key, label] in limits" :key="key" :label="t(`teams.keys.${label}`)">
            <UInput v-model.number="form[key]" type="number" min="0" :step="key === 'concurrency_limit' ? '1' : 'any'" placeholder="0" />
          </UFormField>
          <UFormField v-if="!row" :label="t('teams.keys.expiresDaysLabel')" :hint="t('common.optional')">
            <UInput v-model.number="form.expires_in_days" type="number" min="1" step="1" />
          </UFormField>
          <UFormField v-else :label="t('teams.keys.statusLabel')">
            <select v-model="form.status" class="input">
              <option v-if="row.status !== 'active' && row.status !== 'inactive'" :value="row.status" disabled>{{ t(`keys.status.${row.status}`) }}</option>
              <option value="active">{{ t('common.active') }}</option>
              <option value="inactive">{{ t('common.inactive') }}</option>
            </select>
          </UFormField>
        </div>
        <UFormField :label="t('teams.keys.ipWhitelistLabel')" :hint="t('common.optional')">
          <UTextarea v-model="form.ip_whitelist" :rows="2" :placeholder="t('teams.keys.ipListPlaceholder')" />
        </UFormField>
        <label v-if="clearing" class="flex items-center gap-3 input-error-text">
          <input v-model="confirmed" type="checkbox" required />{{ t('teams.keys.clearIPs') }}
        </label>
      </details>
    </template>
    <TeamVerification v-if="!row || rotate" ref="verification" key-action :factors="factors" :busy="busy" />
  </TeamFormDialog>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { teamsAPI } from '@/api/teams'
import type { ApiKeyVerificationFactors } from '@/api/teamKeyVerification'
import type { Group } from '@/types'
import type { TeamDetail } from '@/types/teams'
import Select from '@/components/common/Select.vue'
import UFormField from '../FormField.vue'
import UInput from '../Input.vue'
import UTextarea from '../Textarea.vue'
import TeamFormDialog from './TeamFormDialog.vue'
import TeamVerification from './TeamVerification.vue'
import { useTeamAction } from './useTeamAction'
import type { Receive } from './useTeamReceipts'
import { workspaceAccess } from './workspaceAccess'
import { keyDraft, keyFields, keyPatch, limits, type KeyEditor } from './keyForm'

const props = defineProps<{ team: TeamDetail; editor: KeyEditor; groups: Group[]; factors: ApiKeyVerificationFactors | null; receive: Receive }>()
const emit = defineEmits<{ close: []; saved: [] }>()
const { t } = useI18n()
const app = useAppStore()
const { busy, submit } = useTeamAction()
const row = props.editor.action === 'create' ? undefined : props.editor.row
const rotate = props.editor.action === 'rotate'
const title = rotate ? 'regenerateTitle' : row ? 'editDialogTitle' : 'createDialogTitle'
const verification = ref<InstanceType<typeof TeamVerification>>()
const options = computed(() => props.groups.map(g => ({ value: g.id, label: `${g.name} (${g.platform} · ${g.rate_multiplier}x)` })))
const form = reactive(keyDraft(row))
watch(options, choices => { if (!row && !form.group_id) form.group_id = choices[0]?.value ?? null }, { immediate: true })
const clearing = computed(() => !!row?.ip_whitelist?.length && !keyFields(form).ip_whitelist.length)
const confirmed = ref(false)
watch(clearing, () => { confirmed.value = false })
const valid = computed(() => {
  const access = workspaceAccess(props.team)
  if (props.editor.action === 'rotate') return access.key(props.editor.row, 'rotate')
  if (row ? !access.key(row, 'edit') : !access.create) return false
  if (!form.name.trim() || (clearing.value && !confirmed.value)) return false
  return (row && form.group_id === row.group_id) || options.value.some(option => option.value === form.group_id)
})

async function save() {
  if (!valid.value || busy.value) return
  const { team, receive } = props
  if (row && !rotate) {
    const changes = keyPatch(row, form)
    if (!Object.keys(changes).length) return emit('close')
    if (await submit(() => teamsAPI.updateTeamAPIKey(team.id, row.id, changes), 'teams.keys.updated', 'teams.keys.saveFailed')) emit('saved')
    return
  }
  const credentials = verification.value?.read()
  if (!credentials) return
  const fields = keyFields(form)
  const done = await submit(async () => {
    const key = row
      ? await teamsAPI.updateTeamAPIKey(team.id, row.id, { regenerate_key: true, verification: credentials.verification })
      : await teamsAPI.createTeamAPIKey(team.id, {
        ...fields, verification: credentials.verification, expires_in_days: Number(form.expires_in_days) || undefined,
        ip_whitelist: fields.ip_whitelist.length ? fields.ip_whitelist : undefined,
      })
    if (key.key) receive({ kind: 'key', key: { ...key, name: key.name || fields.name }, action: row ? 'rotated' : 'created' })
    else app.showWarning(t('teams.access.noCredential'))
  }, rotate ? 'teams.keys.regenerated' : 'teams.keys.created', rotate ? 'teams.keys.regenerateFailed' : 'teams.keys.saveFailed')
  if (done) emit('saved')
  else verification.value?.reset()
}
</script>
