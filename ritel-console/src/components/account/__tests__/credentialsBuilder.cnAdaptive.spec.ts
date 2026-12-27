import { describe, expect, it } from 'vitest'

import { cnSupportsNativeResponses, defaultCNAdaptiveBaseUrls, defaultCNBaseUrl, isMultiProtocolApiKeyPlatform } from '../credentialsBuilder'

describe('cnSupportsNativeResponses', () => {
  it('is true for DeepSeek, Kimi, MiniMax and Ollama Cloud', () => {
    expect(cnSupportsNativeResponses('deepseek')).toBe(true)
    expect(cnSupportsNativeResponses('kimi')).toBe(true)
    expect(cnSupportsNativeResponses('minimax')).toBe(true)
    expect(cnSupportsNativeResponses('ollama_cloud')).toBe(true)
    expect(cnSupportsNativeResponses('zhipu')).toBe(false)
    expect(cnSupportsNativeResponses('openai')).toBe(false)
  })
})

describe('defaultCNAdaptiveBaseUrls', () => {
  const minimax = ['https://api.minimaxi.com/v1', 'https://api.minimaxi.com/anthropic', 'https://api.minimaxi.com/v1']
  it.each([
    ['kimi', 'payg', ['https://api.moonshot.cn/v1', 'https://api.moonshot.cn/anthropic', 'https://api.moonshot.cn/v1']],
    ['kimi', 'coding', ['https://api.kimi.com/coding/v1', 'https://api.kimi.com/coding', 'https://api.kimi.com/coding/v1']],
    ['zhipu', 'payg', ['https://open.bigmodel.cn/api/paas/v4', 'https://open.bigmodel.cn/api/anthropic', '']],
    ['zhipu', 'coding', ['https://open.bigmodel.cn/api/coding/paas/v4', 'https://open.bigmodel.cn/api/anthropic', '']],
    ['deepseek', 'payg', ['https://api.deepseek.com', 'https://api.deepseek.com/anthropic', 'https://api.deepseek.com']],
    ['minimax', 'payg', minimax],
    ['minimax', 'coding', minimax],
    ['ollama_cloud', 'payg', ['https://ollama.com/v1', 'https://ollama.com', 'https://ollama.com/v1']]
  ])('resolves %s %s endpoints', (platform, mode, [chat_completions, anthropic, responses]) => {
    expect(defaultCNAdaptiveBaseUrls(platform, mode)).toEqual({ chat_completions, anthropic, responses })
  })
})

describe('ollama_cloud base url presets (E11 + E12)', () => {
  it('is recognized as a multi-protocol apikey platform', () => {
    expect(isMultiProtocolApiKeyPlatform('ollama_cloud')).toBe(true)
  })

  // anthropic 预设不带 /v1：出站由后端拼 /v1/messages，预设带 /v1 会拼成
  // /v1/v1/messages 静默 404（本分支早前修过的真实缺陷）。
  it.each([
    ['anthropic', 'https://ollama.com'],
    ['chat_completions', 'https://ollama.com/v1'],
    ['responses', 'https://ollama.com/v1']
  ])('resolves the %s preset without depending on account mode', (protocol, expected) => {
    expect(defaultCNBaseUrl('ollama_cloud', 'payg', protocol)).toBe(expected)
    expect(defaultCNBaseUrl('ollama_cloud', 'coding', protocol)).toBe(expected)
  })
})
