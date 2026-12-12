import { describe, expect, it } from 'vitest'
import { skipUnavailableEffect } from '../optionalEffect'

describe('optional visual effects', () => {
  it('allows the current page to keep working when its decoration cannot load', async () => {
    const failure = new TypeError('Failed to fetch dynamically imported module: /assets/skyline.js')
    await expect(Promise.reject(failure).catch(skipUnavailableEffect)).resolves.toBeUndefined()
  })

  it('preserves unexpected errors so application failures are still reported', async () => {
    const failure = new TypeError('Cannot read properties of undefined')
    await expect(Promise.reject(failure).catch(skipUnavailableEffect)).rejects.toBe(failure)
  })
})
