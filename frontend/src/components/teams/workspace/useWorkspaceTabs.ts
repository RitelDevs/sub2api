import { computed, ref, watch, type Ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import type { TeamDetail, TeamRequestMetrics } from '@/types/teams'
import { workspaceAccess } from './workspaceAccess'

type Tab = 'overview' | 'requests' | 'keys' | 'members' | 'usage' | 'billing' | 'activity' | 'settings'

export function useWorkspaceTabs(team: Ref<TeamDetail | null>) {
  const route = useRoute()
  const router = useRouter()
  const { t } = useI18n()
  const metrics = ref<TeamRequestMetrics | null>(null)
  const drill = ref<{ member: number | null; key: number | null } | null>(null)
  const tabs = computed(() => {
    if (!team.value) return []
    const { manager, active, ledger, activity } = workspaceAccess(team.value)
    const items: { key: Tab; label: string }[] = []
    function add(key: Tab, label: string) {
      items.push({ key, label: t(`teams.${label}`) })
    }
    add('overview', 'tabs.overview')
    if (active) {
      if (manager) add('requests', 'access.tab')
      add('keys', manager ? 'tabs.keys' : 'overview.myKeysTab')
      if (!manager) add('requests', 'overview.myTab')
    }
    if (manager) add('members', 'tabs.members')
    add('usage', manager ? 'tabs.usage' : 'overview.personalUse')
    if (!manager) add('members', 'members.title')
    if (ledger) add('billing', 'tabs.billing')
    if (activity) add('activity', 'activity.title')
    add('settings', 'tabs.settings')
    return items
  })
  // One source for clicks, links in the overview, history navigation and role changes.
  const tab = computed(() => tabs.value.find(item => item.key === route.query.tab)?.key ?? 'overview')
  function navigate(next: string) {
    if (next === tab.value || !tabs.value.some(item => item.key === next)) return
    return router.replace({ query: { ...route.query, tab: next }, hash: route.hash })
  }
  function usage(member: number | null, key: number | null = null) {
    drill.value = { member, key }
    void navigate('usage')
  }
  watch(tab, next => { if (next !== 'usage') drill.value = null })
  watch([() => team.value?.id, () => team.value?.my_role, () => team.value?.status], () => {
    drill.value = metrics.value = null
  }, { flush: 'sync' })
  return { tabs, tab, navigate, usage, drill, metrics }
}
