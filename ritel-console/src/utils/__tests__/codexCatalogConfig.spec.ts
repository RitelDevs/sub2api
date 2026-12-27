// @vitest-environment node
import { describe, expect, it } from 'vitest'
import {
  findCodexCatalogModel,
  formatCodexReasoningEffortTomlLine,
  parseCodexCatalogModels,
  selectCodexConfigReasoningEffort
} from '@/utils/codexCatalogConfig'

describe('codexCatalogConfig', () => {
  it('parses catalog slugs and finds a model by id', () => {
    const content = JSON.stringify({
      models: [
        { slug: 'glm-5.3', default_reasoning_level: 'none', supported_reasoning_levels: [{ effort: 'none' }] },
        { slug: '  ', supported_reasoning_levels: [] }
      ]
    })
    expect(parseCodexCatalogModels(content).map((model) => model.slug)).toEqual(['glm-5.3'])
    expect(findCodexCatalogModel(content, 'glm-5.3')?.slug).toBe('glm-5.3')
    expect(findCodexCatalogModel(content, 'missing')).toBeUndefined()
  })

  it.each([
    ['the descriptor only advertises none', 'none', ['none'], null],
    ['the default is absent from supported_reasoning_levels', 'xhigh', ['none'], null],
    ['the default is a supported non-none effort', 'medium', ['low', 'medium', 'high', 'xhigh'], 'medium'],
    ['the default is missing', undefined, ['none', 'high'], 'high']
  ])('selects the effort when %s', (_name, defaultLevel, efforts, expected) => {
    expect(selectCodexConfigReasoningEffort({
      slug: 'glm-5.3',
      default_reasoning_level: defaultLevel,
      supported_reasoning_levels: efforts.map((effort) => ({ effort }))
    })).toBe(expected)
  })

  it('writes a TOML line only for a selected effort', () => {
    expect(formatCodexReasoningEffortTomlLine(null)).toBe('')
    expect(formatCodexReasoningEffortTomlLine('medium')).toBe('model_reasoning_effort = "medium"\n')
  })
})
