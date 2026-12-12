import { afterEach, describe, expect, it, vi } from 'vitest'
import { __vitePreload, InvalidModuleError } from '../preload'

function loadStylesheet(link: Element) {
  Object.defineProperty(link, 'sheet', { value: { cssRules: [{ cssText: 'body {}' }] } })
  link.dispatchEvent(new Event('load'))
}

afterEach(() => {
  document.head.querySelectorAll('link').forEach(link => link.remove())
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('production import dependencies', () => {
  it('rejects a broken module before the router caches it as a valid view', async () => {
    const empty = { [Symbol.toStringTag]: 'Module' }
    await expect(__vitePreload(async () => empty)).rejects.toBeInstanceOf(InvalidModuleError)
    await expect(__vitePreload(async () => { throw new SyntaxError('truncated') })).rejects.toBeInstanceOf(InvalidModuleError)
    await expect(__vitePreload(async () => ({ default: 0 }))).resolves.toEqual({ default: 0 })
  })

  it('blocks both a route warm-up and navigation until the shared stylesheet loads', async () => {
    const load = vi.fn().mockResolvedValue('ready')
    const first = __vitePreload(load, ['assets/shared.css'])
    const second = __vitePreload(load, ['assets/shared.css'])
    const sheets = document.querySelectorAll('link[rel=stylesheet]')
    expect(sheets).toHaveLength(1)
    await Promise.resolve()
    expect(load).not.toHaveBeenCalled()
    loadStylesheet(sheets[0])
    await expect(Promise.all([first, second])).resolves.toEqual(['ready', 'ready'])
  })

  it('retries only the missing stylesheet in its original cascade position', async () => {
    const load = vi.fn().mockResolvedValue('styled')
    const dependencies = ['assets/panel.css', 'assets/controls.css']
    const request = __vitePreload(load, dependencies)
    const [failed, controls] = document.querySelectorAll('link')
    failed.dispatchEvent(new Event('error'))
    loadStylesheet(controls)
    await expect(request).rejects.toThrow('Unable to preload CSS')
    expect(load).not.toHaveBeenCalled()
    const retry = __vitePreload(load, dependencies)
    const links = document.querySelectorAll('link')
    expect(links).toHaveLength(2)
    expect(links[0]).not.toBe(failed)
    expect(links[1]).toBe(controls)
    loadStylesheet(links[0])
    await expect(retry).resolves.toBe('styled')
  })

  it('treats a successful empty stylesheet response as a recoverable failure', async () => {
    const load = vi.fn()
    const request = __vitePreload(load, ['assets/empty.css'])
    document.querySelector('link')!.dispatchEvent(new Event('load'))
    await expect(request).rejects.toThrow('Unable to preload CSS')
    expect(load).not.toHaveBeenCalled()
  })

  it('keeps a failed child out of the module graph and shares one revalidation across retries', async () => {
    vi.spyOn(DOMTokenList.prototype, 'supports').mockReturnValue(true)
    const fetch = vi.fn().mockResolvedValue(new Response('export default 42'))
    vi.stubGlobal('fetch', fetch)
    const load = vi.fn().mockResolvedValue('ready')
    const request = () => __vitePreload(load, ['assets/parent.js', 'assets/child.js'])
    const first = request()
    const [parent, child] = document.querySelectorAll('link')
    parent.dispatchEvent(new Event('load'))
    child.dispatchEvent(new Event('error'))
    await expect(first).rejects.toThrow('Unable to preload module')
    expect(load).not.toHaveBeenCalled()
    expect(fetch).not.toHaveBeenCalled()
    const retries = Promise.all([request(), request()])
    await vi.waitFor(() => expect(child.isConnected).toBe(false))
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(fetch).toHaveBeenCalledWith('/assets/child.js', expect.objectContaining({ cache: 'reload' }))
    expect(document.querySelector('link')).toBe(parent)
    document.querySelector('link[href="/assets/child.js"]')!.dispatchEvent(new Event('load'))
    await expect(retries).resolves.toEqual(['ready', 'ready'])
  })
})
