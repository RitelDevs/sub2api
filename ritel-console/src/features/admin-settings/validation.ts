import type { Composer } from 'vue-i18n'

export type Translate = Composer['t']

export class InvalidSettings extends Error {}

export function httpUrl(url: string) {
  if (url) {
    try {
      if (['http:', 'https:'].includes(new URL(url).protocol)) return url
    } catch { /* Treat malformed optional links as empty. */ }
  }
  return ''
}
