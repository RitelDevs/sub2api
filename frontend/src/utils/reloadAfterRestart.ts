import { buildGatewayUrl } from '@/api/url'

export function reloadAfterRestart(previousBootId?: string) {
  // The retiring worker can still serve /health during a rolling restart.
  // Older servers have no boot ID, so keep their initial 8 second delay.
  const initialDelay = previousBootId ? 600 : 8000
  const interval = previousBootId ? 500 : 1000
  const healthUrl = buildGatewayUrl('/health')
  let nextProbe: ReturnType<typeof setTimeout>
  let probe: AbortController | undefined
  let stopped = false

  function reload() {
    if (stopped) return
    stop()
    window.location.reload()
  }

  // Preserve the fallback reload even when a reverse proxy stalls a probe.
  const deadline = setTimeout(reload, initialDelay + (previousBootId ? 30000 : 10000))
  function stop() {
    stopped = true
    clearTimeout(nextProbe)
    clearTimeout(deadline)
    probe?.abort()
  }

  async function poll() {
    const controller = new AbortController()
    probe = controller
    const timeout = setTimeout(() => controller.abort(), 2500)
    try {
      const response = await fetch(healthUrl, { cache: 'no-store', signal: controller.signal })
      const bootId = response.headers.get('x-sub2api-boot-id')
      // A rollback may restore a server without the header. Require a real
      // health response so a proxy's HTML fallback cannot signal readiness.
      if (
        response.ok &&
        (!previousBootId || bootId !== previousBootId) &&
        (await response.json())?.status === 'ok'
      ) {
        reload()
        return
      }
    } catch {
      // Disconnects, probe timeouts and non-JSON proxy responses are transient.
    } finally {
      clearTimeout(timeout)
    }
    if (!stopped) nextProbe = setTimeout(poll, interval)
  }

  nextProbe = setTimeout(poll, initialDelay)
  return stop
}
