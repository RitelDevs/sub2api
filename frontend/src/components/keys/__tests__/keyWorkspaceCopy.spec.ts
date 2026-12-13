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

describe('useKeyWorkspaceCopy', () => {
  it('uses Simplified Chinese for zh and zh-CN', () => {
    expect(readCopy('zh')).toMatchObject({ concurrent: '并发', showDetails: '展开详情', recordedTotal: '累计实扣（保留记录）' })
    expect(readCopy('zh-CN')).toMatchObject({ concurrent: '并发', showDetails: '展开详情', recordedTotal: '累计实扣（保留记录）' })
  })

  it('uses Traditional Chinese for zh-Hant-HK', () => {
    expect(readCopy('zh-Hant-HK')).toMatchObject({ concurrent: '並行', showDetails: '展開詳情', recordedTotal: '累計實扣（保留記錄）' })
  })

  it('uses English for en', () => {
    expect(readCopy('en')).toMatchObject({ concurrent: 'Concurrent', showDetails: 'Show details', recordedTotal: 'Recorded total' })
  })
})
