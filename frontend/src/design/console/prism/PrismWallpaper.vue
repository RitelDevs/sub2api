<template>
  <div class="prism-wallpaper" aria-hidden="true" :style="{ opacity: opacity / 100 }">
    <video v-if="image?.kind === 'video'" ref="clip" :src="image.url" muted loop playsinline preload="auto" :style="mediaStyle" @loadeddata="sync" @error="onMediaError" />
    <img v-else-if="image" :src="image.url" alt="" :style="mediaStyle" @error="onMediaError" />
  </div>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { usePrismPreferences } from './preferences'
import { usePrismWallpaper } from './wallpaper'
const { image, opacity, blur, dim, onMediaError } = usePrismWallpaper()
const { scene } = usePrismPreferences()
const clip = ref<HTMLVideoElement>()
const mediaStyle = computed(() => ({ filter: `blur(${blur.value}px) brightness(${1 - dim.value / 100})` }))
let reduced: MediaQueryList | undefined
let focused = true
function sync() {
  const video = clip.value
  if (!video) return
  if (reduced?.matches || document.hidden || !focused || scene.value !== 'full') video.pause()
  else void video.play().catch(() => { /* A still first frame is available when autoplay is blocked. */ })
}
function onFocus() { focused = true; sync() }
function onBlur() { focused = false; sync() }
watch([scene, clip], sync, { flush: 'post' })
onMounted(() => {
  reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')
  focused = document.hasFocus()
  reduced?.addEventListener('change', sync)
  document.addEventListener('visibilitychange', sync)
  window.addEventListener('focus', onFocus)
  window.addEventListener('blur', onBlur)
  sync()
})
onBeforeUnmount(() => {
  clip.value?.pause(); reduced?.removeEventListener('change', sync)
  document.removeEventListener('visibilitychange', sync)
  window.removeEventListener('focus', onFocus); window.removeEventListener('blur', onBlur)
})
</script>
<style scoped>
.prism-wallpaper { position:fixed; z-index:-1; inset:0; overflow:hidden; pointer-events:none; }
.prism-wallpaper > * { width:100%; height:100%; max-width:none; object-fit:cover; }
@media (prefers-contrast:more),(forced-colors:active),(prefers-reduced-transparency:reduce) { .prism-wallpaper { display:none; } }
</style>
