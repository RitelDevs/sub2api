import { describe, expect, it } from 'vitest'
import { applyOpenAISettings, readOpenAISettings } from '../openaiAccountSettings'

const update = { operation: 'update', type: 'oauth', baseUrl: '', video: true } as const

describe('OpenAI account video audio', () => {
  it.each([['auto', 'auto'], [true, 'required'], [false, 'frames']] as const)(
    'round-trips %s when only the bridge changes', (value, mode) => {
      const extra = { codex_video_read_audio: value }
      const fields = readOpenAISettings({ type: 'oauth', extra, credentials: {} })
      expect(fields.codex.audio).toBe(mode)
      fields.codex.video = 'disabled'
      const saved = { ...extra }
      applyOpenAISettings(saved, fields, update)
      expect(saved).toMatchObject({ codex_video_read_audio: value, codex_video_read_bridge: false })
      fields.codex.audio = 'frames'
      applyOpenAISettings(saved, fields, update)
      expect(saved.codex_video_read_audio).toBe(false)
      expect(extra.codex_video_read_audio).toBe(value)
    }
  )

  it('keeps an unset audio preference absent and skips hidden audio controls', () => {
    const fields = readOpenAISettings()
    const saved = {}
    applyOpenAISettings(saved, fields, update)
    expect(saved).not.toHaveProperty('codex_video_read_audio')
    const hidden = { codex_video_read_audio: 'auto' }
    applyOpenAISettings(hidden, fields, { ...update, video: false })
    expect(hidden.codex_video_read_audio).toBe('auto')
  })
})
