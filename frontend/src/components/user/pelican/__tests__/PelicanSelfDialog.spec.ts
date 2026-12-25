import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import PelicanSelfDialog from '../PelicanSelfDialog.vue'
import type { SelfSource } from '@/api/pelicanSelf'

const self = vi.hoisted(() => ({ options: vi.fn(), questions: vi.fn(), saveQuestions: vi.fn(), quote: vi.fn(), start: vi.fn() }))
vi.mock('@/api/pelicanSelf', () => ({ pelicanSelf: self }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key, te: () => false }) }))

const source: SelfSource = {
  kind: 'station', group: 'A',
  item: { id: 18, group_id: 1, model_id: 'model', reasoning_effort: 'high', generated_at: '', latency_ms: 30 },
}

function dialog(origin?: SelfSource) {
  return mount(PelicanSelfDialog, {
    props: { source: origin },
    global: { stubs: {
      BaseDialog: { template: '<div><slot/><slot name="footer"/></div>' },
      ConfirmDialog: {
        props: ['show'], emits: ['confirm'],
        template: `<button v-if="show" class="confirm" @click="$emit('confirm')" />`,
      },
    } },
  })
}

beforeEach(() => {
  vi.resetAllMocks()
  self.options.mockResolvedValue({
    groups: [1, 2].map(id => ({ id, name: String(id), models: { model: ['medium', 'high'], limited: ['low'] } })),
    max_count: 8,
  })
  self.questions.mockResolvedValue({ revision: 1, questions: ['an otter on a raft'] })
  self.saveQuestions.mockImplementation(async bank => ({ ...bank, revision: bank.revision + 1 }))
  self.quote.mockResolvedValue({ estimated: 0.004 })
  self.start.mockResolvedValue({ ids: [9] })
})

