// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { detectIOSDevice, detectMobileDevice } from '../device'

const iPadDesktopMode = {
  navigator: {
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15',
    platform: 'MacIntel',
    maxTouchPoints: 5,
  },
}
const android = {
  navigator: {
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/136.0 Mobile Safari/537.36',
    maxTouchPoints: 5,
  },
}
const desktopMac = {
  navigator: {
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/136.0 Safari/537.36',
    platform: 'MacIntel',
    maxTouchPoints: 0,
  },
  matchMedia: () => ({ matches: false }),
}

describe('detectMobileDevice', () => {
  it.each([
    ['userAgentData.mobile', { navigator: { userAgent: 'Mozilla/5.0', userAgentData: { mobile: true } } }, true],
    ['the mobile UA token', android, true],
    ['iPadOS desktop mode', iPadDesktopMode, true],
    ['touch-first input capabilities', {
      navigator: { userAgent: 'Mozilla/5.0', maxTouchPoints: 10 },
      matchMedia: (query: string) => ({ matches: query === '(pointer: coarse)' || query === '(hover: none)' }),
    }, true],
    ['a desktop environment', desktopMac, false],
  ])('classifies %s', (_name, env, expected) => {
    expect(detectMobileDevice(env)).toBe(expected)
  })
})

describe('detectIOSDevice', () => {
  it.each([
    ['an iPhone UA token', {
      navigator: {
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1',
        maxTouchPoints: 5,
      },
    }, true],
    ['iPadOS desktop mode', iPadDesktopMode, true],
    ['Android', android, false],
    ['desktop macOS without touch', desktopMac, false],
  ])('classifies %s', (_name, env, expected) => {
    expect(detectIOSDevice(env)).toBe(expected)
  })
})
