// @vitest-environment node
import { describe, expect, it } from 'vitest'
import {
  formatRegistrationEmailSuffixWhitelistForMessage,
  isRegistrationEmailSuffixAllowed,
  isRegistrationEmailSuffixDomainValid,
  normalizeRegistrationEmailSuffixDomain,
  normalizeRegistrationEmailSuffixDomains,
  normalizeRegistrationEmailSuffixWhitelist,
  parseRegistrationEmailSuffixWhitelistInput
} from '@/utils/registrationEmailPolicy'

describe('registrationEmailPolicy utils', () => {
  it('normalizeRegistrationEmailSuffixDomain lowercases, strips @, and ignores invalid chars', () => {
    expect(normalizeRegistrationEmailSuffixDomain(' @Exa!mple.COM ')).toBe('example.com')
    expect(normalizeRegistrationEmailSuffixDomain(' *.EDU!.CN ')).toBe('*.edu.cn')
  })

  it('normalizeRegistrationEmailSuffixDomains deduplicates normalized domains', () => {
    expect(
      normalizeRegistrationEmailSuffixDomains([
        '@example.com',
        'Example.com',
        '',
        '-invalid.com',
        'foo..bar.com',
        ' @foo.bar ',
        '@foo.bar',
        '*.EDU.CN',
        '*.edu.cn'
      ])
    ).toEqual(['example.com', 'foo.bar', '*.edu.cn'])
  })

  it.each([
    ['supports separators and deduplicates', '\n  @example.com,example.com，@foo.bar\t@FOO.bar *.EDU.CN  ', ['example.com', 'foo.bar', '*.edu.cn']],
    ['drops tokens containing invalid chars', '@exa!mple.com, @foo.bar, @bad#token.com, @ok-domain.com', ['foo.bar', 'ok-domain.com']],
    ['drops structurally invalid domains', '@-bad.com, @foo..bar.com, @foo.bar, @xn--ok.com, *., *, *.@, *.foo', ['foo.bar', 'xn--ok.com']],
    ['returns an empty list for blank input', '   \n \n', []]
  ])('parseRegistrationEmailSuffixWhitelistInput %s', (_name, input, expected) => {
    expect(parseRegistrationEmailSuffixWhitelistInput(input)).toEqual(expected)
  })

  it('normalizeRegistrationEmailSuffixWhitelist returns canonical @domain list', () => {
    expect(
      normalizeRegistrationEmailSuffixWhitelist([
        '@Example.com',
        'foo.bar',
        '',
        '-invalid.com',
        ' @foo.bar ',
        '*.EDU.CN'
      ])
    ).toEqual(['@example.com', '@foo.bar', '*.edu.cn'])
  })

  it('isRegistrationEmailSuffixDomainValid matches backend-compatible domain rules', () => {
    const valid = ['example.com', 'foo-bar.example.com', '*.edu.cn']
    const invalid = ['-bad.com', 'foo..bar.com', 'localhost', '*.foo', '*', '*.@']
    expect(valid.filter((domain) => !isRegistrationEmailSuffixDomainValid(domain))).toEqual([])
    expect(invalid.filter((domain) => isRegistrationEmailSuffixDomainValid(domain))).toEqual([])
  })

  it('isRegistrationEmailSuffixAllowed applies exact and wildcard suffixes, allowing all when empty', () => {
    const cases: [string, string[], boolean][] = [
      ['user@example.com', [], true],
      ['user@example.com', ['@example.com'], true],
      ['user@sub.example.com', ['@example.com'], false],
      ['user@qq.com', ['@qq.com'], true],
      ['user@sub.qq.com', ['@qq.com'], false],
      ['student@cs.edu.cn', ['*.edu.cn'], true],
      ['student@edu.cn', ['*.edu.cn'], true],
      ['student@foo.cn', ['*.edu.cn'], false],
      ['user@a.com', ['@a.com', '*.b.cn'], true],
      ['user@school.b.cn', ['@a.com', '*.b.cn'], true],
      ['user@b.cn', ['@a.com', '*.b.cn'], true],
      ['user@c.cn', ['@a.com', '*.b.cn'], false]
    ]
    for (const [email, whitelist, expected] of cases) {
      expect(isRegistrationEmailSuffixAllowed(email, whitelist), `${email} ${whitelist}`).toBe(expected)
    }
  })

  it('formatRegistrationEmailSuffixWhitelistForMessage lists up to five entries', () => {
    expect(
      formatRegistrationEmailSuffixWhitelistForMessage(
        ['@a.com', '@b.com', '@c.com', '@d.com', '@e.com'],
        { separator: ', ', more: (count) => `and ${count} more` }
      )
    ).toBe('@a.com, @b.com, @c.com, @d.com, @e.com')
    expect(
      formatRegistrationEmailSuffixWhitelistForMessage(
        ['@a.com', '@b.com', '@c.com', '@d.com', '@e.com', '*.edu.cn', '@f.com'],
        { separator: ', ', more: (count) => `and ${count} more` }
      )
    ).toBe('@a.com, @b.com, @c.com, @d.com, @e.com, and 2 more')
  })
})
