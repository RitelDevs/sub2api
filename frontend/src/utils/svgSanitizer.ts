import type DOMPurify from 'dompurify'

// Both synchronous consumers and the lazy navigation use the same SVG profile.
export function createSvgSanitizer(purifier: typeof DOMPurify) {
  return (svg: string): string => {
    if (!svg) return ''
    return purifier.sanitize(svg, { USE_PROFILES: { svg: true, svgFilters: true } })
  }
}
