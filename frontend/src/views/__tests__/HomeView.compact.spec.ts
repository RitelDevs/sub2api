import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { mount, RouterLinkStub } from '@vue/test-utils'

import HomeView from '../HomeView.vue'

const copyToClipboard = vi.hoisted(() => vi.fn())
vi.mock('@/composables/useClipboard', () => ({ useClipboard: () => ({ copied: ref(false), copyToClipboard }) }))

const { appStore, authStore } = vi.hoisted(() => ({
  appStore: {
    cachedPublicSettings: {} as Record<string, unknown>,
    siteName: 'Fallback site',
    siteLogo: '',
    docUrl: '',
    publicSettingsLoaded: true,
    fetchPublicSettings: vi.fn(),
  },
  authStore: {
    isAuthenticated: false,
    isAdmin: false,
    isObserver: false,
    user: null as { email?: string } | null,
    checkAuth: vi.fn(),
  },
}))

vi.mock('@/stores', () => ({
  useAppStore: () => appStore,
  useAuthStore: () => authStore,
}))

vi.mock('@/stores/app', () => ({
  useAppStore: () => appStore,
}))

vi.mock('vue-i18n', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-i18n')>()
  return {
    ...actual,
    useI18n: () => ({ t: (key: string) => key }),
  }
})

function mountHome(settings: Record<string, unknown> = {}) {
  appStore.cachedPublicSettings = {
    site_name: 'Test site',
    site_subtitle: 'Test subtitle',
    ...settings,
  }

  return mount(HomeView, {
    global: {
      stubs: {
        RouterLink: RouterLinkStub,
        LocaleSwitcher: { template: '<div data-testid="locale-switcher" />' },
        Icon: { template: '<span data-testid="icon" />' },
      },
    },
  })
}

function compactDestination(wrapper: ReturnType<typeof mountHome>) {
  // With registration closed, the hero is the sole sign-in or dashboard link.
  const actions = wrapper.get('[data-testid="compact-home"]').findAllComponents(RouterLinkStub).map(link => link.props('to')).filter(to => !['/home', '/model-plaza'].includes(to as string))
  expect(actions).toHaveLength(1)
  return actions[0]
}

function modelPlazaDestination(wrapper: ReturnType<typeof mountHome>) {
  return wrapper
    .findAllComponents(RouterLinkStub)
    .find((link) => link.props('to') === '/model-plaza')
    ?.props('to')
}

