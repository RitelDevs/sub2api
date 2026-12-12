/** A published page hands the file to the viewer. A standalone browser uses the anchor's normal download. */
interface DownloadBridge {
  save(file: { filename: string; data: ArrayBuffer }): Promise<unknown>
}
export function bindSourceDownloads() {
  const host = (
    window as typeof window & { claude?: { use: (name: 'downloads') => Promise<DownloadBridge | null> } }
  ).claude
  if (!host) return
  void host
    .use('downloads')
    .then((api) => {
      if (!api) return
      document.addEventListener('click', async (event) => {
        const link =
          event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[download]') : null
        if (!link || !['prism-optics-source.zip', 'prism-studio-source.zip'].includes(link.download)) return
        event.preventDefault()
        try {
          const response = await fetch(link.href)
          if (!response.ok) throw new Error('Could not load source')
          await api.save({ filename: link.download, data: await response.arrayBuffer() })
        } catch (error) {
          if ((error as { code?: string }).code === 'declined') return
          const hint = link.closest('footer')?.querySelector('[data-download-status]')
          if (hint) hint.textContent = '暂时无法保存，可以打开源码链接下载。'
        }
      })
    })
    .catch(() => {
      /* Ordinary download anchors stay usable. */
    })
}
