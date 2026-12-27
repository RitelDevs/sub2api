// @vitest-environment node
import { describe, expect, it } from 'vitest'
import zh from '@/i18n/locales/zh'
import en from '@/i18n/locales/en'
import hk from '@/i18n/locales/zh-Hant-HK'
import fields from '../adminSettingsIndex'
import { buildFeatureSearchEntries, searchFeatures } from '../featureSearch'
import { hasSettingsSearch, SETTINGS_SECTIONS, SETTINGS_TABS, settingsLocation, withSettingsSearch } from '../settingsSearch'

function translate(messages: unknown, key: string): string {
  const value = key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], messages)
  expect(typeof value, key).toBe('string')
  return value as string
}

describe('settings feature search', () => {
  const navigation = [{ path: '#system', label: 'Console', expandOnly: true, children: [{ path: '/admin/settings', label: 'Settings' }] }]

  it('covers the split panels and their list controls with unique, public destinations', () => {
    const ids = fields.map(field => field.id).filter(Boolean)
    expect(new Set(ids).size).toBe(ids.length)
    expect(new Set(fields.map(field => field.tab))).toEqual(new Set(SETTINGS_TABS))
    expect(fields.filter(field => field.section && !SETTINGS_SECTIONS.some(section => section.id === field.section && section.tab === field.tab))).toEqual([])
    expect(ids).toEqual(expect.arrayContaining([
      'emailCodeProtection.ip_max', 'qualityOps.title', 'nav.proxies', 'cache_rate.label',
      'features.supportTickets.maxOpen', 'openai_advanced_scheduler_weight_priority',
      'admin.settings.openaiWebSocketIngress.modes.auto.title', 'admin.backup.imageStorage.bucket',
    ]))
    expect(ids).not.toContain('features.affiliate.batchModal.title')
    expect(ids).not.toContain('webSearchEmulation.testResultTitle')
    expect(JSON.stringify(fields)).not.toMatch(/smtp\.example\.com|form\.|theme_primary|Placeholder/)
  })

  it('finds translated field names and descriptions across all locales, without exposing IDs or input values', () => {
    for (const [locale, messages, queries] of [
      ['zh', zh, ['SMTP 端口', '显示在邮件和页面标题中', '发件人邮箱', '存储桶', '邀请返利比例']],
      ['zh-Hant-HK', hk, ['SMTP 端口', '顯示在電郵和頁面標題中', '發件人電郵', '存儲桶', '邀請返利比例']],
      ['en', en, ['SMTP Port', 'Displayed in emails and page titles', 'From Email', 'Bucket', 'Affiliate Rebate Rate']],
    ] as const) {
      const entries = buildFeatureSearchEntries(withSettingsSearch(navigation, key => translate(messages, key), locale, 'v1', fields))
      const ids = ['smtp.port', 'site.siteName', 'smtp.fromEmail', 'admin.backup.s3.bucket', 'features.affiliate.rebateRate']
      queries.forEach((query, index) => {
        expect(searchFeatures(entries, query).some(entry => entry.path.includes(`&field=${ids[index]}`)), query).toBe(true)
      })
      expect(entries.find(entry => entry.path.includes('&field=admin.backup.s3.bucket'))?.group).toContain('S3')
      expect(searchFeatures(entries, '').some(entry => entry.path.includes('&field='))).toBe(false)
      expect(searchFeatures(entries, 'field=site.siteName')).toEqual([])
      expect(entries.some(entry => entry.keywords.includes('smtp.example.com'))).toBe(false)
      expect(entries.some(entry => entry.path.includes('&field=features.modelPlaza.performance'))).toBe(false)
      expect(entries.some(entry => entry.path.includes('&field=features.modelPlaza.officialCurrency'))).toBe(true)
    }
  })

  it('limits the index to navigable settings and ranks a matching hint ahead of a section keyword', () => {
    expect(hasSettingsSearch(navigation)).toBe(true)
    const denied = [{ path: '/admin/settings', label: 'Settings', expandOnly: true }, { path: '/dashboard', label: 'Home' }]
    expect(hasSettingsSearch(denied)).toBe(false)
    const forbidden = () => { throw new Error('called a settings translator outside the permitted tree') }
    expect(buildFeatureSearchEntries(withSettingsSearch(denied, forbidden, 'zh', 'v2', fields))).toHaveLength(1)
    const entries = buildFeatureSearchEntries(withSettingsSearch(navigation, key => translate(zh, key), 'zh', 'v2', fields))
    expect(searchFeatures(entries, '仅在模型广场 V2 生效')[0]?.path).toContain('&field=features.modelPlaza.performance')
    expect(entries.some(entry => entry.path.includes('&field=features.modelPlaza.officialCurrency'))).toBe(false)
  })

  it('indexes model plaza group performance only for V2 in both languages', () => {
    for (const [locale, messages, query] of [
      ['zh', zh, '展示分组性能'],
      ['en', en, 'group performance'],
    ] as const) {
      const matches = (mode?: 'v1' | 'v2') => searchFeatures(buildFeatureSearchEntries(withSettingsSearch([
        { path: '/admin/settings', label: 'Settings' }
      ], key => translate(messages, key), locale, mode)), query)
        .some(item => item.path === '/admin/settings?tab=features#settings-section-features-model-plaza')
      expect(matches()).toBe(false)
      expect(matches('v1')).toBe(false)
      expect(matches('v2')).toBe(true)
    }
  })

  it('finds QQ configuration labels in both languages without reading setting values', () => {
    for (const [locale, messages, queries] of [
      ['zh', zh, ['QQ', '腾讯', 'QQ 互联', 'AppID', 'AppKey', '应用密钥', '回调地址']],
      ['en', en, ['QQ', 'Tencent', 'QQ Connect', 'AppID', 'AppKey', 'App Key', 'callback']]
    ] as const) {
      const entries = buildFeatureSearchEntries(withSettingsSearch([
        { path: '/admin/settings', label: 'Settings' }
      ], key => translate(messages, key), locale))
      for (const query of queries) {
        expect(searchFeatures(entries, query).some(item => item.path === '/admin/settings?tab=security#settings-section-qq-connect'), query).toBe(true)
      }
    }
    expect(settingsLocation('general', '#settings-section-qq-connect')).toEqual({
      tab: 'security', anchor: 'settings-section-qq-connect', linked: true
    })
  })

  it('finds risk switches in both languages even when the business page is absent', () => {
    for (const [locale, messages, queries] of [
      ['zh', zh, ['风控', 'cyber', '会话自动屏蔽', '屏蔽时长', '严格要求明确会话身份']],
      ['en', en, ['risk', 'cyber']]
    ] as const) {
      const entries = buildFeatureSearchEntries(withSettingsSearch([
        { path: '/admin/settings', label: '系统设置' }
      ], key => translate(messages, key), locale))
      for (const query of queries) {
        expect(searchFeatures(entries, query).some(item => item.path === '/admin/settings?tab=features#settings-section-features-risk-control'), query).toBe(true)
      }
      expect(entries.some(item => item.path === '/admin/risk-control')).toBe(false)
      expect(withSettingsSearch([{ path: '/admin/users', label: '用户' }], key => translate(messages, key), locale)[0]?.children).toBeUndefined()
    }
  })

  it('finds the usage cache rate switches from the usage records card', () => {
    for (const [locale, messages, query] of [
      ['zh', zh, '缓存率'],
      ['en', en, 'cache rate'],
    ] as const) {
      const entries = buildFeatureSearchEntries(withSettingsSearch([
        { path: '/admin/settings', label: 'Settings' }
      ], key => translate(messages, key), locale))
      expect(searchFeatures(entries, query).some(item => item.path === '/admin/settings?tab=gateway#settings-section-usage-records'), query).toBe(true)
    }
  })

  it('validates locations and prefers the target card tab over a conflicting query', () => {
    expect(settingsLocation('security', '#settings-section-features-risk-control').tab).toBe('features')
    expect(settingsLocation(['features'], '#unknown')).toEqual({ tab: 'general', anchor: undefined, linked: false })
    expect(settingsLocation('email', '')).toEqual({ tab: 'email', anchor: undefined, linked: true })
  })
})
