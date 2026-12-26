import { useI18n } from 'vue-i18n'
import en from '@/i18n/locales/en/modelPlaza'
import zh from '@/i18n/locales/zh/modelPlaza'
import hk from '@/i18n/locales/zh-Hant-HK/modelPlaza'

// Shared by the public catalogue and the signed-in channel list only.
export function useModelText() {
  return useI18n({ useScope: 'isolated', messages: { en, zh, 'zh-Hant-HK': hk } }).t
}
