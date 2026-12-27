import { afterEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import CodexQuickConfigModal from '../CodexQuickConfigModal.vue'
import type { CodexQuickConfigSelection } from '../keyConnection'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ locale: { value: 'en' }, t: (key: string) => key }) }))
enableAutoUnmount(afterEach)
afterEach(() => vi.unstubAllGlobals())

const manifest = (slug: string) => JSON.stringify({ models: [{ slug }] })
function render(platform: 'openai' | 'anthropic', selection?: CodexQuickConfigSelection) {
  return mount(CodexQuickConfigModal, {
    props: { show: true, apiKey: 'fixture-private', baseUrl: 'https://gateway.invalid', platform, selection },
    global: { stubs: { Icon: true, BaseDialog: { template: '<div v-if="show"><slot /></div>', props: ['show'] } } },
  })
}

describe('Codex quick configuration', () => {
  it('checks the routed script’s fixed model even without catalog export, then reuses it for file mode', async () => {
    const read = vi.fn().mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ ok: true, text: async () => manifest('claude-opus-5-5') })
      .mockResolvedValueOnce({ ok: true, text: async () => manifest('claude-sonnet-4-6') })
    vi.stubGlobal('fetch', read)
    const view = render('anthropic')
    await flushPromises()
    expect(view.find('pre').exists()).toBe(false)
    const retry = () => view.get('[data-testid="quick-config-retry"]').trigger('click')
    await retry()
    await flushPromises()
    expect(view.find('pre').exists()).toBe(false)
    expect(view.get('[role="alert"]').text()).toContain('claude-sonnet-4-6')
    await retry()
    await flushPromises()
    expect(view.get('[data-testid="quick-config-download"]').attributes('disabled')).toBeUndefined()
    expect(view.get('pre').text()).not.toContain('codex-models.json')
    await view.get('[data-testid="quick-config-import-catalog"]').setValue(true)
    expect(view.get('pre').text()).toContain('codex-models.json')
    expect(read).toHaveBeenCalledTimes(3)
  })

  it.each([
    ['openai', 'gpt-6-luna', 'gpt-5.5'],
    ['anthropic', 'claude-sonnet-5-5', 'claude-sonnet-4-6'],
  ] as const)('does not substitute a default for a missing %s selection', (platform, model, fallback) => {
    const read = vi.fn()
    vi.stubGlobal('fetch', read)
    const view = render(platform, { model, catalogMode: 'remote',
      catalog: { content: manifest(fallback), modelCount: 1, responseBytes: 52 } })
    expect(read).not.toHaveBeenCalled()
    expect(view.get('[role="alert"]').text()).toContain(model)
    expect(view.find('pre').exists()).toBe(false)
    expect(view.find('[data-testid="quick-config-copy"]:enabled').exists()).toBe(false)
    expect(view.find('[data-testid="quick-config-download"]:enabled').exists()).toBe(false)
  })
})
