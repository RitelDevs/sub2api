import type { AdminGroup, GroupPlatform } from '@/types'

export function supportsAccountFilters(platform: GroupPlatform) {
  return ['openai', 'antigravity', 'anthropic', 'gemini'].includes(platform)
}

export function supportsInvalidFallback(platform: GroupPlatform) {
  return platform === 'anthropic' || platform === 'antigravity'
}

// Copying can also use an inactive source from the table. Fallbacks must be active.
export function groupChoices(groups: AdminGroup[], platform: GroupPlatform, currentId?: number) {
  const others = groups.filter(group => group.id !== currentId)
  const active = others.filter(group => group.status === 'active')
  const anthropic = active.filter(group => group.platform === 'anthropic')
  return {
    copy: others.filter(group => (platform === 'composite' || group.platform === platform) && (group.account_count ?? 0) > 0),
    subscription: active.filter(group => platform !== 'composite' && group.platform === platform && group.subscription_type === 'standard'),
    claude: anthropic.filter(group => !group.claude_code_only),
    invalid: anthropic.filter(group => group.subscription_type !== 'subscription' && group.fallback_group_id_on_invalid_request === null),
  }
}

export type RoutingRule = { pattern: string, ids: number[] }

export function readRoutes(routes: AdminGroup['model_routing']): RoutingRule[] {
  return Object.entries(routes ?? {}).map(([pattern, ids]) => ({ pattern, ids: [...ids] }))
}

export function writeRoutes(rules: RoutingRule[]) {
  const entries = rules.map(rule => [rule.pattern.trim(), rule.ids.filter(id => id > 0)] as const)
    .filter(([pattern, ids]) => pattern && ids.length)
  return entries.length ? Object.fromEntries(entries) : null
}
