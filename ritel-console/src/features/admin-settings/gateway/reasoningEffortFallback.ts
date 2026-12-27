// Gateway accepts the OpenAI group-policy ladder, including ultra and excluding none.
export const fallbackEfforts = ['minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra'] as const
export type FallbackEffort = typeof fallbackEfforts[number]

export function fallbackEffort(value?: string): FallbackEffort {
  const normalized = value?.trim().toLowerCase().replace(/[-_ ]/g, '')
  if (normalized === 'extrahigh') return 'xhigh'
  return fallbackEfforts.find(level => level === normalized) ?? 'medium'
}
