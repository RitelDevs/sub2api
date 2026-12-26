import { computed, ref, shallowRef } from 'vue'
import { getPublicSettings } from '@/api/auth'
import type { PublicSettings } from '@/types'

// Authentication requirements are unknown until settings arrive. A failed fetch
// must not enable a form without its agreement or verification challenge.
export function useAuthSettings(apply: (settings: PublicSettings) => void | Promise<void>) {
  const settings = shallowRef<PublicSettings>()
  const ready = computed(() => Boolean(settings.value))
  const failed = ref(false)
  async function load() {
    failed.value = false
    settings.value = undefined
    try {
      const result = await getPublicSettings()
      await apply(result)
      settings.value = result
    } catch {
      failed.value = true
    }
  }
  return { ready, failed, load, settings }
}
