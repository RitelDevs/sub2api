import { describe, expect, it } from 'vitest'
import enConsole from '@/i18n/locales/en/console'
import enPersonal from '@/i18n/locales/en/personal'
import zhConsole from '@/i18n/locales/zh/console'
import zhPersonal from '@/i18n/locales/zh/personal'
import hkConsole from '@/i18n/locales/zh-Hant-HK/console'
import hkPersonal from '@/i18n/locales/zh-Hant-HK/personal'
import { chartMetrics } from '@/components/user/usageAnalytics'

describe('personal usage catalogue', () => {
  it.each([
    ['zh', zhPersonal, zhConsole, '用量', '失败诊断'],
    ['zh-Hant-HK', hkPersonal, hkConsole, '用量', '失敗診斷'],
    ['en', enPersonal, enConsole, 'Usage', 'Failures'],
  ] as const)('resolves the same usage labels in both %s scopes', (_, personal, consoleScope, title, failures) => {
    for (const catalogue of [personal, consoleScope]) {
      expect(catalogue.usage.personal).toMatchObject({ title, failures })
      for (const metric of chartMetrics) expect(catalogue.usage.personal.breakdown[metric]).toBeTruthy()
      expect(catalogue.usageApi.title).toBeTruthy()
      expect(catalogue.usage.troubleshooting.errorBilling).toBeTruthy()
    }
    expect(consoleScope.usage.personal).toEqual(personal.usage.personal)
    expect(Object.keys(personal.usage.personal).sort()).toEqual(Object.keys(enPersonal.usage.personal).sort())
  })
})
