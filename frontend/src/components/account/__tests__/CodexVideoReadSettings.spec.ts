import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { describe, expect, it } from 'vitest'
import { createI18n } from 'vue-i18n'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import CodexVideoReadSettings from '../CodexVideoReadSettings.vue'

const scopes = ['create', 'edit', 'bulk', 'channel'] as const
const bridge = NEW_FEATURE_NOTICES.codexVideoReadBridge
const audio = NEW_FEATURE_NOTICES.codexVideoReadAudio
const auto = NEW_FEATURE_NOTICES.codexVideoAutoAudio

function mountSettings(userId: number) {
  const pinia = createPinia()
  const i18n = createI18n({ legacy: false, locale: 'zh', missingWarn: false, fallbackWarn: false })
  return scopes.map((scope) => mount(CodexVideoReadSettings, {
    props: { scope, userId, mode: 'inherit' },
    global: { plugins: [i18n, pinia] },
  }))
}

describe('Codex video settings announcements', () => {
  it('shares dismissals across entry points without toggling bulk options', async () => {
    localStorage.clear()
    const views = mountSettings(41)
    const ids = (view: typeof views[number]) =>
      view.findAllComponents(NewFeatureBadge)
        .filter(badge => badge.find('button').exists())
        .map(badge => badge.props('noticeId'))
    const visible = [[bridge, audio, auto], [bridge, audio, auto], [bridge, audio, auto], [bridge]]
    expect(views.map(ids)).toEqual(visible)
    await views[3].get('[data-testid="new-feature-badge"]').trigger('click')
    expect(views.map(ids)).toEqual([[audio, auto], [audio, auto], [audio, auto], []])
    await views[2].get('[data-testid="new-feature-badge"]').trigger('click')
    expect(views.map(ids)).toEqual([[auto], [auto], [auto], []])
    const reopened = mountSettings(41)
    expect(reopened.map(ids)).toEqual([[auto], [auto], [auto], []])
    reopened.forEach(view => view.unmount())
    await views[2].get('[data-testid="new-feature-badge"]').trigger('click')
    expect(views.map(ids)).toEqual([[], [], [], []])
    expect(views[2].findAll('input:checked')).toHaveLength(0)
    const select = views[0].get('[data-testid="create-codex-video-read-audio"]')
    expect(select.findAll('option').map(option => option.attributes('value'))).toEqual(['frames', 'auto', 'required'])
    await select.setValue('auto')
    expect(views[0].get('[role="status"]').text()).toContain('admin.accounts.openai.codexVideoReadAutoAudio')
    await views[2].setProps({ apiKey: true, mode: 'disabled' })
    expect(ids(views[2])).toEqual([NEW_FEATURE_NOTICES.apiKeyVideoRead])
    expect(views[2].get('[role="status"]').text()).toBe('admin.accounts.openai.codexVideoReadBridgeUnchanged')
    expect(views[2].find('[role="switch"]').exists()).toBe(false)
    expect(views[2].find('[data-testid="bulk-codex-video-read-audio"]').exists()).toBe(false)
    expect(views[3].find('[role="status"]').exists()).toBe(false)
    expect(views[3].findAll('option').map(option => option.attributes('value'))).toEqual(['inherit', 'enabled', 'disabled'])
    views.forEach(view => view.unmount())

    localStorage.clear()
  })
})
