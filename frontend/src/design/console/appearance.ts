import { computed, inject } from 'vue'
import type Icon from '@/components/icons/Icon.vue'
import { routeLocationKey, type RouteLocationNormalizedLoaded, type Router } from 'vue-router'

export const consoleDirections = ['prism'] as const
export type ConsoleDirection = typeof consoleDirections[number]
export type ConsoleIcon = InstanceType<typeof Icon>['$props']['name']

export interface ConsoleDestination {
  id: string
  label: string
  keywords?: string
  icon?: ConsoleIcon
  href?: string
}

export { consoleAppearanceKey } from './overlayAppearance'

export function usesFloatingConsole(value: ConsoleDirection | null | undefined) {
  return value === 'prism'
}

export function consoleDirectionFromQuery(value: unknown): ConsoleDirection | null {
  return value === 'prism' ? 'prism' : null
}

export function usePreferredConsoleDirection(route: RouteLocationNormalizedLoaded | undefined) {
  return computed<ConsoleDirection | undefined>(() => (route?.path ? 'prism' : undefined))
}

export function useConsoleDirection(route = inject(routeLocationKey, undefined)) {
  return computed<ConsoleDirection | undefined>(() => {
    if (route?.path?.startsWith('/admin/')) {
      return consoleDirectionFromQuery(route.query?.appearance) ?? undefined
    }
    return 'prism'
  })
}

export async function switchConsole(router: Router, direction: ConsoleDirection | null) {
  const route = router.currentRoute.value
  if (!route.path.startsWith('/admin/')) return
  await router.replace(consoleAppearanceLocation(route, direction))
}

export function consoleAppearanceLocation(route: Pick<RouteLocationNormalizedLoaded, 'path' | 'query' | 'hash'>, direction: ConsoleDirection | null) {
  const query = { ...route.query }
  if (direction === 'prism') query.appearance = 'prism'
  else delete query.appearance
  return { path: route.path, query, hash: route.hash }
}

const appearanceText = {
  en: { label: 'Console appearance', prism: 'Prism', preview: 'Spectrum workspace', classic: 'Classic console' },
  zh: { label: '控制台外观', prism: '棱镜', preview: '光谱工作台', classic: '经典工作台' },
  'zh-Hant-HK': { label: '控制台外觀', prism: '稜鏡', preview: '光譜工作台', classic: '經典工作台' },
}

export function consoleAppearanceText(locale = 'en') {
  if (locale === 'zh-Hant-HK') return appearanceText['zh-Hant-HK']
  if (locale.startsWith('zh')) return appearanceText.zh
  return appearanceText.en
}
