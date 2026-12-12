import DOMPurify from 'dompurify'
import { createSvgSanitizer } from './svgSanitizer'

export const sanitizeSvg = createSvgSanitizer(DOMPurify)
