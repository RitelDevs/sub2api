<template>
  <div v-if="current" class="notice">
    <button type="button" class="notice-open" @click="emit('open', current)">
      <BrandShape shape="clover" tone="dot" :size="14" aria-hidden="true" />
      <strong>{{ current.title }}</strong>
      <Icon name="chevronRight" size="sm" :stroke-width="2.2" aria-hidden="true" />
    </button>
    <button v-if="items.length > 1" type="button" class="notice-next" :aria-label="`${t('pagination.next')} (${index + 1}/${items.length})`" @click="index = (index + 1) % items.length">{{ index + 1 }}/{{ items.length }}</button>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDocumentVisibility } from '@vueuse/core'
import BrandShape from '@/components/brand/BrandShape.vue'
import Icon from '@/components/icons/Icon.vue'
import { useAnnouncementStore } from '@/stores/announcements'
import type { UserAnnouncement } from '@/types'

/** 后台勾选“在顶栏显示”的公告。静止显示，有多条时由用户自己翻。 */
const emit = defineEmits<{ open: [announcement: UserAnnouncement] }>()
const { t } = useI18n()
const store = useAnnouncementStore()
const visibility = useDocumentVisibility()
const index = ref(0)
const items = ref<UserAnnouncement[]>([])
const current = computed(() => items.value[index.value])

// The API applies targeting and start times; expiry has to happen here, without a refresh.
watch([() => store.headerAnnouncements, visibility], ([announcements], _, onCleanup) => {
  let timer: ReturnType<typeof setTimeout>
  function refresh() {
    const now = Date.now()
    items.value = announcements.filter(item => !item.ends_at || Date.parse(item.ends_at) > now)
    if (index.value >= items.value.length) index.value = 0
    const end = Math.min(...items.value.map(item => item.ends_at ? Date.parse(item.ends_at) : Infinity))
    if (Number.isFinite(end)) timer = setTimeout(refresh, Math.min(end - now, 2_147_483_647))
  }
  refresh()
  onCleanup(() => clearTimeout(timer))
}, { immediate: true })
</script>

<style scoped>
.notice { display: flex; min-width: 0; flex: 1 0 100%; gap: 4px; }
.notice-open, .notice-next { min-height: 48px; background: var(--ritel-orange-container); color: var(--ritel-on-orange-container); transition: border-radius var(--ritel-move-fast); }
.notice-open { display: flex; min-width: 0; flex: 1; align-items: center; gap: 12px; padding: 0 20px; border-radius: 24px; text-align: left; }
.notice-open strong { min-width: 0; flex: 1; overflow: hidden; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.notice-next { padding: 0 20px; border-radius: 8px 24px 24px 8px; font-weight: 600; font-variant-numeric: tabular-nums; }
.notice-open:not(:only-child) { border-radius: 24px 8px 8px 24px; }
.notice-open:active, .notice-next:active { border-radius: 12px; }
</style>
