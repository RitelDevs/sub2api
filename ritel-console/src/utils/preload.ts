// Vite supplies the complete, ordered dependency list for each dynamic import.
// Warm-ups, navigation and visible dialogs must all wait for the same assets.
const assets = new Map<string, Promise<void>>()

// Unlike a transfer failure, a parsed or evaluated module is cached for the
// lifetime of the document, even when the response was empty or truncated.
export class InvalidModuleError extends Error {
  constructor(message: string, readonly file?: string) { super(message) }

  async revalidate() {
    if (!this.file) return
    // WebKit may keep the malformed response even across document navigations.
    try {
      await refetchModule(`${import.meta.env.BASE_URL}${this.file}`)
    } catch {
      // A new document can point at a newer build even if the old URL is gone.
    }
  }
}

async function refetchModule(href: string) {
  const response = await fetch(href, { cache: 'reload', signal: AbortSignal.timeout(5000) })
  if (!response.ok) throw new Error('Module unavailable')
  await response.arrayBuffer()
}

function loadAsset(file: string): Promise<void> {
  const pending = assets.get(file)
  if (pending) return pending

  const href = `${import.meta.env.BASE_URL}${file}`
  const css = file.endsWith('.css')
  const rel = css ? 'stylesheet' : 'modulepreload'
  const previous = document.querySelector<HTMLLinkElement>(`link[rel="${rel}"][href="${href}"]`)
  if (previous && !previous.hasAttribute('data-load-failed')) return Promise.resolve()

  const task = prepareLink(href, rel, previous).catch(() => {
    assets.delete(file)
    throw new Error(`Unable to preload ${css ? 'CSS' : 'module'} for ${href}`)
  })
  assets.set(file, task)
  return task
}

async function prepareLink(href: string, rel: string, previous: HTMLLinkElement | null) {
  const css = rel === 'stylesheet'
  if (previous && !css) {
    // Replacing a failed modulepreload alone replays the same error on WebKit.
    // Revalidate only that URL, and only on a subsequent request for this asset.
    await refetchModule(href)
  }
  const link = document.createElement('link')
  link.rel = rel
  link.crossOrigin = ''
  link.href = href
  if (!css) link.as = 'script'
  await new Promise<void>((resolve, reject) => {
    link.onload = () => {
      if (css && !link.sheet?.cssRules.length) reject(new Error('Empty stylesheet'))
      else resolve()
    }
    link.onerror = reject
    // Preserve cascade order when retrying a stylesheet shared by multiple views.
    if (previous) previous.replaceWith(link)
    else document.head.append(link)
    if (!css && !link.relList.supports('modulepreload')) resolve()
  }).catch(error => {
    link.setAttribute('data-load-failed', '')
    throw error
  }).finally(() => {
    link.onload = null
    link.onerror = null
  })
}

export async function __vitePreload<T>(load: () => Promise<T>, dependencies: string[] = []) {
  try {
    // Importing a module with a missing child can permanently poison its module
    // graph in WebKit. Don't evaluate the parent until its children are ready.
    await Promise.all(dependencies.map(loadAsset))
    const result = await load()
    // All dynamically loaded application modules expose exports. Don't let an
    // empty namespace replace a valid Vue Router loader with undefined.
    if (result && Object.prototype.toString.call(result) === '[object Module]' && !Object.keys(result).length) {
      throw new InvalidModuleError('Empty module', dependencies[0])
    }
    return result
  } catch (cause) {
    const error = cause instanceof SyntaxError ? new InvalidModuleError(cause.message, dependencies[0]) : cause
    const event = Object.assign(new Event('vite:preloadError', { cancelable: true }), { payload: error })
    if (window.dispatchEvent(event)) throw error
  }
}
