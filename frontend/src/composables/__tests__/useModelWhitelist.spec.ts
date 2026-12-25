// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/api/admin/accounts', () => ({
  getAntigravityDefaultModelMapping: vi.fn()
}))

import { allModels, buildModelMappingObject, getModelsByPlatform, getPresetMappingsByPlatform, reconcileUpstreamModelMapping, splitModelMappingObject } from '../useModelWhitelist'
import { BUILTIN_PLATFORM_CATALOG, resetPlatformCatalog, setPlatformCatalog } from '@/constants/platformCatalog'

describe('useModelWhitelist', () => {
  // ollama_cloud 与后端同源静态表（backend/internal/service/ollama_cloud_models.go
  // DefaultOllamaCloudModelIDs()，/v1/models 实测目录）——集合必须与后端一致，
  // 两侧各有测试钉住（对侧：ollama_cloud_models_test.go），改任一侧须同步另一侧。
  const ollamaCloudBackendCatalog = [
    'nemotron-3-super',
    'glm-5.3',
    'gpt-oss:120b',
    'glm-5.3-flash',
    'kimi-k2.6',
    'kimi-k3',
    'deepseek-v4.1-flash',
    'minimax-m2.7',
    'mistral-large-3:675b',
    'glm-5.1',
    'glm-5.2',
    'gpt-oss:20b',
    'qwen3.5:397b',
    'kimi-k2.7-code',
    'nemotron-3-nano:30b',
    'minimax-m3',
    'gemma4:31b',
    'nemotron-3-ultra',
    'deepseek-v4-flash:0731',
    'deepseek-v4-pro:0813'
  ]

  it('ollama_cloud 模型列表与后端 DefaultOllamaCloudModelIDs 同一集合', () => {
    const models = getModelsByPlatform('ollama_cloud')

    expect(models).toEqual(ollamaCloudBackendCatalog)
  })

  it('offers current Qwen API IDs in platform presets and dropdown options', () => {
    const models = getModelsByPlatform('qwen')
    const options = allModels.map(model => model.value)
    for (const id of ['qwen4-max', 'qwen3.8-max', 'qwen3.8-max-0902', 'qwen3.8-flash', 'qwen3.8-27b']) {
      expect(models).toContain(id)
      expect(options).toContain(id)
    }
    expect(new Set(models).size).toBe(models.length)
    expect(models).not.toContain('deepseek-v4-pro')
  })

  it('leaves gateway model defaults unrestricted without changing legacy platform defaults', () => {
    expect(getModelsByPlatform('gateway')).toEqual([])
    expect(getModelsByPlatform('anthropic').length).toBeGreaterThan(0)
    expect(getModelsByPlatform('bedrock')).toEqual(getModelsByPlatform('anthropic'))
  })

  it('平台清单中没有内置模型列表的多协议供应商不预填白名单', () => {
    setPlatformCatalog({
      ...BUILTIN_PLATFORM_CATALOG,
      platforms: [
        ...BUILTIN_PLATFORM_CATALOG.platforms,
        {
          id: 'acme_router',
          display_name: 'Acme Router',
          gateway: 'openai',
          cn_provider: false,
          multi_protocol: {
            default_mode: 'standard',
            routing: 'by_model',
            modes: [{ mode: 'standard', base_urls: { chat_completions: 'https://api.acme-router.example/v1' } }]
          }
        }
      ]
    })
    try {
      expect(getModelsByPlatform('acme_router')).toEqual([])
      expect(getModelsByPlatform('kimi').length).toBeGreaterThan(0)
      // 非多协议供应商的未知平台维持原有回退。
      expect(getModelsByPlatform('bedrock')).toEqual(getModelsByPlatform('anthropic'))
    } finally {
      resetPlatformCatalog()
    }
  })

  it.each([
    [
      'openai',
      [
        'gpt-image-1.5', 'gpt-image-2.6-flare', 'gpt-image-2.6-sunburst', 'codex-auto-review', 'gpt-5.6',
        'gpt-6', 'gpt-6-astra', 'gpt-6.3-astra', 'gpt-6.2-sol', 'gpt-6.2-astra', 'gpt-6.2-astra-pro',
        'gpt-6.1-sol', 'gpt-6.1-terra', 'gpt-6-sol', 'gpt-6-luna'
      ],
      ['gpt-image-2.6', 'gpt-5.4', 'gpt-5.4-mini', 'gpt-5.4-2026-03-05', 'gpt-5.5', 'gpt-5.2', 'gpt-5.3-codex-spark']
    ],
    ['kimi', ['k3.1-pro', 'k3.1-pro-highspeed'], ['k3.1']],
    ['moonshot', ['k3.1-pro', 'k3.1-pro-highspeed'], ['k3.1']],
    ['gemini', ['gemini-4-carbon'], ['gemini-4-carbon-preview']],
    ['antigravity', ['gemini-4-carbon'], []]
  ])('%s 模型列表包含现行型号且不含旧型号或臆造别名', (platform, offered, absent) => {
    const models = getModelsByPlatform(platform)
    for (const model of offered) expect(models).toContain(model)
    for (const model of absent) expect(models).not.toContain(model)
  })

  it('openai 预设映射包含 GPT-6 别名和 Astra', () => {
    expect(getPresetMappingsByPlatform('openai')).toEqual(expect.arrayContaining([
      expect.objectContaining({ from: 'gpt-6.2-astra-pro', to: 'gpt-6.2-astra-pro' }),
      expect.objectContaining({ label: 'GPT-6.3 Astra', from: 'gpt-6.3-astra', to: 'gpt-6.3-astra' }),
      expect.objectContaining({ label: 'GPT-6.2 Sol', from: 'gpt-6.2-sol', to: 'gpt-6.2-sol' }),
      expect.objectContaining({ label: 'GPT-6.2 Astra', from: 'gpt-6.2-astra', to: 'gpt-6.2-astra' }),
      expect.objectContaining({ label: 'GPT-6.1 Sol', from: 'gpt-6.1-sol', to: 'gpt-6.1-sol' }),
      expect.objectContaining({ label: 'GPT-6.1 Terra', from: 'gpt-6.1-terra', to: 'gpt-6.1-terra' }),
      expect.objectContaining({ label: 'GPT-6', from: 'gpt-6', to: 'gpt-6' }),
      expect.objectContaining({ label: 'GPT-6 Astra', from: 'gpt-6-astra', to: 'gpt-6-astra' })
    ]))
  })

  it('Gemini 4 Carbon maps to the official API model in presets and the whitelist', () => {
    expect(getPresetMappingsByPlatform('antigravity')).toEqual(expect.arrayContaining([
      expect.objectContaining({ from: 'gemini-4-carbon', to: 'gemini-4-carbon' })
    ]))
    expect(buildModelMappingObject('whitelist', ['gemini-4-carbon'], [])).toEqual({
      'gemini-4-carbon': 'gemini-4-carbon'
    })
  })

  it('whitelist 模式会忽略通配符条目', () => {
    const mapping = buildModelMappingObject('whitelist', ['claude-*', 'gemini-3.1-flash-image'], [])
    expect(mapping).toEqual({
      'gemini-3.1-flash-image': 'gemini-3.1-flash-image'
    })
  })

  it('combined 模式会同时保留白名单身份映射和模型映射', () => {
    const mapping = buildModelMappingObject(
      'combined',
      ['gpt-5.4', 'claude-*'],
      [
        { from: 'gpt-latest', to: 'gpt-5.4' },
        { from: 'gpt-5.4', to: 'gpt-5.4-mini' }
      ]
    )

    expect(mapping).toEqual({
      'gpt-5.4': 'gpt-5.4-mini',
      'gpt-latest': 'gpt-5.4'
    })
  })

  it('reconciles only concrete upstream models and preserves live alias targets', () => {
    const existingMappings = [
      { from: 'public-alias', to: 'target' },
      { from: 'retired-alias', to: 'retired-target' },
      { from: 'legacy-*', to: 'target' },
      { from: 'tar*get', to: 'target' },
      { from: 'wildcard-target', to: 'tar*' },
      { from: 'target', to: 'target' },
      { from: ' ', to: 'target' }
    ]
    const models = [' target ', 'target', '', ' ', '*', 'retired-*']
    const before = structuredClone({ models, existingMappings })

    const reconciled = reconcileUpstreamModelMapping(models, existingMappings)

    expect(reconciled.allowedModels).toEqual(['target'])
    expect(reconciled.modelMappings).toEqual([
      { from: 'public-alias', to: 'target' },
      { from: 'legacy-*', to: 'target' }
    ])
    expect({ models, existingMappings }).toEqual(before)
  })

  it('does not replace a live redirect with an upstream identity of the same name', () => {
    const reconciled = reconcileUpstreamModelMapping(
      ['public-model', 'target'],
      [{ from: 'public-model', to: 'target' }]
    )

    expect(reconciled).toEqual({
      allowedModels: ['target'],
      modelMappings: [{ from: 'public-model', to: 'target' }]
    })
    expect(buildModelMappingObject('combined', reconciled.allowedModels, reconciled.modelMappings)).toEqual({
      target: 'target',
      'public-model': 'target'
    })
  })

  it('drops alias chains when the immediate target is absent from the live catalog', () => {
    const reconciled = reconcileUpstreamModelMapping(
      ['target'],
      [{ from: 'alias', to: 'target' }, { from: 'chained-alias', to: 'alias' }]
    )

    expect(reconciled).toEqual({
      allowedModels: ['target'],
      modelMappings: [{ from: 'alias', to: 'target' }]
    })
  })

  it('splitModelMappingObject 会把身份映射还原成白名单，其余保留为映射', () => {
    const parsed = splitModelMappingObject({
      'gpt-5.4': 'gpt-5.4',
      'gpt-latest': 'gpt-5.4',
      ' ': 'gpt-empty',
      broken: 123
    })

    expect(parsed).toEqual({
      allowedModels: ['gpt-5.4'],
      modelMappings: [{ from: 'gpt-latest', to: 'gpt-5.4' }]
    })
  })
})
