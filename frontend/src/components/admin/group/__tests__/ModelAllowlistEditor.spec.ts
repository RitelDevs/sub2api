import { mount } from '@vue/test-utils'
import { ref } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it } from 'vitest'
import en from '@/i18n/locales/en/admin/overview'
import enFields from '@/i18n/locales/en/consoleFields'
import { buildModelAllowlistConfig, hydrateModelAllowlistState } from '@/views/admin/groupModelAllowlist'
import ModelAllowlistEditor from '../ModelAllowlistEditor.vue'

function mountEditor(models: string[] = []) {
  const state = ref(hydrateModelAllowlistState({ enabled: true }, models))
  const i18n = createI18n({ legacy: false, locale: 'en', messages: { en: { admin: en, consoleFields: enFields } } })
  const wrapper = mount({
    components: { ModelAllowlistEditor },
    props: { loading: Boolean },
    setup: () => ({ state }),
    template: '<ModelAllowlistEditor v-model="state" :loading="loading" />',
  }, { global: { plugins: [i18n] } })
  const click = (label: string) => wrapper.findAll('button').find(button => button.text() === label)!.trigger('click')
  return { wrapper, state, click }
}

describe('ModelAllowlistEditor', () => {
  it('localizes loading, errors, wildcard and selection count', async () => {
    const { wrapper, click } = mountEditor()
    const text = en.groups.modelAllowlist
    await wrapper.setProps({ loading: true })
    expect(wrapper.get('[role="status"]').text()).toBe(text.loading)
    expect(wrapper.text()).not.toContain(text.selectAll)
    await wrapper.setProps({ loading: false })
    expect(wrapper.text()).toContain(text.empty)
    await click(text.addCustom)
    expect(wrapper.get('[role="alert"]').text()).toBe(text.errors.empty)
    const input = wrapper.get<HTMLInputElement>('input[type="text"]')
    await input.setValue('foo-*')
    await click(text.addCustom)
    expect(input.element.value).toBe('')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(wrapper.get('[data-status="wildcard"]').text()).toBe(text.wildcardTag)
    await input.setValue('FOO-*')
    await input.trigger('keydown.enter')
    expect(wrapper.get('[role="alert"]').text()).toBe(text.errors.duplicate)
    expect(input.element.value).toBe('FOO-*')
    await click(text.invertSelection)
    expect(wrapper.text()).toContain(text.selectedSummary.replace('{selected}', '0').replace('{total}', '1'))
    await click(text.selectAll)
    expect(wrapper.text()).toContain(text.selectedSummary.replace('{selected}', '1').replace('{total}', '1'))
    wrapper.unmount()
  })

  it('preserves the reordered selection when toggled off and back on', async () => {
    const { wrapper, state } = mountEditor(['a', 'b', 'c'])
    const up = wrapper.findAll<HTMLButtonElement>('[aria-label="Move up"]')
    const down = wrapper.findAll<HTMLButtonElement>('[aria-label="Move down"]')
    expect(up[0].element.disabled).toBe(true)
    expect(down[2].element.disabled).toBe(true)
    await wrapper.findAll('input[type="checkbox"]')[2].setValue(false)
    await down[0].trigger('click')
    await wrapper.get('[role="switch"]').trigger('click')
    expect(wrapper.find('input').exists()).toBe(false)
    expect(buildModelAllowlistConfig(state.value)).toEqual({ enabled: false, models: ['b', 'a'] })
    await wrapper.get('[role="switch"]').trigger('click')
    expect(wrapper.findAll<HTMLInputElement>('input[type="checkbox"]').map(box => box.element.checked)).toEqual([true, true, false])
    wrapper.unmount()
  })
})
