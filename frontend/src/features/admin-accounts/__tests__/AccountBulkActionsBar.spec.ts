import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import AccountBulkActionsBar from '../AccountBulkActionsBar.vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

const props = { selectedIds: [7, 11], totalResults: 45, loadedCount: 20, selectingAll: false, allResultsSelected: false, busy: false }
const button = (wrapper: ReturnType<typeof mount>, key: string) =>
  wrapper.findAll('button').find(item => item.text() === `admin.accounts.${key}`)

describe('AccountBulkActionsBar', () => {
  it('only offers 2FA export with permission', async () => {
    const wrapper = mount(AccountBulkActionsBar, { props })
    expect(button(wrapper, 'bulkExport2fa.title')).toBeUndefined()
    await wrapper.setProps({ canExport2fa: true })
    await button(wrapper, 'bulkExport2fa.title')!.trigger('click')
    expect(wrapper.emitted('export-2fa')).toHaveLength(1)
  })

  it('offers to select beyond the checked rows until everything is selected', async () => {
    const wrapper = mount(AccountBulkActionsBar, { props })
    await button(wrapper, 'bulkActions.selectAllResults')!.trigger('click')
    expect(wrapper.emitted('select-all-results')).toHaveLength(1)
    await wrapper.setProps({ allResultsSelected: true })
    expect(button(wrapper, 'bulkActions.selectAllResults')).toBeUndefined()
  })

  it.each([['bulkActions.edit', 'edit-selected'], ['bulkActions.probeUpstreamBilling', 'probe-upstream-billing']])('forwards %s for the checked rows', async (label, event) => {
    const wrapper = mount(AccountBulkActionsBar, { props })
    await button(wrapper, label)!.trigger('click')
    expect(wrapper.emitted(event)).toHaveLength(1)
  })

  it('blocks every action while a batch is running', () => {
    const wrapper = mount(AccountBulkActionsBar, { props: { ...props, busy: true } })
    expect(wrapper.get('fieldset').attributes('disabled')).toBeDefined()
    expect(button(wrapper, 'bulkActions.clear')!.attributes('disabled')).toBeDefined()
  })
})
