import type { ConsoleIcon } from '@/design/console/appearance'

const icons: Record<string, ConsoleIcon> = {
  overview: 'grid', access: 'key', usage: 'chart', billing: 'creditCard', support: 'chat',
  resources: 'globe', users: 'users', operations: 'monitorPulse', revenue: 'dollar',
  account: 'userCircle', system: 'cog', extensions: 'cube',
}

export function consoleSectionIcon(key: string): ConsoleIcon {
  return icons[key] ?? 'grid'
}
