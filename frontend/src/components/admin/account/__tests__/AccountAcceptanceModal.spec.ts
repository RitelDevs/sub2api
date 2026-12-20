import { mount, flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AccountAcceptanceModal from '../AccountAcceptanceModal.vue'

const api = vi.hoisted(() => ({ view: vi.fn(), preview: vi.fn(), confirm: vi.fn() }))
vi.mock('@/api/admin/accountAcceptance', () => ({ acceptance: api }))

const evidence = {
  models: ['lab-a', 'lab-b'], declared: false, levels: [], mapped: 'lab-a', usage: 0,
  complete: 0, tools: 0, xhigh: 0, disabled: 0, persistent: 0, peak: 0, history: []
}
const plan = { id: 'synthetic', model: 'lab-a', protocol: 'sse', suite: 'quick', requests: 2, estimate: 'USD 0–0.018432', expires: '2026-12-20T01:00Z' }

async function open() {
  const wrapper = mount(AccountAcceptanceModal, {
    props: { accountId: 40031 },
    global: { stubs: { BaseDialog: { template: '<div><slot /></div>' } } }
  })
  await flushPromises()
  return wrapper
}

describe('single upstream acceptance', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    api.view.mockResolvedValue(evidence)
    api.preview.mockResolvedValue(plan)
  })

  it('previews the exact plan, never runs on load or cancel', async () => {
    const wrapper = await open()
    expect(api.view).toHaveBeenLastCalledWith(40031, 'lab-a', 'sse')
    expect(wrapper.text()).toContain('暂无同名样本')
    expect(api.preview).not.toHaveBeenCalled()
    await wrapper.findAll('button')[1].trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('参考价 USD 0–0.018432')
    expect(wrapper.findAll('button')[2].attributes('disabled')).toBeDefined()
    await wrapper.findAll('button')[1].trigger('click')
    expect(api.confirm).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it.each([['CNY 0–0.061440', '参考价 CNY 0–0.061440'], ['unknown', '预计费用未知，不代表免费']])('keeps quote units for %s', async (estimate, message) => {
    api.preview.mockResolvedValueOnce({ ...plan, estimate })
    const wrapper = await open()
    await wrapper.findAll('button')[1].trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain(message)
    expect(wrapper.text()).not.toContain('USD')
    expect(api.confirm).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('drops a delayed plan after changing model and never reuses confirmation', async () => {
    let finish!: (result: typeof plan) => void
    api.preview.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    const wrapper = await open()
    await wrapper.findAll('button')[1].trigger('click')
    await wrapper.get('input').setValue('lab-b')
    finish(plan)
    await flushPromises()
    expect(wrapper.text()).not.toContain('确认执行')
    expect(api.confirm).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('requires explicit approval and shows stale history after reload', async () => {
    const wrapper = await open()
    await wrapper.findAll('button')[1].trigger('click')
    await flushPromises()
    await wrapper.get('input[type="checkbox"]').setValue(true)
    api.view.mockResolvedValue({ ...evidence, history: [{ suite: 'quick', at: plan.expires, requests: 2, stale: true, outcome: 'loop_verified' }] })
    await wrapper.findAll('button')[2].trigger('click')
    await flushPromises()
    expect(api.confirm).toHaveBeenCalledTimes(1)
    expect(wrapper.text()).toContain('待复核')
    expect(wrapper.text()).toContain('复测')
    wrapper.unmount()
  })
})
