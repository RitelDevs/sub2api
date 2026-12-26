import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import type { TempUnschedulableRule } from '@/types'
import TempUnschedulableRulesEditor from '../TempUnschedulableRulesEditor.vue'
import { useTempUnschedRules } from '../tempUnschedulableRules'

const showError = vi.fn()
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ showError }) }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
enableAutoUnmount(afterEach)

const Host = defineComponent({
  components: { TempUnschedulableRulesEditor },
  setup: useTempUnschedRules,
  template: '<TempUnschedulableRulesEditor v-model:enabled="tempUnschedEnabled" v-model:rules="tempUnschedRules" />'
})

function editor(rows?: unknown[]) {
  const wrapper = mount(Host, { global: { stubs: { NewFeatureBadge: true } } })
  if (rows) wrapper.vm.loadTempUnschedRules({ temp_unschedulable_enabled: true, temp_unschedulable_rules: rows })
  const save = () => {
    const credentials: { temp_unschedulable_rules?: TempUnschedulableRule[] } = {}
    expect(wrapper.vm.applyTempUnschedConfig(credentials)).toBe(true)
    return credentials.temp_unschedulable_rules!
  }
  return { wrapper, save }
}

const legacy = (error_code: number) => ({ error_code, keywords: [' busy ', '', 'retry'], duration_minutes: 10 })

describe('TempUnschedulableRulesEditor', () => {
  it('displays the legacy timing for each code without storing the inferred selection', async () => {
    const { wrapper, save } = editor([401, 403, 429, 503, 529, 502, 500].map(legacy))
    await wrapper.vm.$nextTick()
    const timings = wrapper.findAll('[data-testid^="temp-unsched-stream-"][aria-checked="true"]')
    expect(timings.map(item => item.attributes('data-testid'))).toEqual([
      ...Array(5).fill('temp-unsched-stream-after_stream'),
      ...Array(2).fill('temp-unsched-stream-before_stream')
    ])
    for (const rule of save()) expect(rule).not.toHaveProperty('stream_timing')
  })

  it('keeps implicit timing through edits and reordering, including a change of error code', async () => {
    const { wrapper, save } = editor([legacy(529), legacy(502)])
    await wrapper.vm.$nextTick()
    const rows = () => wrapper.findAll('[data-testid="temp-unsched-rule"]')
    const first = rows()[0]
    expect(first.get('[aria-label="consoleFields.moveUp"]').attributes('disabled')).toBeDefined()
    expect(rows()[1].get('[aria-label="consoleFields.moveDown"]').attributes('disabled')).toBeDefined()
    await first.get('[data-testid="temp-unsched-trigger-count"]').setValue('4')
    await first.get('[aria-label="consoleFields.moveDown"]').trigger('click')
    expect(rows()[1].element).toBe(first.element)
    expect(save().map(rule => rule.error_code)).toEqual([502, 529])
    expect(save()[1]).toMatchObject({ trigger_count: 4, trigger_window_minutes: 1, keywords: ['busy', 'retry'] })
    await rows()[0].get('input[type="number"]').setValue('429')
    expect(rows()[0].get('[data-testid="temp-unsched-stream-after_stream"]').attributes('aria-checked')).toBe('true')
    for (const rule of save()) expect(rule).not.toHaveProperty('stream_timing')
    await rows()[0].get('[data-testid="temp-unsched-stream-after_stream"]').trigger('click')
    expect(save()[0].stream_timing).toBe('after_stream')
    expect(save()[1]).not.toHaveProperty('stream_timing')
    await rows()[1].get('[aria-label="consoleFields.moveUp"]').trigger('click')
    await rows()[1].get('[aria-label="consoleFields.remove"]').trigger('click')
    expect(save()).toHaveLength(1)
    expect(save()[0]).not.toHaveProperty('stream_timing')
  })

  it('makes new rules explicit and keeps independent copies of all presets', async () => {
    const { wrapper, save } = editor()
    await wrapper.get('[role="switch"]').trigger('click')
    const add = wrapper.findAll('button').find(button => button.text().includes('tempUnschedulable.addRule'))!
    await add.trigger('click')
    await wrapper.get('input[type="number"]').setValue('401')
    await wrapper.get('input[type="text"]').setValue(' a; b, , c ')
    const presets = wrapper.findAll('button.chip')
    for (const preset of presets) await preset.trigger('click')
    await presets[0].trigger('click')
    await wrapper.findAll('[data-testid="temp-unsched-trigger-window"]')[1].setValue('7')
    expect(save()).toMatchObject([
      { error_code: 401, duration_minutes: 30, scope: 'model', keywords: ['a', 'b', 'c'], stream_timing: 'before_stream', trigger_count: 1, trigger_window_minutes: 5 },
      { error_code: 529, duration_minutes: 60, stream_timing: 'after_stream', trigger_window_minutes: 7 },
      { error_code: 429, duration_minutes: 10, stream_timing: 'after_stream' },
      { error_code: 503, duration_minutes: 30, stream_timing: 'after_stream' },
      { error_code: 529, duration_minutes: 60, stream_timing: 'after_stream', trigger_window_minutes: 5 }
    ])
  })

  it('normalizes saved values, supports keyboard selection and resets on account changes', async () => {
    const { wrapper, save } = editor([null, { ...legacy(401), trigger_count: 3000, trigger_window_minutes: -1 },
      { ...legacy(503), scope: ' Account ', stream_timing: ' BEFORE_STREAM ', description: ' note ' }])
    await wrapper.vm.$nextTick()
    expect(save()).toMatchObject([
      { scope: 'account', trigger_count: 1000, trigger_window_minutes: 1 },
      { scope: 'account', stream_timing: 'before_stream', description: 'note' }
    ])
    await wrapper.get('[data-testid="temp-unsched-stream-after_stream"]').trigger('keydown', { key: 'ArrowLeft' })
    expect(save()[0].stream_timing).toBe('before_stream')
    wrapper.vm.loadTempUnschedRules()
    await wrapper.vm.$nextTick()
    expect(wrapper.vm.tempUnschedRules).toEqual([])
    expect(wrapper.get('[role="switch"]').attributes('aria-checked')).toBe('false')
  })

  it('blocks an empty or invalid set, retains valid rows and deletes only its own keys when disabled', async () => {
    const { wrapper, save } = editor([legacy(99), legacy(600), { ...legacy(404), keywords: ' , ; ' }, { ...legacy(429), duration_minutes: 0 }])
    const credentials = { other: true, temp_unschedulable_enabled: true, temp_unschedulable_rules: [legacy(403)] }
    expect(wrapper.vm.applyTempUnschedConfig(credentials)).toBe(false)
    expect(showError).toHaveBeenCalledWith('admin.accounts.tempUnschedulable.rulesInvalid')
    expect(credentials.temp_unschedulable_rules).toEqual([legacy(403)])
    await wrapper.vm.$nextTick()
    await wrapper.findAll('button.chip')[0].trigger('click')
    expect(save().map(rule => rule.error_code)).toEqual([529])
    await wrapper.get('[role="switch"]').trigger('click')
    expect(wrapper.vm.applyTempUnschedConfig(credentials)).toBe(true)
    expect(credentials).toEqual({ other: true })
    await wrapper.get('[role="switch"]').trigger('click')
    expect(save()).toHaveLength(1)
  })
})
