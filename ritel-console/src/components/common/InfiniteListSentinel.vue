<template>
  <div ref="sentinel" class="infinite-list-sentinel" :aria-busy="loading || undefined">
    <button v-if="error" type="button" class="infinite-list-action" @click="$emit('retry')">
      {{ retryLabel }}
    </button>
    <span v-else-if="loading" role="status">{{ t('common.loading') }}</span>
    <button v-else-if="hasMore" type="button" class="infinite-list-action" @click="$emit('load-more')">
      {{ copy }}
    </button>
  </div>
</template>

<script setup lang="ts">
import { consoleUiMessages } from '@/i18n/consoleCopy'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{ loading?: boolean; error?: unknown; hasMore: boolean; progress?: number }>()
const emit = defineEmits<{ 'load-more': []; retry: [] }>()
const { t, locale } = useI18n()
const sentinel = ref<HTMLElement | null>(null)
const copy = computed(() => consoleUiMessages(locale?.value ?? 'en').loadMore)
const retryLabel = computed(() => consoleUiMessages(locale?.value ?? 'en').retry)

onMounted(() => {
  if (typeof IntersectionObserver === 'undefined') return
  const observer = new IntersectionObserver(entries => {
    if (entries[entries.length - 1]?.isIntersecting) emit('load-more')
  }, { rootMargin: '0px 0px 480px 0px' })

  // Scrolling during an append can keep the sentinel intersecting across both layouts.
  // Re-observe each ready page to get a fresh intersection even without a threshold crossing.
  watch([() => props.hasMore && !props.loading && !props.error, () => props.progress], ([ready], _, onCleanup) => {
    if (!ready || !sentinel.value) return
    observer.observe(sentinel.value)
    onCleanup(() => {
      observer.disconnect()
      observer.takeRecords()
    })
  }, { immediate: true, flush: 'post' })
})
</script>

<style scoped>
.infinite-list-sentinel { min-height: 1px; display: flex; justify-content: center; color: var(--theme-text-secondary); font-size: .875rem; }
.infinite-list-sentinel:has(button), .infinite-list-sentinel:has([role="status"]) { padding: 1.25rem 0; }
.infinite-list-action { padding: .5rem 1rem; text-decoration: underline; text-underline-offset: .25em; }
.infinite-list-action:focus-visible { outline: 2px solid currentColor; outline-offset: 3px; }
</style>
