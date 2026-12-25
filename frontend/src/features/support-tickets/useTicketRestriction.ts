import { computed, ref, watch } from 'vue'

/** Re-enable an open form when a temporary ban expires, even without a refresh. */
export function useTicketRestriction(banned: () => boolean | undefined, until: () => string | undefined) {
  const tempBanUntil = ref<string>()
  watch(until, (expiry, _, onCleanup) => {
    const deadline = expiry ? Date.parse(expiry) : 0
    let timer: ReturnType<typeof setTimeout> | undefined
    function check() {
      const remaining = deadline - Date.now()
      tempBanUntil.value = remaining > 0 ? expiry : undefined
      if (remaining > 0) timer = setTimeout(check, Math.min(remaining, 2_147_483_647))
    }
    check()
    onCleanup(() => clearTimeout(timer))
  }, { immediate: true })
  const blocked = computed(() => !!banned() || !!tempBanUntil.value)
  return { blocked, tempBanUntil }
}
