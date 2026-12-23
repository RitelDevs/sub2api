import { ref } from 'vue'
import { getPublicSettings } from '@/api/auth'
import type { PublicSettings } from '@/types'

// Authentication requirements are unknown until settings arrive. A failed fetch
// must not enable a form without its agreement or verification challenge.
export function useAuthSettings(apply: (settings: PublicSettings) => void | Promise<void>) {
  const ready = ref(false)
  const failed = ref(false)
  async function load() {
    failed.value = false
    ready.value = false
    try {
      const settings = await getPublicSettings()
      await apply(settings)
      ready.value = true
    } catch {
      failed.value = true
    }
  }
  return { ready, failed, load }
}
