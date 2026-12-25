import { computed, onScopeDispose, ref, shallowReactive, watch } from 'vue'
import { getBatchImageItemContent } from '@/api/batchImage'
import { useAppStore } from '@/stores/app'
import { hasImage, itemPreviewKey, type DetailItem } from './batchImageDomain'
import { createBatchImagePreviewCache } from './batchImagePreviewCache'
import { useBatchMessages } from './messages'

type Preview = { state: 'checking' | 'loading' | 'failed'; url?: never } | { state: 'ready'; url: string }

export function useBatchImagePreviews(items: () => DetailItem[], apiKey: () => string) {
  const cache = createBatchImagePreviewCache()
  const app = useAppStore()
  const { errorMessage } = useBatchMessages()
  const previews = shallowReactive(new Map<string, Preview>())
  const zoom = ref<DetailItem>()
  const preview = (item: DetailItem) => previews.get(itemPreviewKey(item))
  const zoomUrl = computed(() => zoom.value && preview(zoom.value)?.url)

  function release(id: string) {
    const url = previews.get(id)?.url
    if (url) URL.revokeObjectURL(url)
    if (zoom.value && itemPreviewKey(zoom.value) === id) zoom.value = undefined
    previews.delete(id)
  }
  function failed(item: DetailItem) {
    const id = itemPreviewKey(item)
    release(id)
    previews.set(id, { state: 'failed' })
    void cache.remove(id)
  }

  async function load(item: DetailItem, localOnly = false) {
    const id = itemPreviewKey(item)
    const previous = previews.get(id)
    if (!hasImage(item) || previous?.url || previous?.state === 'loading' || (localOnly && previous)) return
    const request: Preview = { state: localOnly ? 'checking' : 'loading' }
    previews.set(id, request)
    const current = () => previews.get(id) === request
    try {
      const cached = previous?.state === 'failed' ? null : await cache.get(id)
      if (!current()) return
      if (cached) {
        previews.set(id, { state: 'ready', url: URL.createObjectURL(cached) })
      } else if (localOnly) {
        previews.delete(id)
      } else {
        const blob = await getBatchImageItemContent(apiKey(), item.batch_id, item.custom_id, 0)
        if (!current()) return
        const thumbnail = await cache.createThumbnail(blob).catch(() => blob)
        if (!current()) return
        previews.set(id, { state: 'ready', url: URL.createObjectURL(thumbnail) })
        if (thumbnail !== blob || thumbnail.size <= 1024 * 1024) void cache.put(id, thumbnail)
      }
    } catch (error) {
      if (!current()) return
      failed(item)
      if (!localOnly) app.showError(errorMessage(error, 'loadPreviewFailed'))
    }
  }

  watch(items, rows => {
    const available = rows.filter(hasImage)
    const ids = new Set(available.map(itemPreviewKey))
    for (const id of previews.keys()) if (!ids.has(id)) release(id)
    if ('indexedDB' in window) for (const item of available) void load(item, true)
  }, { immediate: true })
  void cache.cleanup()
  const timer = setInterval(cache.cleanup, 60 * 60 * 1000)
  onScopeDispose(() => {
    clearInterval(timer)
    for (const id of previews.keys()) release(id)
    cache.close()
  })
  return { preview, load, failed, zoom, zoomUrl }
}
