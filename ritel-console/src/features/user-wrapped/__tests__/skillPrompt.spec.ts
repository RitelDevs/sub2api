import { describe, expect, it } from 'vitest'
import {
  WRAPPED_SKILL_BASE_URL,
  buildWrappedSkillPrompt,
  formatWrappedCompactTokens,
  formatWrappedMoney,
  formatWrappedTokens,
  resolveDefaultWrappedYear,
} from '../skillPrompt'

describe('user wrapped helpers', () => {
  it('points generated skill prompts to ritel.si with selected poster style', () => {
    const m3e = buildWrappedSkillPrompt('m3e', 'zh', 2026)
    expect(m3e).toContain(`${WRAPPED_SKILL_BASE_URL}/SKILL.md`)
    expect(m3e).toContain('--style m3e')
    expect(m3e).not.toContain('your-domain')

    const edEn = buildWrappedSkillPrompt('editorial', 'en', 2026)
    expect(edEn).toContain(`${WRAPPED_SKILL_BASE_URL}/scripts/render_wrapped.py`)
    expect(edEn).toContain('--style editorial')
  })

  it('switches token units cleanly across scale and locale', () => {
    expect(formatWrappedTokens(24_085_000_000, 'zh')).toMatchObject({ main: '240.9', unit: '亿' })
    expect(formatWrappedTokens(38_400_000, 'zh')).toMatchObject({ main: '3,840.0', unit: '万' })
    expect(formatWrappedTokens(38_400_000, 'zh-Hant-HK')).toMatchObject({ main: '3,840.0', unit: '萬' })
    expect(formatWrappedTokens(1_864_200_000, 'en')).toMatchObject({ main: '1.86', unit: 'B' })
    expect(formatWrappedMoney(5912.4)).toBe('$5,912.40')
  })

  it('keeps small nonzero values visible even in a large year', () => {
    expect(formatWrappedTokens(17, 'zh')).toMatchObject({ main: '17', unit: '', raw: '17 Tokens' })
    expect(formatWrappedCompactTokens(27, 5e9, 'zh-Hant-HK')).toBe('27')
    expect(formatWrappedCompactTokens(50_000, 5e9, 'zh')).toBe('5.00万')
    expect(formatWrappedMoney(0.0000000001)).toBe('$0.0000000001')
    expect(formatWrappedMoney(0)).toBe('$0.00')
    expect(formatWrappedMoney(NaN)).toBe('—')
  })

  it.each(['zh', 'zh-Hant-HK', 'en'])('validates and renders just this machine and year in %s', locale => {
    const text = buildWrappedSkillPrompt('editorial', locale, 2025)
    expect(text).toContain('--validate machine-local-2025.json')
    expect(text).toContain('--input machine-local-2025.json')
    expect(text).not.toContain('machine-*')
    expect(text).toContain('--style editorial')
    expect(text).toContain(`${WRAPPED_SKILL_BASE_URL}/references/design-spec.md`)
    expect(text.match(/https:\/\//g)).toHaveLength(5)
    expect(text).toContain('SKILL.md')
    expect(text).not.toContain('/usage/wrapped')
  })

  it('defaults to previous year during January and current year afterwards', () => {
    expect(resolveDefaultWrappedYear(new Date(2027, 0, 1))).toBe(2026)
    expect(resolveDefaultWrappedYear(new Date(2026, 6, 15))).toBe(2026)
  })
})
