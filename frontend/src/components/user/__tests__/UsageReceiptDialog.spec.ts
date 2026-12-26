import { enableAutoUnmount, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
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

async function open(extra: Partial<UsageLog> = {}) {
  const wrapper = mount(UsageReceiptDialog, {
    props: { detailsLink: () => '/usage' },
    global: {
      plugins: [createI18n({ legacy: false, locale: 'en', messages: { en: { ...enCore, ...en } } })],
      stubs: { RouterLink: true, BaseDialog: { template: '<div><slot /></div>' } },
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
