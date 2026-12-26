import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTeamsStore } from '@/stores/teams'
import { teamsAPI } from '@/api/teams'
import { userGroupsAPI } from '@/api/groups'
import { teamKeyVerificationAPI } from '@/api/teamKeyVerification'
import { useDelayedLoading } from '@/composables/useDelayedLoading'
import type { TeamDetail } from '@/types/teams'
import { extractTeamErrorMessage } from '@/utils/teamFormat'
import { getViewCache, getViewCacheGeneration, invalidateViewCache, isViewCacheGenerationCurrent, setViewCache } from '@/utils/viewCache'
import { allowedGroups, workspaceAccess } from './workspaceAccess'
import { useTeamWorkspaceResource } from './useTeamWorkspaceResource'

const cacheKey = (id: number) => `user:teams:detail:${id}`

export function useWorkspaceTeam(getId: () => number) {
  const { t } = useI18n()
  const store = useTeamsStore()
  const team = shallowRef<TeamDetail | null>(null)
  const access = computed(() => team.value && workspaceAccess(team.value))
  const loading = ref(false)
  const error = ref('')
  const showSkeleton = useDelayedLoading(loading, { hasData: () => !!team.value })
  const options = computed(() => store.myTeams.map(({ name, id }) => ({ value: id, label: name })))
  const formatError = (err: unknown) => extractTeamErrorMessage(err, t('teams.workspace.loadFailed'))
  const groups = useTeamWorkspaceResource({ getTeamId: getId, empty: () => [], fetch: () => userGroupsAPI.getAvailable(), formatError })
  const factors = useTeamWorkspaceResource({ getTeamId: getId, empty: () => null, fetch: () => teamKeyVerificationAPI.getVerificationFactors(), formatError })
  const bindable = computed(() => (groups.data.value ?? []).filter(g => g.status === 'active' && g.subscription_type !== 'subscription'))
  const mine = computed(() => allowedGroups(bindable.value, team.value?.my_allowed_group_ids))
  const auxiliaryError = computed(() => groups.error.value || factors.error.value)
  function loadOptions() {
    void store.fetchMyTeams().catch(() => {})
    void groups.load()
    void factors.load()
  }

  let revision = 0
  async function loadDetail() {
    const id = getId()
    const request = ++revision
    const generation = getViewCacheGeneration()
    const current = () => request === revision && getId() === id && isViewCacheGenerationCurrent(generation)
    if (!id) {
      loading.value = false
      error.value = t('teams.workspace.invalidId')
      return false
    }
    loading.value = true
    error.value = ''
    try {
      const detail = await teamsAPI.getTeamDetail(id)
      if (!current()) return false
      if (detail.id !== id) throw new Error(t('teams.workspace.loadFailed'))
      setViewCache(cacheKey(id), detail, { generation })
      team.value = detail
      store.setActiveTeamId(id)
      return true
    } catch (cause) {
      if (current()) {
        const status = (cause as { status?: number })?.status
        if (status === 403 || status === 404) {
          invalidateViewCache(cacheKey(id))
          team.value = null
        }
        error.value = formatError(cause)
      }
      return false
    } finally {
      if (request === revision) loading.value = false
    }
  }
  function reload() {
    invalidateViewCache(cacheKey(getId()))
    return loadDetail()
  }
  watch(getId, id => {
    team.value = id ? getViewCache<TeamDetail>(cacheKey(id)) ?? null : null
    void loadDetail()
    if (id) loadOptions()
  }, { immediate: true, flush: 'sync' })
  onScopeDispose(() => { revision++ })
  return { team, access, loading, error, options, showSkeleton, loadDetail, reload, loadOptions, auxiliaryError,
    groups: groups.data, bindable, mine, factors: factors.data }
}
