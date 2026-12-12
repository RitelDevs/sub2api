import { computed, inject } from 'vue'
import type Icon from '@/components/icons/Icon.vue'
import { createGlobalState, useStorage } from '@vueuse/core'
import { routeLocationKey, type RouteLocationNormalizedLoaded, type Router } from 'vue-router'

export const consoleDirections = ['liquid', 'frost', 'island', 'prism'] as const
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
  return value === 'liquid' || value === 'prism'
}

export function consoleDirectionFromQuery(value: unknown): ConsoleDirection | null {
  return consoleDirections.find(direction => direction === value) ?? null
}

const useSavedConsole = createGlobalState(() => useStorage('ritel-personal-console', 'prism', undefined, {
  writeDefaults: false,
  onError() { /* Retain the in-memory preference when storage is unavailable. */ },
}))

export function usePreferredConsoleDirection(route: RouteLocationNormalizedLoaded | undefined) {
  const preference = useSavedConsole()
  return computed<ConsoleDirection | undefined>(() => {
    if (!route?.path || route.query?.appearance === 'classic') return undefined
    return consoleDirectionFromQuery(route.query?.appearance) ?? (preference.value === 'classic' ? undefined : 'prism')
  })
}

export function useConsoleDirection(route = inject(routeLocationKey, undefined)) {
  const preferred = usePreferredConsoleDirection(route)
  return computed(() => route?.path?.startsWith('/admin/')
    ? consoleDirectionFromQuery(route.query?.appearance) ?? undefined
    : preferred.value)
}

export async function switchConsole(router: Router, direction: ConsoleDirection | null) {
  const route = router.currentRoute.value
  const destination = consoleAppearanceLocation(route, direction)
  const result = await router.replace(destination)
  if (result || router.currentRoute.value.path !== route.path || route.path.startsWith('/admin/')) return
  if (!direction || direction === 'prism') useSavedConsole().value = direction ?? 'classic'
}

export function consoleAppearanceLocation(route: Pick<RouteLocationNormalizedLoaded, 'path' | 'query' | 'hash'>, direction: ConsoleDirection | null) {
  const query = { ...route.query }
  if (direction) query.appearance = direction
  else query.appearance = 'classic'
  return { path: route.path, query, hash: route.hash }
}

const appearanceText = {
  en: { label: 'Console appearance', liquid: 'Liquid', frost: 'Frost', island: 'Island', prism: 'Prism', preview: 'Spectrum workspace', classic: 'Classic console' },
  zh: { label: '控制台外观', liquid: '液态', frost: '雾面', island: '夜岛', prism: '棱镜', preview: '光谱工作台', classic: '经典工作台' },
  'zh-Hant-HK': { label: '控制台外觀', liquid: '液態', frost: '霧面', island: '夜島', prism: '稜鏡', preview: '光譜工作台', classic: '經典工作台' },
}

export function consoleAppearanceText(locale = 'en') {
  if (locale === 'zh-Hant-HK') return appearanceText['zh-Hant-HK']
  if (locale.startsWith('zh')) return appearanceText.zh
  return appearanceText.en
}
