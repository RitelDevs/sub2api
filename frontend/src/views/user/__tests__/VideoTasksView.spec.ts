import { flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { createPinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import VideoTasksView from '../VideoTasksView.vue'
import { useAppStore } from '@/stores/app'
import { videoTasksAPI, type VideoTask } from '@/api/videoTasks'
import en from '@/i18n/locales/en'
import zh from '@/i18n/locales/zh'

vi.mock('@/api/videoTasks', () => ({ videoTasksAPI: { list: vi.fn(), get: vi.fn(), keys: vi.fn(), media: vi.fn() } }))
let wrapper: ReturnType<typeof mount> | undefined
const task: VideoTask = {
  id: '1489f9a5-08cb-408e-9549-5ca9a0842ee0', task_id: 'video_1489f9a5-08cb-408e-9549-5ca9a0842ee0',
  api_key_id: 17, api_key_name: 'Studio', model: 'fixture-video', protocol: 'openai_video_create', endpoint: '/v1/videos',
  status: 'completed', prompt_summary: 'Ocean ***', requested_resolution: '1280x720', requested_duration_seconds: 8,
  resolution: null, created_at: '2026-12-01T10:00:00Z', refreshed_at: '2026-12-03T10:00:00Z', output_count: 2, generation_duration_ms: null,
  video_duration_seconds: 8, actual_cost: null, settlement_status: 'unknown', refund_status: 'unknown', refresh_error: '',
  outputs: [{ id: 'a', availability: 'unverified' }, { id: 'b', availability: 'unverified' }]
}
beforeEach(() => {
  vi.mocked(videoTasksAPI.media).mockReset()
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' })
  vi.mocked(videoTasksAPI.list).mockReset().mockResolvedValue({ items: [task], total: 1, page: 1, page_size: 20, pages: 1 })
  vi.mocked(videoTasksAPI.get).mockReset().mockResolvedValue({ ...task, precharged_amount: '2.50000000', refund_amount: '2.50000000', settlement_status: 'released', refund_status: 'refunded' })
  vi.mocked(videoTasksAPI.keys).mockReset().mockResolvedValue([{ id: 17, name: 'Studio' }])
})
afterEach(() => { wrapper?.unmount(); wrapper = undefined; document.body.innerHTML = ''; vi.restoreAllMocks() })
function mountPage(locale = 'en') {
  return mount(VideoTasksView, { attachTo: document.body, global: {
    plugins: [createPinia(), createI18n({ legacy: false, locale, messages: { en, zh } })],
    stubs: {
      AppLayout: { template: '<main><slot name="actions"/><slot /></main>' },
      VideoTaskOutput: { props: ['output'], template: '<section data-testid="real-output-slot">{{ output.id }}</section>' },
      RouterLink: true,
    },
  } })
}

describe('video task page', () => {
  it('prepares a quoted request with the configured endpoint and never submits it from the panel', async () => {
    wrapper = mountPage()
    useAppStore().apiBaseUrl = 'https://example.test/v1/'
    const request = vi.spyOn(window, 'fetch')
    await wrapper.get('[data-testid="video-create-guide"]').trigger('click')
    await vi.waitFor(() => expect(document.querySelector('[role="dialog"] textarea')).not.toBeNull())
    const dialog = document.querySelector('[role="dialog"]')!
    const prompt = dialog.querySelector('textarea')!
    prompt.value = "a bird's flight\nunder the bridge"
    prompt.dispatchEvent(new Event('input', { bubbles: true }))
    await flushPromises()
    expect(dialog.querySelector('details')!.open).toBe(false)
    dialog.querySelector('summary')!.click()
    const command = dialog.querySelector('code')!.textContent!
    expect(command).toContain("'https://example.test/v1/videos'")
    expect(command).toContain('Bearer $SUB2API_KEY')
    expect(command).toContain("bird'\\''s flight\\nunder the bridge")
    expect(request).not.toHaveBeenCalled()
  })

  it('keeps failed task recovery and refund information visible across a failed status read and retry', async () => {
    const failed = { ...task, status: 'failed', outputs: [], output_count: 0, refund_status: 'pending' }
    vi.mocked(videoTasksAPI.list).mockResolvedValue({ items: [failed], total: 1, page: 1, page_size: 20, pages: 1 })
    vi.mocked(videoTasksAPI.get).mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ ...failed, refund_status: 'refunded', refund_amount: '0.90000000' })
    wrapper = mountPage()
    await flushPromises()
    const recovery = wrapper.get('[data-testid="video-action"]')
    expect(recovery.text()).toBe('Next steps')
    await recovery.trigger('click'); await flushPromises()
    const dialog = document.querySelector('[data-testid="video-task-detail"]')!
    expect(dialog.querySelector('details[open]')?.textContent).toContain('Refund pending')
    expect(dialog.textContent).toContain('Copy prompt summary')
    expect(dialog.textContent).not.toContain('No playable video yet')
    dialog.querySelector<HTMLButtonElement>('[role="alert"] button')!.click(); await flushPromises()
    expect(dialog.querySelector('[role="alert"]')).toBeNull()
    expect(dialog.querySelector('details[open]')?.textContent).toContain('$0.90000000 USD')
    expect(videoTasksAPI.get).toHaveBeenCalledTimes(2)
    expect(videoTasksAPI.media).not.toHaveBeenCalled()
  })

  for (const locale of ['en', 'zh']) {
    it(`renders ${locale} filters, unknown costs and a player for every output`, async () => {
      wrapper = mountPage(locale)
      await flushPromises()
      await wrapper.get('[data-test="toggle-details"]').trigger('click')
      expect(wrapper.text()).toContain('Studio')
      expect(wrapper.text()).toContain(locale === 'en' ? 'Unknown' : '未知')
      expect(wrapper.text()).not.toContain('$0')
      expect(wrapper.get('.filter-bar-toggle').attributes('aria-expanded')).toBe('false')
      await wrapper.get('.filter-bar-toggle').trigger('click')
      await wrapper.get('[data-testid="filter-model"]').setValue('another-model')
      await wrapper.get('form').trigger('submit'); await flushPromises()
      expect(vi.mocked(videoTasksAPI.list).mock.calls.at(-1)![0].model).toBe('another-model')
      await wrapper.get('[data-testid="task-detail"]').trigger('click'); await flushPromises()
      expect(document.querySelectorAll('[data-testid="real-output-slot"]')).toHaveLength(2)
      const detail = document.querySelector('[data-testid="video-task-detail"]')!.textContent!
      const groups = document.querySelectorAll<HTMLDetailsElement>('[data-testid="video-task-detail"] details')
      expect([...groups].map(group => group.open)).toEqual([false, false])
      for (const group of groups) group.querySelector('summary')!.click()
      expect(detail).toContain('/v1/videos')
      expect(detail).toContain('$2.50000000 USD')
      expect(detail).toContain(locale === 'en' ? 'Refunded' : '已退款')
      const fields = [...document.querySelectorAll('[data-testid="video-task-detail"] dl > div')]
      const generation = fields.find(field => field.querySelector('dt')?.textContent === (locale === 'en' ? 'Total generation time' : '总生成耗时'))!
      const video = fields.find(field => field.querySelector('dt')?.textContent === (locale === 'en' ? 'Video duration' : '视频时长'))!
      expect(generation.querySelector('dd')!.textContent).toBe(locale === 'en' ? 'Unknown' : '未知')
      expect(video.querySelector('dd')!.textContent).toBe('8 s')
      expect(detail).not.toContain('https://')
      expect(wrapper.text()).not.toContain('videoTasks.')
    })
  }
})
