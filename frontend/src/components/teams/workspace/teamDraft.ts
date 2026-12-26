import type { CreateTeamRequest, TeamDetail } from '@/types/teams'

export interface TeamDraft extends Pick<TeamDetail, 'name' | 'description' | 'status' | 'allow_member_key_creation'> {
  max_members: number | ''
  max_api_keys: number | ''
  daily_limit_usd: number | ''
  monthly_limit_usd: number | ''
}

export function teamDraft(team?: TeamDetail): TeamDraft {
  return {
    name: team?.name ?? '', description: team?.description ?? '', status: team?.status ?? 'active',
    allow_member_key_creation: team?.allow_member_key_creation ?? true,
    max_members: team?.max_members ?? 20, max_api_keys: team?.max_api_keys ?? 50,
    daily_limit_usd: team?.daily_limit_usd ?? '', monthly_limit_usd: team?.monthly_limit_usd ?? '',
  }
}

export function newTeamPayload(form: TeamDraft): CreateTeamRequest {
  const optionalNumber = (value: string | number) => value === '' ? undefined : Number(value)
  return {
    name: form.name.trim(), description: form.description.trim() || undefined,
    allow_member_key_creation: form.allow_member_key_creation,
    max_members: optionalNumber(form.max_members), max_api_keys: optionalNumber(form.max_api_keys),
    daily_limit_usd: optionalNumber(form.daily_limit_usd), monthly_limit_usd: optionalNumber(form.monthly_limit_usd),
  }
}
