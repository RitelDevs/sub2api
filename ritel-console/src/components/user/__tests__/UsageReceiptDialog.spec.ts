import { enableAutoUnmount, mount, RouterLinkStub } from '@vue/test-utils'
import { computed, nextTick, ref } from 'vue'
import { ConsoleNavSourceKey } from '@/navigation/consoleContext'
import { createI18n } from 'vue-i18n'
import { afterEach, describe, expect, it, vi } from 'vitest'
import enCore from '@/i18n/locales/en/core'
import en from '@/i18n/locales/en/personal'
import type { UsageLog } from '@/types'
import UsageReceiptDialog from '../UsageReceiptDialog.vue'

const copy = vi.hoisted(() => vi.fn())
vi.mock('@/composables/useClipboard', () => ({ useClipboard: () => ({ copyToClipboard: copy }) }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ cachedPublicSettings: {} }) }))
enableAutoUnmount(afterEach)

async function open(extra: Partial<UsageLog> = {}, paths = ref<string[]>([])) {
  const wrapper = mount(UsageReceiptDialog, {
    props: { detailsLink: () => '/usage' },
    global: {
      plugins: [createI18n({ legacy: false, locale: 'en', messages: { en: { ...enCore, ...en } } })],
      provide: { [ConsoleNavSourceKey as symbol]: { sections: computed(() => [{ tabs: paths.value.map(path => ({ path })) }]) } },
      stubs: { RouterLink: RouterLinkStub, BaseDialog: { template: '<div><slot /><slot name="footer" /></div>' } },
    },
  })
  wrapper.vm.show({
    id: 18, model: 'demo', created_at: '2026-12-21T03:12:00Z', request_id: 'req-usage-18',
    input_tokens: 80, image_input_tokens: 20, output_tokens: 30, image_output_tokens: 10,
    cache_creation_tokens: 15, cache_read_tokens: 5, actual_cost: .012, total_cost: .012,
    rate_multiplier: 1, ...extra,
  } as UsageLog)
  await nextTick()
  return wrapper
}

describe('request receipt', () => {
  it('links the public request model and exact key only while their destinations are available', async () => {
    const paths = ref(['/model-plaza?embedded=1', '/keys', '/usage?view=records'])
    const wrapper = await open({ model: 'Vendor/X+1:rev', response_model: 'internal-name', api_key_id: 37,
      api_key: { id: 37, name: 'Personal', key: 'private-fixture-91678' } as UsageLog['api_key'] }, paths)
    const links = () => wrapper.findAllComponents(RouterLinkStub).map(link => link.props('to'))
    expect(links()).toEqual([
      { path: '/model-plaza', query: { embedded: '1', model: 'Vendor/X+1:rev' } },
      { path: '/keys', query: { key: 37 } },
      '/usage',
    ])
    paths.value = []
    await nextTick()
    expect(links()).toEqual([])
    expect(wrapper.text()).toContain('Personal')
    expect(wrapper.text()).not.toContain('private-fixture-91678')
  })

  it('does not build a link from a mismatched key or an unsafe model hint', async () => {
    const paths = ref(['/model-plaza?embedded=1', '/keys'])
    const wrapper = await open({ api_key_id: 37, model: 'invalid#name',
      api_key: { id: 38, name: 'Other' } as UsageLog['api_key'] }, paths)
    expect(wrapper.findAllComponents(RouterLinkStub)).toHaveLength(0)
  })

  it('keeps private model values out of the receipt and price link', async () => {
    const paths = ref(['/model-plaza?embedded=1'])
    const wrapper = await open({ model: 'other/sk-private-receipt', response_model: 'vendor/private-91678',
      api_key: { id: 37, key: 'private-91678' } as UsageLog['api_key'] }, paths)
    expect(wrapper.findAllComponents(RouterLinkStub)).toHaveLength(0)
    expect(wrapper.html()).not.toMatch(/sk-private-receipt|private-91678/)
    expect(wrapper.get('header').text()).toContain('#18')
  })

  it('separates missing standard cost from an explicit zero while preserving the charge', async () => {
    const historical = await open({ total_cost: undefined, rate_multiplier: 0.5 })
    expect(historical.get('.receipt-pricing dt').text()).toBe('Standard price')
    expect(historical.get('.receipt-pricing dd').text()).toBe('—')
    expect(historical.get('footer strong').text()).toBe('$0.012')
    const free = await open({ total_cost: 0, actual_cost: 0, rate_multiplier: 0.5 })
    expect(free.get('.receipt-pricing dd').text()).toBe('$0.00')
  })

  it('falls back to the labeled usage number for a request ID containing a key', async () => {
    const wrapper = await open({ request_id: 'prefix-private-91678', api_key: { key: 'private-91678' } as UsageLog['api_key'] })
    expect(wrapper.get('.receipt-reference').text()).toContain('Usage record')
    expect(wrapper.get('.receipt-reference').text()).toContain('#18')
    expect(wrapper.html()).not.toContain('private-91678')
    expect(wrapper.find('[data-testid="copy-usage-request-id"]').exists()).toBe(false)
  })

  it('counts image tokens only once and copies only the usage request ID', async () => {
    const wrapper = await open()
    expect(wrapper.get('.receipt-labels').text()).toContain('130')
    expect(wrapper.findAll('.token-count').map(node => node.text())).toEqual(['60', '20', '15', '5', '20', '10'])
    await wrapper.get('[data-testid="copy-usage-request-id"]').trigger('click')
    expect(copy).toHaveBeenCalledWith('req-usage-18')
  })

  it('omits an inconsistent mix, preserves tiny charges and distinguishes a record number from a request ID', async () => {
    const wrapper = await open({ request_id: '', image_input_tokens: 100, actual_cost: 1e-9 })
    expect(wrapper.find('.token-mix').exists()).toBe(false)
    expect(wrapper.get('footer strong').text()).toBe('<$0.00000001')
    expect(wrapper.get('.receipt-reference').text()).toContain('#18')
    expect(wrapper.find('[data-testid="copy-usage-request-id"]').exists()).toBe(false)
  })
})
