import { describe, expect, it } from 'vitest'
import { sanitizeSvg } from '../sanitize'
import { createSvgSanitizer } from '../svgSanitizer'

describe('custom navigation icons', () => {
  it('applies the same SVG and filter profile to synchronous and deferred callers', async () => {
    const deferred = createSvgSanitizer((await import('dompurify')).default)
    const source = '<svg><filter id="blur"><feGaussianBlur stdDeviation="1"/></filter><circle r="8"/><script>void 0</script></svg>'
    const result = sanitizeSvg(source)
    expect(result).toContain('<circle')
    expect(result).toContain('<feGaussianBlur')
    expect(result).not.toContain('<script')
    expect(deferred(source)).toBe(result)
    expect(sanitizeSvg('')).toBe('')
    expect(deferred('')).toBe('')
  })
})
