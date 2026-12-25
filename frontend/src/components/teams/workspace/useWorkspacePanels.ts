import { reactive, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { teamsAPI } from '@/api/teams'
import type { TeamDetail } from '@/types/teams'
import { extractTeamErrorMessage } from '@/utils/teamFormat'
import { workspaceAccess } from './workspaceAccess'
import { useTeamWorkspaceResource } from './useTeamWorkspaceResource'

export function useWorkspacePanels(team: Ref<TeamDetail | null>, tab: Ref<string>) {
  const { t } = useI18n()
  const getTeamId = () => team.value?.id ?? 0
  const roster = reactive(useTeamWorkspaceResource({
    getTeamId, empty: () => [], fetch: id => teamsAPI.listMembers(id),
    formatError: err => extractTeamErrorMessage(err, t('teams.members.loadFailed')),
  }))
  const overview = reactive(useTeamWorkspaceResource({
    getTeamId, empty: () => null,
    async fetch(id) {
      const { active, manager } = workspaceAccess(team.value!)
      // Settlement and total key count never inherit filters from the other tabs.
      const [usage, keys, attention] = await Promise.allSettled([
        teamsAPI.getTeamUsageSummary(id),
        active ? teamsAPI.listTeamAPIKeys(id, { page: 1, page_size: 1 }) : null,
        manager ? teamsAPI.attention(id) : null,
      ])
      return {
        summary: usage.status === 'fulfilled' ? usage.value : null,
        keyCount: keys.status === 'fulfilled' ? keys.value?.total ?? null : null,
        attention: attention.status === 'fulfilled' ? attention.value : null,
        attentionError: attention.status === 'rejected' ? t('teams.overview.attentionError') : '',
        error: usage.status === 'rejected' ? extractTeamErrorMessage(usage.reason, t('teams.usage.loadFailed')) : '',
      }
    },
    formatError: err => extractTeamErrorMessage(err, t('teams.usage.loadFailed')),
  }))

  function load(force = false) {
    if (!team.value) return
    const { manager, owner } = workspaceAccess(team.value)
    if (tab.value === 'overview') return overview.load()
    if (tab.value === 'members') return roster.load()
    const needsRoster = (manager && ['keys', 'usage'].includes(tab.value)) || (owner && tab.value === 'settings')
    if (needsRoster && (force || (!roster.loaded && !roster.loading))) return roster.load()
  }
  watch([() => team.value?.my_role, () => team.value?.my_status], () => {
    roster.reset()
    overview.reset()
  }, { flush: 'sync' })
  watch([getTeamId, tab, () => team.value?.my_role, () => team.value?.my_status, () => team.value?.status],
    () => load(), { immediate: true })
  return { roster, overview, refreshPanels: () => load(true) }
}

export type Roster = ReturnType<typeof useWorkspacePanels>['roster']