describe('HomeView compact mode', () => {
  beforeEach(() => {
    authStore.isAuthenticated = false
    authStore.isAdmin = false
    authStore.isObserver = false
    authStore.user = null
    authStore.checkAuth.mockClear()
    appStore.fetchPublicSettings.mockClear()
    localStorage.clear()
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: false } as MediaQueryList)
  })

  it('copies only the displayed endpoint and omits the action in compact mode', async () => {
    const endpoint = 'https://example.invalid/tenant/v1'
    const wrapper = mountHome({ api_base_url: endpoint })
    expect(wrapper.get('.endpoint code').text()).toBe(endpoint)
    await wrapper.get('.home-api-copy').trigger('click')
    expect(copyToClipboard).toHaveBeenCalledWith(endpoint)
    wrapper.unmount()
    expect(mountHome({ compact_home_enabled: true }).find('.home-api-copy').exists()).toBe(false)
  })

  it('links to key usage and copies each tool’s endpoint and code with the tenant prefix', async () => {
    const wrapper = mountHome({ api_base_url: 'https://example.invalid/tenant/v1/' })
    expect(wrapper.get('.developer-text').getComponent(RouterLinkStub).props('to')).toBe('/key-usage')
    await wrapper.findAll('.sample [role="radio"]')[1]!.trigger('click')
    expect(wrapper.get('.endpoint code').text()).toBe('https://example.invalid/tenant')
    await wrapper.get('.home-api-copy').trigger('click')
    expect(copyToClipboard).toHaveBeenLastCalledWith('https://example.invalid/tenant')
    await wrapper.get('.copy-code').trigger('click')
    expect(copyToClipboard).toHaveBeenLastCalledWith(expect.stringContaining('ANTHROPIC_BASE_URL="https://example.invalid/tenant"'))
    await wrapper.get('.sample button:last-child[role="radio"]').trigger('click')
    await wrapper.get('.copy-code').trigger('click')
    expect(copyToClipboard).toHaveBeenLastCalledWith(expect.stringContaining('curl https://example.invalid/tenant/v1/models'))
    expect(wrapper.get('.endpoint code').text()).toBe('https://example.invalid/tenant/v1/')
    wrapper.unmount()
  })

  it.each([
    { kind: 'HTML', content: '<section id="custom-home">Custom home</section>', selector: '#custom-home', check: (el: Element) => el.textContent, expected: 'Custom home' },
    { kind: 'URL content', content: ' https://example.com/home ', selector: 'iframe', check: (el: Element) => el.getAttribute('src'), expected: 'https://example.com/home' },
  ])('renders custom $kind ahead of compact mode', ({ content, selector, check, expected }) => {
    const wrapper = mountHome({ compact_home_enabled: true, home_content: content })

    expect(check(wrapper.get(selector).element)).toBe(expected)
    expect(wrapper.find('[data-testid="compact-home"]').exists()).toBe(false)
  })

  it('treats whitespace-only custom content as empty and selects compact mode', () => {
    const wrapper = mountHome({ compact_home_enabled: true, home_content: ' \n\t ' })

    expect(wrapper.get('[data-testid="compact-home"] h1').text()).toBe('home.heroTitle')
    expect(wrapper.find('.endpoint').exists()).toBe(false)
  })

  it.each([undefined, false])('selects the default home when compact mode is %s', (enabled) => {
    const settings = enabled === undefined ? {} : { compact_home_enabled: enabled }
    const wrapper = mountHome(settings)

    expect(wrapper.find('[data-testid="compact-home"]').exists()).toBe(false)
    expect(wrapper.get('.endpoint code').text()).toBe('https://api.ritel.si/v1')
  })

  it('keeps all logo images pinned when public settings contain an executable URL', () => {
    const wrapper = mountHome({ compact_home_enabled: true, site_logo: 'javascript:alert(1)' })
    const logos = wrapper.findAll('img')
    expect(logos.length).toBeGreaterThan(0)
    for (const logo of logos) expect(logo.attributes('src')).toMatch(/^\/brand\/logo\/[\w-]+\.svg$/)
  })

  it.each([
    { visitor: 'unauthenticated visitors', auth: {}, destination: '/login' },
    { visitor: 'authenticated users', auth: { isAuthenticated: true }, destination: '/dashboard' },
    { visitor: 'administrators', auth: { isAuthenticated: true, isAdmin: true }, destination: '/admin/dashboard' },
  ])('links $visitor to $destination', ({ auth, destination }) => {
    Object.assign(authStore, auth)

    expect(compactDestination(mountHome({ compact_home_enabled: true }))).toBe(destination)
    expect(authStore.checkAuth).not.toHaveBeenCalled()
    expect(appStore.fetchPublicSettings).not.toHaveBeenCalled()
  })

  it.each([true, false])('offers each enabled destination once, with registration as the primary action (compact=%s)', compact => {
    const wrapper = mountHome({
      compact_home_enabled: compact, registration_enabled: true, model_plaza_enabled: true,
      public_transit_page_enabled: true, doc_url: 'https://docs.example.test/'
    })
    const links = wrapper.findAllComponents(RouterLinkStub).map(link => link.props('to'))
    expect(links.sort()).toEqual(['/home', '/login', '/register', '/model-plaza', '/public/transit', ...(compact ? [] : ['/key-usage'])].sort())
    expect(wrapper.get('.hero-actions').getComponent(RouterLinkStub).props('to')).toBe('/register')
    expect(wrapper.findAll('.btn-primary')).toHaveLength(1)
    expect(wrapper.findAll('a[href="https://docs.example.test/"]')).toHaveLength(1)
    expect(wrapper.find('a[href="https://images.ritel.si"]').exists()).toBe(!compact)
    expect(wrapper.get('.hero-text p').text()).toBe('Test subtitle')
    wrapper.unmount()
  })

  it('keeps registration out of backend mode and suppresses unsafe documentation URLs', () => {
    const wrapper = mountHome({ compact_home_enabled: true, backend_mode_enabled: true, registration_enabled: true, doc_url: 'javascript:alert(1)' })
    expect(compactDestination(wrapper)).toBe('/login')
    expect(wrapper.find('a[href]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('sends observers directly to accounts from the single primary action', () => {
    authStore.isAuthenticated = true
    authStore.isObserver = true
    const wrapper = mountHome({ registration_enabled: true, model_plaza_enabled: false })
    const actions = wrapper.findAllComponents(RouterLinkStub).filter(link => link.classes().includes('btn-primary')).map(link => link.props('to'))
    expect(actions).toHaveLength(1)
    expect(wrapper.findAllComponents(RouterLinkStub).map(link => link.props('to'))).toEqual(['/home', '/admin/accounts', '/key-usage'])
    expect(new Set(actions)).toEqual(new Set(['/admin/accounts']))
  })

  it.each([
    { compact: true, enabled: true, requireAuth: false, signedIn: false, visible: true },
    { compact: true, enabled: true, requireAuth: true, signedIn: false, visible: false },
    { compact: true, enabled: true, requireAuth: true, signedIn: true, visible: true },
    { compact: false, enabled: true, requireAuth: false, signedIn: false, visible: true },
    { compact: true, enabled: false, requireAuth: false, signedIn: false, visible: false },
  ])('offers the model plaza link: $visible (compact=$compact, enabled=$enabled, requireAuth=$requireAuth, signedIn=$signedIn)', ({ compact, enabled, requireAuth, signedIn, visible }) => {
    authStore.isAuthenticated = signedIn

    const wrapper = mountHome({ compact_home_enabled: compact, model_plaza_enabled: enabled, model_plaza_require_auth: requireAuth })

    expect(modelPlazaDestination(wrapper)).toBe(visible ? '/model-plaza' : undefined)
  })
})
