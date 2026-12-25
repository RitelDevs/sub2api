import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useConfirmation } from '@/composables/useConfirmation'
import { teamsAPI } from '@/api/teams'
import { useTeamsStore } from '@/stores/teams'
import { invalidateViewCache } from '@/utils/viewCache'
import type { TeamDetail, UpdateTeamRequest } from '@/types/teams'
import { useTeamAction } from './useTeamAction'
import { workspaceAccess } from './workspaceAccess'

function snapshot(team: TeamDetail) {
  return {
    name: team.name, description: team.description || '', status: team.status,
    allow_member_key_creation: team.allow_member_key_creation,
    max_members: team.max_members, max_api_keys: team.max_api_keys,
    daily_limit_usd: team.daily_limit_usd ?? '', monthly_limit_usd: team.monthly_limit_usd ?? '',
  }
}
type Settings = ReturnType<typeof snapshot>
type Field = keyof Settings

export function useTeamSettings(getTeam: () => TeamDetail, onSaved: () => void) {
  const { t } = useI18n()
  const teams = useTeamsStore()
  const { submit, busy } = useTeamAction()
  const confirmation = useConfirmation()
  const access = computed(() => workspaceAccess(getTeam()))
  const base = ref(snapshot(getTeam()))
  const form = reactive(snapshot(getTeam()))
  const fields = Object.keys(form) as Field[]
  function editable(key: Field) {
    if (!access.value.settings) return false
    if (key === 'status') return access.value.changeStatus
    return access.value.owner || ['name', 'description', 'allow_member_key_creation'].includes(key)
  }
  function changed(key: Field) {
    return editable(key) && String(form[key]) !== String(base.value[key])
  }
  const dirty = computed(() => fields.some(changed))
  watch(getTeam, team => {
    const next = snapshot(team)
    // Only carry explicit, still-authorized edits across a detail refresh.
    for (const key of fields) {
      if (!changed(key)) Object.assign(form, { [key]: next[key] })
    }
    base.value = next
  })
  function patch(): UpdateTeamRequest {
    const result: UpdateTeamRequest = {}
    if (changed('name')) result.name = form.name.trim()
    if (changed('description')) result.description = form.description.trim()
    if (changed('allow_member_key_creation')) result.allow_member_key_creation = form.allow_member_key_creation
    if (changed('status')) result.status = form.status
    if (changed('max_members')) result.max_members = Number(form.max_members)
    if (changed('max_api_keys')) result.max_api_keys = Number(form.max_api_keys)
    for (const period of ['daily', 'monthly'] as const) {
      const key = `${period}_limit_usd` as const
      if (!changed(key)) continue
      if (form[key] === '') result[`clear_${period}_limit`] = true
      else result[key] = Number(form[key])
    }
    return result
  }
  async function save() {
    if (busy.value || !dirty.value || !form.name.trim()) return
    if (changed('status') && form.status === 'disabled') {
      const accepted = await confirmation.request({ title: t('teams.settings.pauseTitle'), message: t('teams.settings.pauseMessage'),
        confirmText: t('teams.settings.pause'), danger: true })
      if (!accepted || !dirty.value) return
    }
    const submitted = { ...form }
    const done = await submit(() => teamsAPI.updateTeam(getTeam().id, patch()), 'teams.settings.saved', 'teams.settings.saveFailed')
    if (!done) return
    base.value = submitted
    invalidateViewCache('user:teams')
    void teams.fetchMyTeams(true).catch(() => {})
    onSaved()
  }
  function confirmExit() {
    if (busy.value) return false
    if (!dirty.value) return true
    return confirmation.request({ title: t('teams.settings.discardTitle'), message: t('teams.settings.discardMessage'), danger: true })
  }
  function discard() { Object.assign(form, base.value) }
  return { access, form, dirty, busy, confirmation, save, confirmExit, discard }
}
