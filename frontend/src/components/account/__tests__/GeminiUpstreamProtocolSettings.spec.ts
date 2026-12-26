import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createI18n } from 'vue-i18n'
import { describe, expect, it } from 'vitest'
import Settings from '../GeminiUpstreamProtocolSettings.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { emptyGeminiProtocolURLs } from '@/utils/geminiUpstreamProtocol'
import en from '@/i18n/locales/en'

const i18n = () => createI18n({ legacy: false, locale: 'en', messages: { en } })
const render = () => mount(Settings, { props: { modelValue: 'gemini', urls: emptyGeminiProtocolURLs(), userId: 41 }, global: { plugins: [createPinia(), i18n()] } })
describe('Gemini upstream protocol controls', () => {
  it('offers native, three compatible protocols and adaptive endpoints', async () => {
    const w = render()
    expect(w.getComponent(NewFeatureBadge).props()).toEqual({ noticeId: NEW_FEATURE_NOTICES.geminiUpstreamProtocols, userId: 41 })
    expect(w.findAll('option').map(option => option.attributes('value'))).toEqual(['gemini', 'chat_completions', 'responses', 'anthropic', 'adaptive'])
    await w.get('select').setValue('adaptive')
    expect(w.emitted('update:modelValue')?.[0]).toEqual(['adaptive'])
    await w.setProps({ modelValue: 'adaptive' })
    expect(w.findAll('input')).toHaveLength(4)
    await w.findAll('input')[2].setValue('https://responses.example')
    expect(w.emitted('update:urls')?.[0]).toEqual([{ ...emptyGeminiProtocolURLs(), responses: 'https://responses.example' }])
    w.unmount()
  })
})
