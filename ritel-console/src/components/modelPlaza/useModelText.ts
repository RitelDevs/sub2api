import { useI18n } from 'vue-i18n'
import en from '@/i18n/locales/en/modelPlaza'
import zh from '@/i18n/locales/zh/modelPlaza'
import hk from '@/i18n/locales/zh-Hant-HK/modelPlaza'

const messages = {
  en: { ...en, exact: 'Exact match', showAll: 'Show all models', chooseGroup: 'Choose a group' },
  zh: { ...zh, exact: '精确匹配', showAll: '查看全部模型', chooseGroup: '选择分组' },
  'zh-Hant-HK': { ...hk, exact: '精確匹配', showAll: '查看全部模型', chooseGroup: '選擇分組' }
}

// Shared by the public catalogue and the signed-in channel list only.
export function useModelText() {
  return useI18n({ useScope: 'isolated', messages }).t
}
