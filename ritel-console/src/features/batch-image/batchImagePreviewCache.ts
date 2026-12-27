type PreviewCacheRecord = {
  key: string
  blob: Blob
  size: number
  createdAt: number
  lastAccessedAt: number
}

type PreviewImageSource = ImageBitmap | HTMLImageElement

const DB_NAME = 'sub2api-batch-image-preview-cache'
const STORE_NAME = 'thumbnails'
const THUMBNAIL_MAX_EDGE = 360
const THUMBNAIL_QUALITY = 0.72
const MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000
const MAX_ENTRIES = 120
const MAX_BYTES = 48 * 1024 * 1024

function idbRequest<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export function createBatchImagePreviewCache() {
  let databasePromise: Promise<IDBDatabase | null> | null = null

  async function openDatabase() {
    if (typeof window === 'undefined' || !('indexedDB' in window)) return null
    if (databasePromise) return databasePromise
    databasePromise = new Promise<IDBDatabase | null>(resolve => {
      const request = window.indexedDB.open(DB_NAME, 1)
      request.onupgradeneeded = () => {
        const db = request.result
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'key' })
          store.createIndex('lastAccessedAt', 'lastAccessedAt', { unique: false })
        }
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => resolve(null)
      request.onblocked = () => resolve(null)
    }).catch(() => null)
    return databasePromise
  }

  async function get(key: string): Promise<Blob | null> {
    const db = await openDatabase()
    if (!db) return null
    const store = db.transaction(STORE_NAME, 'readwrite').objectStore(STORE_NAME)
    const record = await idbRequest<PreviewCacheRecord | undefined>(store.get(key))
    if (!record?.blob) return null
    const now = Date.now()
    if (now - record.createdAt > MAX_AGE_MS) {
      store.delete(key)
      return null
    }
    store.put({ ...record, lastAccessedAt: now })
    return record.blob
  }

  async function put(key: string, blob: Blob) {
    const db = await openDatabase()
    if (!db) return
    const now = Date.now()
    const record: PreviewCacheRecord = { key, blob, size: blob.size, createdAt: now, lastAccessedAt: now }
    await idbRequest(db.transaction(STORE_NAME, 'readwrite').objectStore(STORE_NAME).put(record)).catch(() => null)
    await cleanup()
  }

  async function remove(key: string) {
    const db = await openDatabase()
    if (!db) return
    await idbRequest(db.transaction(STORE_NAME, 'readwrite').objectStore(STORE_NAME).delete(key)).catch(() => null)
  }

  async function cleanup() {
    const db = await openDatabase()
    if (!db) return
    const records = await idbRequest<PreviewCacheRecord[]>(db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).getAll()).catch(() => [])
    if (!records.length) return
    const now = Date.now()
    const sorted = [...records].sort((a, b) => a.lastAccessedAt - b.lastAccessedAt)
    const deleteKeys = new Set<string>()
    let totalBytes = 0
    let keptCount = 0
    for (const record of sorted) {
      if (now - record.createdAt > MAX_AGE_MS) {
        deleteKeys.add(record.key)
        continue
      }
      totalBytes += record.size || record.blob?.size || 0
      keptCount += 1
    }
    for (const record of sorted) {
      if (deleteKeys.has(record.key)) continue
      if (keptCount <= MAX_ENTRIES && totalBytes <= MAX_BYTES) break
      deleteKeys.add(record.key)
      totalBytes -= record.size || record.blob?.size || 0
      keptCount -= 1
    }
    if (!deleteKeys.size) return
    const store = db.transaction(STORE_NAME, 'readwrite').objectStore(STORE_NAME)
    for (const key of deleteKeys) store.delete(key)
  }

  async function createThumbnail(blob: Blob): Promise<Blob> {
    const source = await loadPreviewImageSource(blob)
    const scale = Math.min(1, THUMBNAIL_MAX_EDGE / Math.max(source.width, source.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(source.width * scale))
    canvas.height = Math.max(1, Math.round(source.height * scale))
    try {
      const context = canvas.getContext('2d')
      if (!context) throw new Error('canvas unavailable')
      context.drawImage(source.image, 0, 0, canvas.width, canvas.height)
    } finally {
      source.close()
    }
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(thumbnail => thumbnail ? resolve(thumbnail) : reject(new Error('thumbnail unavailable')), 'image/webp', THUMBNAIL_QUALITY)
    })
  }

  function close() {
    void databasePromise?.then(db => db?.close())
    databasePromise = null
  }

  // Storage may be blocked, full or unavailable. It must never block the on-demand preview.
  return {
    get: (key: string) => get(key).catch(() => null),
    put: (key: string, blob: Blob) => put(key, blob).catch(() => undefined),
    remove: (key: string) => remove(key).catch(() => undefined),
    cleanup: () => cleanup().catch(() => undefined),
    close, createThumbnail,
  }
}

async function loadPreviewImageSource(blob: Blob): Promise<{ image: PreviewImageSource; width: number; height: number; close: () => void }> {
  if ('createImageBitmap' in window) {
    const bitmap = await window.createImageBitmap(blob)
    return { image: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() }
  }
  const url = URL.createObjectURL(blob)
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image()
      element.onload = () => resolve(element)
      element.onerror = () => reject(new Error('image unavailable'))
      element.src = url
    })
    return { image, width: image.naturalWidth || image.width, height: image.naturalHeight || image.height, close: () => URL.revokeObjectURL(url) }
  } catch (error) {
    URL.revokeObjectURL(url)
    throw error
  }
}
