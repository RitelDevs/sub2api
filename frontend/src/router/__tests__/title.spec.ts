import { describe, expect, it, vi } from 'vitest'
import { PURCHASE_ROUTE_NAME, resolveDocumentTitle, resolveRouteDocumentTitle, resolveRouteMetaKeys } from '@/router/title'

// 语言包在测试环境是懒加载的，这里只提供本文件用到的几个 key，其余原样返回 key（触发 meta.title 回退）。
vi.mock('@/i18n', () => {
  const messages: Record<string, string> = {
    'nav.recharge': '充值',
    'nav.subscribe': '订阅',
    'nav.buySubscription': '充值/订阅',
  }
  return { i18n: { global: { locale: { value: 'en' }, t: (key: string) => messages[key] ?? key } } }
})

describe('resolveDocumentTitle', () => {
  it('路由存在标题时，使用“路由标题 - 站点名”格式', () => {
    expect(resolveDocumentTitle('Usage Records', 'My Site')).toBe('Usage Records - My Site')
  })

  it('路由无标题时，回退到站点名', () => {
    expect(resolveDocumentTitle(undefined, 'My Site')).toBe('My Site')
  })

  it('站点名为空时，回退默认站点名', () => {
    expect(resolveDocumentTitle('Dashboard', '')).toBe('Dashboard - Sub2API')
    expect(resolveDocumentTitle(undefined, '   ')).toBe('Sub2API')
  })
})

describe('resolveRouteDocumentTitle', () => {
  it('follows the admin usage page selection rather than the legacy records metadata', () => {
    const route = { name: 'AdminUsage', path: '/admin/usage', params: {}, meta: { title: 'Usage Records' }, query: { view: 'analysis' } }
    expect(resolveRouteDocumentTitle(route, 'Ritel.SI')).toBe('Usage analytics - Ritel.SI')
    expect(resolveRouteDocumentTitle({ ...route, query: { view: 'records' } }, 'Ritel.SI')).toBe('Request records - Ritel.SI')
    expect(resolveRouteDocumentTitle({ ...route, path: '/usage' }, 'Ritel.SI', [], { observer: true })).toBe('Usage analytics - Ritel.SI')
  })

  it('自定义页面菜单加载后，使用菜单名称作为标题', () => {
    const route = {
      name: 'CustomPage',
      params: { id: 'scheduler' },
      meta: {
        title: 'Custom Page'
      }
    }

    expect(resolveRouteDocumentTitle(route, 'EzouAPI')).toBe('Custom Page - EzouAPI')
    expect(resolveRouteDocumentTitle(route, 'EzouAPI', [
      {
        id: 'scheduler',
        label: '账号调度器',
        icon_svg: '',
        url: 'https://example.com',
        visibility: 'admin',
        sort_order: 0
      }
    ])).toBe('账号调度器 - EzouAPI')
  })

  it('自定义页面标题跟随界面语言并兼容旧名称字段', async () => {
    const route = { name: 'CustomPage', params: { id: 'recharge' }, meta: { title: 'Custom Page' } }
    const menu = [{
      id: 'recharge',
      label: '旧版本名称',
      label_zh: '充值中心',
      label_en: 'Recharge',
      icon_svg: '',
      url: 'https://example.com',
      visibility: 'user' as const,
      sort_order: 0,
    }]

    expect(resolveRouteDocumentTitle(route, 'EzouAPI', menu)).toBe('Recharge - EzouAPI')
    const { i18n } = await import('@/i18n')
    i18n.global.locale.value = 'zh'
    expect(resolveRouteDocumentTitle(route, 'EzouAPI', menu)).toBe('充值中心 - EzouAPI')
    expect(resolveRouteDocumentTitle(route, 'EzouAPI', [{ ...menu[0], label_zh: '', label_en: '', label: 'Legacy' }]))
      .toBe('Legacy - EzouAPI')
  })
})

describe('resolveRouteMetaKeys', () => {
  const purchaseRoute = {
    name: PURCHASE_ROUTE_NAME,
    meta: { titleKey: 'nav.buySubscription', descriptionKey: 'purchase.description' }
  }

  it('默认（充值 & 订阅或未知）沿用路由 meta 的标题/描述 key', () => {
    expect(resolveRouteMetaKeys(purchaseRoute)).toEqual({
      titleKey: 'nav.buySubscription',
      descriptionKey: 'purchase.description'
    })
    expect(resolveRouteMetaKeys(purchaseRoute, { billingMode: 'recharge_and_subscription' })).toEqual({
      titleKey: 'nav.buySubscription',
      descriptionKey: 'purchase.description'
    })
  })

  it.each([
    ['recharge_only', 'nav.recharge', 'purchase.rechargeDescription'],
    ['subscription_only', 'nav.subscribe', 'purchase.subscriptionDescription']
  ] as const)('%s 时 /purchase 切换为对应的单一文案', (billingMode, titleKey, descriptionKey) => {
    expect(resolveRouteMetaKeys(purchaseRoute, { billingMode })).toEqual({ titleKey, descriptionKey })
  })

  it('站点类型不影响其他路由', () => {
    const route = { name: 'Subscriptions', meta: { titleKey: 'userSubscriptions.title' } }
    expect(resolveRouteMetaKeys(route, { billingMode: 'recharge_only' })).toEqual({
      titleKey: 'userSubscriptions.title',
      descriptionKey: undefined
    })
  })
})

describe('resolveRouteDocumentTitle 站点类型', () => {
  const purchaseRoute = {
    name: PURCHASE_ROUTE_NAME,
    params: {},
    meta: { title: 'Purchase Subscription', titleKey: 'nav.buySubscription' }
  }

  it.each([
    ['recharge_only', '充值 - EzouAPI'],
    ['subscription_only', '订阅 - EzouAPI'],
    ['recharge_and_subscription', '充值/订阅 - EzouAPI']
  ] as const)('%s 时 document.title 为 %s', (billingMode, expected) => {
    expect(resolveRouteDocumentTitle(purchaseRoute, 'EzouAPI', [], { billingMode })).toBe(expected)
  })
})
