import { afterEach, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import KeySetupSteps from '../KeySetupSteps.vue'

const copy = vi.hoisted(() => vi.fn())
vi.mock('@/composables/useClipboard', () => ({ useClipboard: () => ({ copyToClipboard: copy }) }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ locale: { value: 'en' }, t: (key: string) => key }) }))

enableAutoUnmount(afterEach)

it('offers explicit selection after a failed copy without revealing either secret automatically', async () => {
  const files = [
    { path: 'Terminal', content: 'export ANTHROPIC_AUTH_TOKEN="test-only"' },
    { path: '~/.claude/settings.json', content: '{\n  "env": { "ANTHROPIC_AUTH_TOKEN": "test-only" }\n}' },
  ]
  const wrapper = mount(KeySetupSteps, { attachTo: document.body, props: { application: 'claude', files } })
  const button = wrapper.get('[data-testid="copy-step-1"]')
  copy.mockResolvedValueOnce(false).mockResolvedValueOnce(true)
  await button.trigger('click')
  await flushPromises()
  expect(wrapper.html()).not.toContain('test-only')
  const select = wrapper.get('button[aria-label^="common.selectAll"]')
  expect(select.attributes('aria-label')).toContain(files[1].path)
  await select.trigger('click')
  await flushPromises()
  expect(wrapper.findAll('pre')).toHaveLength(1)
  expect(document.activeElement).toBe(wrapper.get('pre').element)
  expect(window.getSelection()?.toString()).toBe(files[1].content)
  expect(copy).toHaveBeenCalledTimes(1)
  await button.trigger('click')
  await flushPromises()
  expect(copy).toHaveBeenLastCalledWith(files[1].content, 'keys.copied')
  expect(wrapper.find('button[aria-label^="common.selectAll"]').exists()).toBe(false)
  expect(button.text()).toBe('keys.useKeyModal.copied')
})
