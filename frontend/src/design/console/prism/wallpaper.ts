import { inject, onScopeDispose, provide, ref, shallowRef, type InjectionKey } from 'vue'

function createWallpaper() {
  const image = shallowRef<{ url: string; name: string; kind: 'image' | 'video' } | null>(null)
  const failure = ref<'unsupported' | 'decode' | null>(null)
  const opacity = ref(26)
  const blur = ref(2)
  const dim = ref(12)
  function clear() {
    if (image.value) URL.revokeObjectURL(image.value.url)
    image.value = null
    failure.value = null
  }
  function select(file: File) {
    const video = /^(video\/mp4|video\/webm)$/.test(file.type)
    if (!video && !/^image\/(png|jpeg|webp|gif|avif)$/.test(file.type)) { failure.value = 'unsupported'; return }
    const url = URL.createObjectURL(file)
    clear()
    image.value = { url, name: file.name, kind: video ? 'video' : 'image' }
  }
  function onMediaError(event: Event) {
    const media = event.currentTarget as HTMLMediaElement | HTMLImageElement
    if (media.getAttribute('src') !== image.value?.url) return
    clear()
    failure.value = 'decode'
  }
  onScopeDispose(clear)
  return { image, opacity, blur, dim, clear, select, failure, onMediaError }
}
const wallpaperKey: InjectionKey<ReturnType<typeof createWallpaper>> = Symbol('prism-wallpaper')
export function providePrismWallpaper() {
  const wallpaper = createWallpaper()
  provide(wallpaperKey, wallpaper)
  return wallpaper
}
export function usePrismWallpaper() { return inject(wallpaperKey)! }
