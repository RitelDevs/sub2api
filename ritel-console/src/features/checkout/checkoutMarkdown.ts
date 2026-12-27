import { marked } from 'marked'
import DOMPurify from 'dompurify'
import '@/styles/announcement-markdown.css'

export function checkoutMarkdown(text: string | undefined, breaks = false) {
  if (!text?.trim()) return ''
  return DOMPurify.sanitize(marked.parse(text, { async: false, gfm: true, breaks }))
}
