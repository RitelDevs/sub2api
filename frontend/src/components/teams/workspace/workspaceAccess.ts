import type { Group } from '@/types'
import type { TeamAPIKey, TeamDetail, TeamMember, TeamInvitation } from '@/types/teams'
import { canManageTeamKeys, canManageTeamMember, mayShowTeamAction } from '@/utils/teamPolicy'

export function workspaceAccess(team: TeamDetail) {
  const owner = team.my_role === 'owner'
  const manager = owner || team.my_role === 'admin'
  const active = team.status === 'active'
  const allowed = (action: string) => mayShowTeamAction(team, action)
  const create = canManageTeamKeys(team)
  const settings = manager && allowed('update_team')
  return {
    owner, manager, active, create, settings,
    invite: manager && active && allowed('invite'),
    request: active && team.my_role === 'member' && !team.allow_member_key_creation && allowed('request_key'),
    quota: active && !owner && team.my_quota_limit > 0 && allowed('request_quota'),
    ledger: manager && allowed('view_ledger'),
    activity: manager && allowed('view_activity'),
    deposit: manager && allowed('deposit') && (active || (owner && (team.balance ?? 0) < 0)),
    withdraw: owner && allowed('withdraw'),
    transfer: owner && active && allowed('transfer'),
    dissolve: owner && allowed('dissolve'),
    leave: !owner && allowed('leave'),
    changeStatus: settings && owner && (active ? allowed('pause') : !!team.paused_by_owner && allowed('resume')),
    revoke: (row: TeamInvitation) => manager && active && row.status === 'pending' && (owner || row.role === 'member'),
    key: (row: TeamAPIKey, action: 'edit' | 'rotate' | 'delete') => create && mayShowTeamAction(row, action),
    member: (actor: number, row: TeamMember, action: 'edit' | 'edit_role' | 'reset_quota' | 'remove') =>
      canManageTeamMember(team, actor, row) && mayShowTeamAction(row, action) && (action !== 'edit_role' || owner),
  }
}

export function allowedGroups(groups: Group[], allowed?: number[]) {
  return allowed?.length ? groups.filter(group => allowed.includes(group.id)) : groups
}