describe('Pelican self test privacy and replay', () => {
  it('locks the source settings and switches groups without submitting on preview', async () => {
    const wrapper = dialog(source)
    await flushPromises()
    expect(self.quote).toHaveBeenCalledWith(expect.objectContaining({ source_id: 18, source_kind: 'station', group_id: 2, reasoning_effort: 'high' }))
    expect(wrapper.get('[data-testid="self-effort"]').attributes('disabled')).toBeDefined()
    expect(wrapper.get('[data-testid="self-submit"]').attributes('disabled')).toBeUndefined()
    expect(wrapper.find('[data-testid="self-prompt"]').exists()).toBe(false)
    await wrapper.get('[data-testid="self-model"]').setValue('limited')
    expect(wrapper.get('[role="alert"]').text()).toContain('PELICAN_PARAMETERS')
    expect(wrapper.get('[data-testid="self-submit"]').attributes('disabled')).toBeDefined()
    expect(self.start).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('requires a personal question, starts at one, and reuses a batch ID on retry', async () => {
    const wrapper = dialog()
    await flushPromises()
    expect(self.quote).toHaveBeenCalledWith(expect.objectContaining({ count: 1 }))
    expect(wrapper.get('[data-testid="self-count"]').findAll('option')).toHaveLength(8)
    self.start.mockRejectedValueOnce(new Error('network'))
    expect(wrapper.find('input[type="checkbox"]').exists()).toBe(false)
    expect(wrapper.findAll('[data-testid^="self-mode-"]')).toHaveLength(2)
    const submit = wrapper.get('[data-testid="self-submit"]')
    expect(submit.attributes('disabled')).toBeDefined()
    await wrapper.get('[data-testid="self-prompt"]').setValue('an otter on a raft')
    await wrapper.get('[data-testid="self-count"]').setValue('2')
    await flushPromises()
    expect(submit.attributes('disabled')).toBeUndefined()
    await submit.trigger('click')
    await flushPromises()
    await submit.trigger('click')
    await flushPromises()
    expect(self.start).toHaveBeenCalledTimes(2)
    expect(self.start.mock.calls[0][1]).toHaveLength(36)
    expect(self.start.mock.calls[1]).toEqual(self.start.mock.calls[0])
    expect(wrapper.emitted('submitted')).toHaveLength(1)
    wrapper.unmount()
  })

  it('saves a custom question without charging and starts it without a user key', async () => {
    const wrapper = dialog()
    await flushPromises()
    await wrapper.get('[data-testid="self-mode-write"]').trigger('click')
    await flushPromises()
    await wrapper.get('[data-testid="self-prompt"]').setValue('kite in the sky')
    await wrapper.get('[data-testid="self-save-question"]').trigger('click')
    await flushPromises()
    expect(self.saveQuestions).toHaveBeenCalledWith({ revision: 1, questions: ['an otter on a raft', 'kite in the sky'] })
    expect(self.start).not.toHaveBeenCalled()
    expect(wrapper.get('[data-testid="self-public"]').attributes('aria-checked')).toBe('false')
    await wrapper.get('[data-testid="self-submit"]').trigger('click')
    await flushPromises()
    expect(self.start.mock.calls[0][0]).toMatchObject({ prompt: 'kite in the sky', group_id: 1, public: false })
    expect(self.start.mock.calls[0][0]).not.toHaveProperty('key_id')
    wrapper.unmount()
  })

  it('allows opting in to publish a server-side personal draw', async () => {
    const wrapper = dialog()
    await flushPromises()
    await wrapper.get('[data-testid="self-mode-myBank"]').trigger('click')
    await flushPromises()
    await wrapper.get('[data-testid="self-public"]').trigger('click')
    await wrapper.get('[data-testid="self-submit"]').trigger('click')
    await flushPromises()
    expect(self.start.mock.calls[0][0]).toMatchObject({ personal_random: true, public: true })
    expect(self.start.mock.calls[0][0]).not.toHaveProperty('prompt')
    wrapper.unmount()
  })

  it('ignores a stale quote and only enables submission after retrying the current quote', async () => {
    let finish!: (value: unknown) => void
    self.quote.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
      .mockRejectedValueOnce(new Error('offline'))
    const wrapper = dialog(source)
    await flushPromises()
    await wrapper.get('[data-testid=self-count]').setValue('2')
    await flushPromises()
    finish({ estimated: 10 })
    await flushPromises()
    expect(wrapper.get('[data-testid=self-submit]').attributes('disabled')).toBeDefined()
    await wrapper.get('[role=alert] button').trigger('click')
    await flushPromises()
    expect(self.quote).toHaveBeenLastCalledWith(expect.objectContaining({ count: 2, source_id: 18 }))
    expect(wrapper.text()).toContain('$0.00400')
    expect(wrapper.get('[data-testid=self-submit]').attributes('disabled')).toBeUndefined()
    expect(self.start).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('edits and confirms deletion of a personal question using the saved revision without starting a test', async () => {
    const wrapper = dialog()
    await flushPromises()
    await wrapper.get('[data-testid=self-mode-myBank]').trigger('click')
    await wrapper.get('[data-testid=self-question]').setValue('0')
    await wrapper.get('[data-testid=self-prompt]').setValue('A heron')
    await wrapper.get('[data-testid=self-save-question]').trigger('click')
    await flushPromises()
    expect(self.saveQuestions).toHaveBeenCalledWith({ revision: 1, questions: ['A heron'] })
    await wrapper.get('[data-testid=self-delete-question]').trigger('click')
    expect(self.saveQuestions).toHaveBeenCalledTimes(1)
    await wrapper.get('.confirm').trigger('click')
    await flushPromises()
    expect(self.saveQuestions).toHaveBeenLastCalledWith({ revision: 2, questions: [] })
    expect(wrapper.text()).toContain('noQuestions')
    expect(wrapper.get('[data-testid=self-submit]').attributes('disabled')).toBeDefined()
    expect(self.start).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('does not submit without an eligible group', async () => {
    self.options.mockResolvedValue({ groups: [] })
    const wrapper = dialog()
    await flushPromises()
    expect(wrapper.text()).toContain('noGroups')
    expect(self.quote).not.toHaveBeenCalled()
    expect(self.start).not.toHaveBeenCalled()
    wrapper.unmount()
  })
})
