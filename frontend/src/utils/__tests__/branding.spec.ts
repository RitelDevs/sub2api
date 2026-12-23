import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { BRAND_NAME, BRAND_SYMBOL } from '@/utils/branding'

describe('product identity', () => {
  it('writes the product capitalised and the family domain in lower case', () => {
    expect(BRAND_NAME).toBe('API.ritel.si')
  })
  it('ships the symbol it points at', () => {
    expect(existsSync(resolve(process.cwd(), 'public', `.${BRAND_SYMBOL}`))).toBe(true)
  })
})
