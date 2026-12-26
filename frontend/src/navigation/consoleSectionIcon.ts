import type Icon from '@/components/icons/Icon.vue'

export type ConsoleIcon = InstanceType<typeof Icon>['$props']['name']

const icons: Record<string, ConsoleIcon> = {
  overview: 'home', usage: 'chart', records: 'document', keys: 'link', integrations: 'grid', rewards: 'gift', models: 'cube', create: 'sparkles',
  billing: 'creditCard', teams: 'users', status: 'monitorPulse', support: 'chat', account: 'userCircle',
  upstream: 'cloud', pricing: 'dollar', requests: 'requestCapture', automation: 'bolt', users: 'users',
  affiliates: 'userPlus', revenue: 'trendingUp', safety: 'shield', messages: 'megaphone', system: 'cog', extensions: 'grid',
}

export function consoleSectionIcon(key: string): ConsoleIcon {
  return icons[key] ?? 'grid'
}
