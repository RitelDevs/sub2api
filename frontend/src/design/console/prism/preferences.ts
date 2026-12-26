import { computed, ref } from 'vue'

export function usePrismPreferences() {
  const night = ref(false)
  return {
    night,
    surface: computed(() => ({})),
    theme: { setTheme: (value: string) => { night.value = value === 'dark' } },
  }
}
