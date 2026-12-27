// @vitest-environment node
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'

const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8')
const beforeStyles = html.slice(0, html.indexOf('rel="stylesheet"'))
const scripts = [...beforeStyles.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)]

function firstPaint(theme: string | null, systemDark: boolean, cookie = '', blocked = false) {
  const values = new Map([['ritel-theme', theme], ['sub2api_locale', 'zh-Hant-HK']])
  let dark = false
  const root = {
    classList: { toggle: (_: string, active: boolean) => { dark = active }, contains: () => dark },
    dataset: {}, style: { colorScheme: '' }, lang: '',
  }
  const meta = { content: '' }
  const document = { documentElement: root, cookie, querySelector: () => meta, addEventListener() {} }
  const env = {
    document, navigator: { language: 'en' }, location: { protocol: 'https:', hostname: 'dash.ritel.si' },
    localStorage: {
      getItem(key: string) { if (blocked) throw new Error('Blocked'); return values.get(key) ?? null },
      setItem(key: string, value: string) { if (blocked) throw new Error('Blocked'); values.set(key, value) },
    },
    matchMedia: () => ({ matches: systemDark, addEventListener() {} }),
    CustomEvent: class {}, addEventListener() {}, dispatchEvent() {},
  }
  const context = Object.assign(env, { window: env })
  for (const [, attrs, body] of scripts) {
    const src = attrs.match(/src="([^"]+)"/)?.[1]
    runInNewContext(src ? readFileSync(resolve(`public${src}`), 'utf8') : body, context)
  }
  return { dark, scheme: root.style.colorScheme, color: meta.content, language: root.lang, cookie: document.cookie }
}

describe('first paint theme', () => {
  it('loads the shared preference script synchronously under the server CSP before styles', () => {
    expect(scripts.some(([, attrs]) => attrs.includes('src="/shared/preferences.js"'))).toBe(true)
    for (const [, attrs] of scripts) {
      expect(attrs).toContain('nonce="__CSP_NONCE_VALUE__"')
      expect(attrs).not.toMatch(/\b(async|defer|module)\b/)
    }
  })
  it.each([
    ['dark', false, true], ['light', true, false], ['system', true, true],
    [null, false, false], ['unexpected', true, true],
  ])('resolves preference %s and dark system %s before loading styles', (saved, systemDark, expectedDark) => {
    const paint = firstPaint(saved, systemDark)
    expect(paint.dark).toBe(expectedDark)
    expect(paint.scheme).toBe(expectedDark ? 'dark' : 'light')
    expect(paint.color).toBe(expectedDark ? '#191415' : '#fff8f7')
    expect(paint.language).toBe('zh-HK')
    expect(paint.cookie).toContain('Domain=.ritel.si')
  })
  it('honors a sibling site over stale preferences, including when local storage is blocked', () => {
    const cookie = 'ritel_preferences=' + encodeURIComponent(JSON.stringify({ theme: 'dark', locale: 'zh-CN' }))
    for (const blocked of [false, true]) {
      expect(firstPaint('light', false, cookie, blocked)).toMatchObject({ dark: true, language: 'zh-CN', cookie })
    }
  })
  it('supports privacy modes that deny local storage', () => {
    expect(firstPaint(null, true, '', true).dark).toBe(true)
  })
})
