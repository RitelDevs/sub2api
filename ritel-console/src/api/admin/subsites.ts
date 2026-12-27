import { apiClient } from '../client'
import type { Subsite, SubsiteGroup } from '../subsites'

export interface SubsiteSettings {
  subsites_enabled: boolean
  subsite_opening_fee: number
  subsite_platform_domain_suffixes: string[] | null
  subsite_platform_reserved_prefixes: string[] | null
  subsite_platform_prefix_min_length: number
  commission_freeze_days: number
  commission_platform_percent: number
}

export type CollaborationSettings = SubsiteSettings & { teams_enabled: boolean }

const teamPath = '/admin/collaboration/settings'
const sitesPath = '/admin/subsites'
const settingsPath = `${sitesPath}/settings`
const groupsPath = (id: number) => `${sitesPath}/${id}/groups`

export const adminSubsitesAPI = {
  async settings(): Promise<CollaborationSettings> {
    const [{ data: team }, { data: site }] = await Promise.all([
      apiClient.get<{ teams_enabled: boolean }>(teamPath),
      apiClient.get<SubsiteSettings>(settingsPath),
    ])
    // Never turn a missing policy into a writable set of defaults.
    const strings = (value: unknown) => value === null || (Array.isArray(value) && value.every(item => typeof item === 'string'))
    if (typeof team?.teams_enabled !== 'boolean' || typeof site?.subsites_enabled !== 'boolean' ||
      !Number.isFinite(site.subsite_opening_fee) || !Number.isInteger(site.subsite_platform_prefix_min_length) ||
      !Number.isInteger(site.commission_freeze_days) || !Number.isFinite(site.commission_platform_percent) ||
      !strings(site.subsite_platform_domain_suffixes) || !strings(site.subsite_platform_reserved_prefixes)) {
      throw new Error()
    }
    return { ...site, teams_enabled: team.teams_enabled }
  },
  saveTeams: (teams_enabled: boolean) => apiClient.put(teamPath, { teams_enabled }),
  saveSettings: (settings: SubsiteSettings) => apiClient.put(settingsPath, settings),
  list: async () => (await apiClient.get<Subsite[]>(sitesPath)).data,
  status: (id: number, status: string) => apiClient.put(`${sitesPath}/${id}/status`, { status }),
  groups: async (id: number) => (await apiClient.get<SubsiteGroup[]>(groupsPath(id))).data,
  authorize: async (id: number, groupId: number) =>
    (await apiClient.put<{ added: number }>(groupsPath(id), { group_ids: [groupId] })).data,
  settle: (id: number, data: { operation_id: string; start: string; end: string }) =>
    apiClient.post(`${sitesPath}/${id}/settle`, data),
}
