import { describe, expect, it, vi } from 'vitest'
import { createLocaleScopeLoader, resolveRouteLocaleScopes } from '../scopes'
import en from '../locales/en'
import zh from '../locales/zh'
import hk from '../locales/zh-Hant-HK'
import enCore from '../locales/en/core'
import zhCore from '../locales/zh/core'
import hkCore from '../locales/zh-Hant-HK/core'
import enConsole from '../locales/en/console'
import zhConsole from '../locales/zh/console'
import enPersonal from '../locales/en/personal'
import zhPersonal from '../locales/zh/personal'
import hkPersonal from '../locales/zh-Hant-HK/personal'
import hkConsole from '../locales/zh-Hant-HK/console'
import enAdmin from '../locales/en/adminLazy'
import zhAdmin from '../locales/zh/adminLazy'
import hkAdmin from '../locales/zh-Hant-HK/adminLazy'

function leaves(value: Record<string, unknown>, prefix = ''): [string, unknown][] {
  return Object.entries(value).flatMap(([key, child]) => {
    const path = prefix ? `${prefix}.${key}` : key
    return child && typeof child === 'object' ? leaves(child as Record<string, unknown>, path) : [[path, child]]
  })
}

describe('locale scope loading', () => {
  it('keeps public boot small and covers new customer routes, observers and administrator shells', () => {
    expect(resolveRouteLocaleScopes('/login', false, false)).toEqual(['core'])
    for (const path of ['/connect', '/billing', '/model-plaza', '/payment/result', '/my-sites', '/qqbot/bind']) {
      expect(resolveRouteLocaleScopes(path, false, false)).toEqual(['core', 'console'])
    }
    for (const path of ['/dashboard', '/keys', '/usage']) {
      expect(resolveRouteLocaleScopes(path, false, false)).toEqual(['core', 'personal'])
      expect(resolveRouteLocaleScopes(path, true, false)).toEqual(['core', 'personal'])
      expect(resolveRouteLocaleScopes(path, true, true)).toEqual(['core', 'console', 'admin'])
    }
  })

  it('includes personal dialogs, search and filters in all languages without loading unrelated tools', () => {
    const expectedKeys = leaves(enPersonal).map(([key]) => key).sort()
    for (const [personal, full] of [[enPersonal, enConsole], [zhPersonal, zhConsole], [hkPersonal, hkConsole]]) {
      const labels = Object.fromEntries(leaves(personal))
      const all = Object.fromEntries(leaves(full))
      expect(Object.keys(labels).sort()).toEqual(expectedKeys)
      expect(Object.keys(labels).filter(key => labels[key] !== all[key])).toEqual([])
      for (const key of [
        'admin.usage.group', 'admin.groups.failedToLoad', 'admin.groups.rateLabel', 'admin.dashboard.tokenUsageTrend',
        'usage.errors.http200StreamFailure', 'keys.title', 'apiKeyModelPolicy.title', 'ipAudit.keyRisk.ackConfirm',
        'consoleFields.probePenaltyAdjustment', 'lottery.notificationsWithDraws', 'lottery.pendingPool',
        'mcp.title', 'securityRecords.title', 'supportTickets.title', 'teams.title', 'videoTasks.title',
        'supportTickets.form.subject', 'supportTickets.errors.SUPPORT_TICKET_TOO_MANY_OPEN', 'supportTickets.actionFailed',
        'profile.title', 'availableChannels.title', 'modelPlaza.title', 'companySites.title',
        'pelicanTests.self.managedKey', 'pelicanTests.self.deleteKey',
        'apps.grants', 'apps.managed', 'usageDiscount.viewYesterday', 'usageDiscount.siteRankSummary', 'usageDiscount.chartAlt',
      ]) {
        expect(labels[key], key).toBeTruthy()
      }
      for (const key of ['qqbot', 'consoleInline', 'batchImage', 'admin.proxies', 'admin.users.roles', 'ipAudit.sources', 'payment', 'siwc']) {
        expect(full).toHaveProperty(key)
        expect(personal).not.toHaveProperty(key)
      }
    }
  })

  it('preserves every catalogue leaf and all public and shared translations in every language', () => {
    for (const [full, core, consoleMessages, admin] of [[en, enCore, enConsole, enAdmin], [zh, zhCore, zhConsole, zhAdmin], [hk, hkCore, hkConsole, hkAdmin]]) {
      const complete = Object.fromEntries(leaves(full))
      expect(Object.fromEntries([...leaves(core), ...leaves(consoleMessages), ...leaves(admin)])).toEqual(complete)
      for (const [key, value] of leaves(core)) expect(complete[key], key).toEqual(value)
      expect(core).not.toHaveProperty('admin')
      expect(core).not.toHaveProperty('payment')
      expect(core).not.toHaveProperty('siwc')
      for (const key of [
        'auth.signIn', 'auth.wechatPayment.callbackTitle', 'nav.recharge', 'subscriptionProgress.viewDetails',
        'version.currentVersion', 'purchase.rechargeDescription', 'customPage.title', 'announcements.markRead', 'userSubscriptions.title',
      ]) {
        expect(core).toHaveProperty(key, complete[key])
      }
      expect(consoleMessages).not.toHaveProperty('admin.accounts')
      for (const feature of ['controlledExperiments', 'fundsLedger', 'priorityScheduling', 'profitOps', 'userRecharges']) {
        expect(consoleMessages).not.toHaveProperty(feature)
        expect(admin).toHaveProperty(`${feature}.title`)
      }
      for (const key of ['admin.users.roles.user', 'admin.usage.group', 'admin.dashboard.timeRange']) {
        expect(Object.fromEntries(leaves(consoleMessages))[key], key).toEqual(complete[key])
      }
    }
  })

  it.each([false, true])('keeps the displayed page translated until the router settles (success=%s)', async success => {
    const load = vi.fn().mockResolvedValue(undefined)
    const loader = createLocaleScopeLoader(load)
    await loader.ensure('zh', ['console'])
    await loader.ensure('zh', ['personal'], 'navigation')
    await loader.ensureActive('en')
    expect(load).toHaveBeenCalledWith('en', 'console')
    expect(load).toHaveBeenCalledWith('en', 'personal')

    loader.finishNavigation(success)
    await loader.ensureActive('zh-Hant-HK')
    expect(load).toHaveBeenCalledWith('zh-Hant-HK', success ? 'personal' : 'console')
    expect(load).not.toHaveBeenCalledWith('zh-Hant-HK', success ? 'console' : 'personal')
  })

  it('coalesces concurrent requests and retries rejected chunks without marking them loaded', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined)
    const loader = createLocaleScopeLoader(load)
    await expect(Promise.all([loader.ensure('en', ['core']), loader.ensure('en', ['core'])])).rejects.toThrow('offline')
    expect(load).toHaveBeenCalledTimes(1)
    await loader.ensure('en', ['core'])
    await loader.ensure('en', ['core'])
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('keeps a failed destination out of subsequent personal navigation and language switches', async () => {
    const load = vi.fn(async (_locale, scope) => {
      if (scope === 'console') throw new Error('Offline')
    })
    const loader = createLocaleScopeLoader(load)
    await loader.ensure('zh', ['core', 'personal'])
    await expect(loader.ensure('zh', ['core', 'console'])).rejects.toThrow('Offline')
    await loader.ensure('zh', ['core', 'personal'])
    await loader.ensureActive('en')
    expect(load).toHaveBeenCalledWith('en', 'personal')
    expect(load.mock.calls.filter(([, scope]) => scope === 'console')).toHaveLength(1)
  })

  it('does not block a personal page on a slow destination when switching languages', async () => {
    let finish!: () => void
    const load = vi.fn(async (locale, scope) => {
      if (locale === 'en' && scope === 'console') await new Promise<void>(resolve => { finish = resolve })
    })
    const loader = createLocaleScopeLoader(load)
    await loader.ensure('en', ['core', 'personal'])
    const destination = loader.ensure('en', ['core', 'console'])
    await loader.ensureActive('zh')
    expect(load).toHaveBeenCalledWith('zh', 'console')
    expect(load).toHaveBeenCalledWith('zh', 'personal')
    await loader.ensure('en', ['core', 'personal'])
    finish()
    await destination
    await loader.ensureActive('zh-Hant-HK')
    expect(load).toHaveBeenCalledWith('zh-Hant-HK', 'personal')
    expect(load).not.toHaveBeenCalledWith('zh-Hant-HK', 'console')
  })

  it('finishes scopes added by navigation while a language switch is pending', async () => {
    let release!: () => void
    const load = vi.fn(async (locale, scope) => {
      if (locale === 'zh' && scope === 'core') await new Promise<void>(resolve => { release = resolve })
    })
    const loader = createLocaleScopeLoader(load)
    const switchLanguage = loader.ensureActive('zh')
    await Promise.resolve()
    await loader.ensure('en', ['console', 'admin'])
    release()
    await switchLanguage
    expect(load).toHaveBeenCalledWith('zh', 'console')
    expect(load).toHaveBeenCalledWith('zh', 'admin')
  })
})
