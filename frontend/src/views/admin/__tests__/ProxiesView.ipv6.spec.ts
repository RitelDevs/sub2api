import { describe, expect, it } from 'vitest'
import { parseProxyUrl, parseProxyBatchInput, proxyCopyFormats } from '@/components/admin/proxy/proxyUrl'

describe('proxy batch URL parsing (IPv6 support)', () => {
  it.each([
    ['socks5://[2001:db8::1]:1080', true],
    ['socks5h://[2001:db8::1]:1080', true],
    ['http://[::1]:8080', true],
    ['socks5://user:pass@[2001:db8::1]:1080', true],
    ['socks5://proxy.example.com:1080', true],
    ['http://192.168.1.1:8080', true],
    ['socks5://user:pass@proxy.example.com:1080', true],
    // bare IPv6 without brackets is ambiguous with host:port — rejected
    ['socks5://2001:db8::1:1080', false],
    // unsupported schemes / malformed ports stay invalid
    ['ipv6://[2001:db8::1]', false],
    ['ipv6://[2001:db8::1]:80', false],
    ['ftp://example.com:21', false],
    ['socks5://example.com:port', false],
    ['http://example.com:0', false],
    ['http://example.com:65536', false],
    ['https://[::1]:65535', true]
  ])('%s => %s', (line, expected) => {
    expect(parseProxyUrl(line) !== null).toBe(expected)
  })

  it('extracts bare IPv6 host without brackets', () => {
    const result = parseProxyUrl('socks5://user:pass@[2001:db8::1]:1080')
    expect(result).toEqual({ username: 'user', password: 'pass', host: '2001:db8::1', port: 1080, protocol: 'socks5' })
    expect(proxyCopyFormats(result!).map(format => format.value)).toEqual([
      'socks5://user:pass@[2001:db8::1]:1080', 'user:pass@[2001:db8::1]:1080', '[2001:db8::1]:1080',
    ])
  })

  it('normalizes protocols and counts bad lines and duplicate endpoints without discarding distinct users', () => {
    const result = parseProxyBatchInput([
      ' HTTP://user:pass@[::1]:80 ', '', 'https://user:pass@[::1]:80', 'ftp://a:1', 'socks5h://other:pass@[::1]:80',
    ].join('\r\n'))
    expect(result).toEqual({
      valid: 2, invalid: 1, duplicate: 1,
      proxies: [
        { protocol: 'http', username: 'user', password: 'pass', host: '::1', port: 80 },
        { protocol: 'socks5h', username: 'other', password: 'pass', host: '::1', port: 80 },
      ],
    })
  })
})
