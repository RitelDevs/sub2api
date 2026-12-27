import { describe, expect, it } from 'vitest'
import {
  formatReasoningEffort,
  reasoningEffortValuesEqual,
} from '@/utils/format'

describe('formatReasoningEffort', () => {
  it('title-cases known effort values', () => {
    expect(formatReasoningEffort('max')).toBe('Max')
    expect(formatReasoningEffort('x-high')).toBe('XHigh')
    expect(formatReasoningEffort(null)).toBe('-')
  })
})

describe('reasoningEffortValuesEqual', () => {
  it('treats x-high aliases as equal', () => {
    expect(reasoningEffortValuesEqual('x-high', 'xhigh')).toBe(true)
    expect(reasoningEffortValuesEqual('max', 'xhigh')).toBe(false)
  })
})
