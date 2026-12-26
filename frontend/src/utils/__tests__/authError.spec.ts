// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { buildAuthErrorMessage } from '@/utils/authError'

describe('buildAuthErrorMessage', () => {
  it.each([
    ['response detail first', { response: { data: { detail: 'detailed message', message: 'plain message' } } }, 'detailed message'],
    ['response message without detail', { response: { data: { message: 'plain message' } } }, 'plain message'],
    ['error.message without a response payload', { message: 'error message' }, 'error message'],
    ['the fallback when nothing can be extracted', {}, 'fallback']
  ])('uses %s', (_name, error, expected) => {
    expect(buildAuthErrorMessage(error, { fallback: 'fallback' })).toBe(expected)
  })
})
