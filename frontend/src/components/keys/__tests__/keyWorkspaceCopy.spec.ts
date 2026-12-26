import { createI18n } from 'vue-i18n'
import { mount } from '@vue/test-utils'
import { defineComponent } from 'vue'
import { describe, expect, it } from 'vitest'
import { useKeyWorkspaceCopy } from '../keyWorkspaceCopy'

function readCopy(locale: string) {
  let result!: ReturnType<typeof useKeyWorkspaceCopy>['value']
  const Probe = defineComponent({
    setup() {
      const copy = useKeyWorkspaceCopy()
      result = copy.value
      return () => null
    },
  })
  const i18n = createI18n({ legacy: false, locale, messages: { en: {}, zh: {}, 'zh-CN': {}, 'zh-Hant-HK': {} } })
  mount(Probe, { global: { plugins: [i18n] } })
  return result
}

const simplified = { concurrent: '并发', showDetails: '展开详情', recordedTotal: '累计实扣（保留记录）' }

describe('useKeyWorkspaceCopy', () => {
  it.each([
    ['zh', simplified],
    ['zh-CN', simplified],
    ['zh-Hant-HK', { concurrent: '並行', showDetails: '展開詳情', recordedTotal: '累計實扣（保留記錄）' }],
    ['en', { concurrent: 'Concurrent', showDetails: 'Show details', recordedTotal: 'Recorded total' }],
  ])('uses the copy for %s', (locale, expected) => {
    expect(readCopy(locale)).toMatchObject(expected)
  })
})
