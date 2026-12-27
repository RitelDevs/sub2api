import { readonly, ref } from 'vue'

/** Only submitting a search changes the keyword used by paging, refresh and retry. */
export function useListSearch(restart: () => void) {
  const search = ref('')
  const appliedSearch = ref('')

  function applySearch() {
    appliedSearch.value = search.value.trim()
    restart()
  }

  // A delayed input event can outlive a reset or an explicit submit.
  function onSearch(value: string) {
    if (value === search.value && value.trim() !== appliedSearch.value) applySearch()
  }

  return { search, appliedSearch: readonly(appliedSearch), applySearch, onSearch }
}
