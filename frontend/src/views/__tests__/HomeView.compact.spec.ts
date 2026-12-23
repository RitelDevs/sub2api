import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, RouterLinkStub } from '@vue/test-utils'

import HomeView from '../HomeView.vue'

const copyToClipboard = vi.hoisted(() => vi.fn())
vi.mock('@/composables/useClipboard', () => ({ useClipboard: () => ({ copied: false, copyToClipboard }) }))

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
  // The header action and the hero button have to agree; the logo and models links are not actions.
  const actions = wrapper.get('[data-testid="compact-home"]').findAllComponents(RouterLinkStub).map(link => link.props('to')).filter(to => !['/home', '/model-plaza'].includes(to as string))
  expect(new Set(actions).size).toBe(1)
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

  it('links directly to key usage and copies the selected sample without changing the endpoint', async () => {
    const wrapper = mountHome({ api_base_url: 'https://example.invalid/tenant/v1/' })
    expect(wrapper.get('.developer-text').getComponent(RouterLinkStub).props('to')).toBe('/key-usage')
    await wrapper.get('.sample button:last-child[role="radio"]').trigger('click')
    await wrapper.get('.copy-code').trigger('click')
    expect(copyToClipboard).toHaveBeenLastCalledWith(expect.stringContaining('curl https://example.invalid/tenant/v1/models'))
    expect(wrapper.get('.endpoint code').text()).toBe('https://example.invalid/tenant/v1/')
    wrapper.unmount()
  })

  it('renders custom HTML ahead of compact mode', () => {
    const wrapper = mountHome({
      compact_home_enabled: true,
      home_content: '<section id="custom-home">Custom home</section>',
    })

    expect(wrapper.get('#custom-home').text()).toBe('Custom home')
    expect(wrapper.find('[data-testid="compact-home"]').exists()).toBe(false)
  })

  it('renders custom URL content ahead of compact mode', () => {
    const wrapper = mountHome({
      compact_home_enabled: true,
      home_content: ' https://example.com/home ',
    })

    expect(wrapper.get('iframe').attributes('src')).toBe('https://example.com/home')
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

  it('links unauthenticated visitors to login', () => {
    expect(compactDestination(mountHome({ compact_home_enabled: true }))).toBe('/login')
  })

  it('links authenticated users to their dashboard', () => {
    authStore.isAuthenticated = true

    expect(compactDestination(mountHome({ compact_home_enabled: true }))).toBe('/dashboard')
  })

  it('sends observers to accounts from every primary home action', () => {
    authStore.isAuthenticated = true
    authStore.isObserver = true
    const wrapper = mountHome({ model_plaza_enabled: false })
    const actions = wrapper.findAllComponents(RouterLinkStub).filter(link => link.classes().includes('btn-primary')).map(link => link.props('to'))
    expect(actions).toHaveLength(3)
    expect(new Set(actions)).toEqual(new Set(['/admin/accounts']))
  })

  it('links administrators to the admin dashboard', () => {
    authStore.isAuthenticated = true
    authStore.isAdmin = true

    const wrapper = mountHome({ compact_home_enabled: true })
    expect(compactDestination(wrapper)).toBe('/admin/dashboard')
    expect(authStore.checkAuth).not.toHaveBeenCalled()
    expect(appStore.fetchPublicSettings).not.toHaveBeenCalled()
  })

  it('shows the model plaza link to anonymous visitors when public access is enabled', () => {
    const wrapper = mountHome({
      compact_home_enabled: true,
      model_plaza_enabled: true,
      model_plaza_require_auth: false,
    })

    expect(modelPlazaDestination(wrapper)).toBe('/model-plaza')
  })

  it('hides the model plaza link from anonymous visitors when sign-in is required', () => {
    const wrapper = mountHome({
      compact_home_enabled: true,
      model_plaza_enabled: true,
      model_plaza_require_auth: true,
    })

    expect(modelPlazaDestination(wrapper)).toBeUndefined()
  })

  it('shows the model plaza link to authenticated visitors when sign-in is required', () => {
    authStore.isAuthenticated = true

    const wrapper = mountHome({
      compact_home_enabled: true,
      model_plaza_enabled: true,
      model_plaza_require_auth: true,
    })

    expect(modelPlazaDestination(wrapper)).toBe('/model-plaza')
  })

  it('shows the model plaza link in the default home header', () => {
    const wrapper = mountHome({
      model_plaza_enabled: true,
      model_plaza_require_auth: false,
    })

    expect(modelPlazaDestination(wrapper)).toBe('/model-plaza')
  })

  it('hides the model plaza link when the feature is disabled', () => {
    const wrapper = mountHome({
      compact_home_enabled: true,
      model_plaza_enabled: false,
      model_plaza_require_auth: false,
    })

    expect(modelPlazaDestination(wrapper)).toBeUndefined()
  })
})
