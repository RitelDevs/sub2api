<template>
  <div>
    <button type="button" @click="openModal" class="bell" :aria-label="bellLabel" :title="bellLabel">
      <Icon name="bell" :stroke-width="2" class="h-[22px] w-[22px]" />
      <span v-if="lottery.available > 0" data-testid="lottery-notification-badge" class="bell-count">{{ lottery.available > 99 ? '99+' : lottery.available }}</span>
      <span v-else-if="unreadCount > 0" class="bell-dot"></span>
    </button>
    <BaseDialog :show="isModalOpen" :title="t('announcements.title')" width="wide" :z-index="100" :close-on-click-outside="true" @close="closeModal">
              <section v-if="lottery.pendingPools.length" class="mb-4 rounded-[26px] bg-emerald-100 px-5 py-4 dark:bg-emerald-900" data-testid="lottery-notifications">
                <div class="mb-2 flex items-center justify-between gap-2">
                  <AppHeading as="h3" variant="subtle">{{ t('lottery.pendingDraws') }}</AppHeading>
                  <span class="text-xs font-medium text-emerald-700 dark:text-emerald-400">{{ t('lottery.drawCount', { count: lottery.available }) }}</span>
                </div>
                <router-link
                  v-for="pool in lottery.pendingPools"
                  :key="pool.id"
                  :to="{ path: '/lottery', query: { pool: pool.id } }"
                  class="flex min-w-0 items-center gap-3 rounded-lg py-3 transition-colors hover:bg-gray-50 dark:hover:bg-dark-700"
                  @click="closeModal"
                >
                  <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300"><Icon name="gift" /></span>
                  <span class="min-w-0 flex-1">
                    <span class="block break-words text-sm font-medium text-gray-900 dark:text-white">{{ pool.name }}</span>
                    <span class="mt-1 block text-xs text-gray-500">{{ t('lottery.pendingPool', { count: pool.available }) }}<span v-if="!pool.draw_enabled"> · {{ t('lottery.paused') }}</span></span>
                  </span>
                  <Icon name="chevronRight" size="sm" class="shrink-0 text-gray-400" />
                </router-link>
              </section>
      <div v-if="unreadCount > 0" class="mb-4 flex items-center justify-between gap-3 text-sm text-gray-500 dark:text-gray-400">
        <span>{{ unreadCount }} {{ t('announcements.unread') }}</span>
        <button type="button" @click="markAllAsRead" :disabled="loading" class="btn btn-secondary btn-sm">{{ t('announcements.markAllRead') }}</button>
      </div>
      <div v-if="loading" class="flex justify-center py-12"><LoadingSpinner /></div>
      <div v-else-if="announcements.length > 0" class="segmented">
        <button v-for="item in announcements" :key="item.id" type="button" class="segmented-row is-interactive" @click="openDetail(item)">
          <BrandShape :shape="item.read_at ? 'circle' : 'clover'" :tone="item.read_at ? 'neutral' : 'dot'" :size="14" />
          <span class="min-w-0 flex-1">
            <span class="block truncate font-semibold">{{ item.title }}</span>
            <span class="mt-1 flex flex-wrap items-center gap-2 text-xs text-gray-500 dark:text-gray-400"><time>{{ formatRelativeTime(item.created_at) }}</time><span v-if="!item.read_at">{{ t('announcements.unread') }}</span></span>
          </span>
          <Icon name="chevronRight" size="sm" />
        </button>
      </div>
      <EmptyState v-else :title="t('announcements.empty')" :description="t('announcements.emptyDescription')" />
    </BaseDialog>
    <BaseDialog :show="detailModalOpen && !!selectedAnnouncement" :title="selectedAnnouncement?.title || t('announcements.title')" width="wide" :z-index="110" :close-on-click-outside="true" @close="closeDetail">
      <template v-if="selectedAnnouncement">
        <div class="mb-4 flex flex-wrap items-center gap-3 text-sm text-gray-500 dark:text-gray-400"><time>{{ formatRelativeWithDateTime(selectedAnnouncement.created_at) }}</time><span>{{ selectedAnnouncement.read_at ? t('announcements.read') : t('announcements.unread') }}</span></div>
        <DialogMarkdown class="markdown-body prose prose-sm max-w-none dark:prose-invert" :content="selectedAnnouncement.content" />
      </template>
      <template #footer>
        <div v-if="selectedAnnouncement" class="flex w-full flex-wrap items-center justify-between gap-3">
          <span class="text-xs text-gray-500 dark:text-gray-400">{{ selectedAnnouncement.read_at ? t('announcements.readStatus') : t('announcements.markReadHint') }}</span>
          <div class="flex flex-wrap gap-3"><button type="button" class="btn btn-secondary" @click="closeDetail">{{ t('common.close') }}</button><button v-if="!selectedAnnouncement.read_at" type="button" class="btn btn-primary" @click="markAsReadAndClose(selectedAnnouncement.id)">{{ t('announcements.markRead') }}</button></div>
        </div>
      </template>
    </BaseDialog>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import AppHeading from './AppHeading.vue'
import BaseDialog from './BaseDialog.vue'
import BrandShape from '@/components/brand/BrandShape.vue'
import EmptyState from './EmptyState.vue'
import LoadingSpinner from './LoadingSpinner.vue'
import { useI18n } from 'vue-i18n'
import { storeToRefs } from 'pinia'
import DialogMarkdown from './DialogMarkdown.vue'
import { useAppStore } from '@/stores/app'
import { useAnnouncementStore } from '@/stores/announcements'
import { useLotteryStore } from '@/stores/lottery'
import { formatRelativeTime, formatRelativeWithDateTime } from '@/utils/format'
import type { UserAnnouncement } from '@/types'
import Icon from '@/components/icons/Icon.vue'
import '@/styles/announcement-markdown.css'

const { t } = useI18n()
const appStore = useAppStore()
const announcementStore = useAnnouncementStore()
const lottery = useLotteryStore()
const bellLabel = computed(() => lottery.available > 0
  ? t('lottery.notificationsWithDraws', { count: lottery.available })
  : t('lottery.notifications'))
let lotteryTimer: ReturnType<typeof setInterval> | undefined
let lotteryRefreshPending = false

// Use store state (storeToRefs for reactivity)
const { announcements, loading } = storeToRefs(announcementStore)
const unreadCount = computed(() => announcementStore.unreadCount)

// Local modal state
const isModalOpen = ref(false)
const detailModalOpen = ref(false)
const selectedAnnouncement = ref<UserAnnouncement | null>(null)

// Methods
function openModal() {
  isModalOpen.value = true
  void lottery.refresh(true)
}

async function refreshLottery() {
  // Restoring one tab can fire both visibilitychange and focus.
  if (document.hidden || lotteryRefreshPending) return
  lotteryRefreshPending = true
  try {
    await appStore.fetchPublicSettings(true)
    if (lotteryTimer !== undefined && !document.hidden) await lottery.refresh()
  } finally {
    lotteryRefreshPending = false
  }
}

function closeModal() {
  isModalOpen.value = false
}

function openDetail(announcement: UserAnnouncement) {
  selectedAnnouncement.value = announcement
  detailModalOpen.value = true
  if (!announcement.read_at) {
    markAsRead(announcement.id)
  }
}

defineExpose({ openDetail })

function closeDetail() {
  detailModalOpen.value = false
  selectedAnnouncement.value = null
}

async function markAsRead(id: number) {
  try {
    const marked = await announcementStore.markAsRead(id)
    if (!marked) appStore.showError(t('common.unknownError'))
    return marked
  } catch (err: any) {
    appStore.showError(err?.message || t('common.unknownError'))
    return false
  }
}

async function markAsReadAndClose(id: number) {
  if (!await markAsRead(id)) return
  appStore.showSuccess(t('announcements.markedAsRead'))
  closeDetail()
}

async function markAllAsRead() {
  try {
    await announcementStore.markAllAsRead()
    appStore.showSuccess(t('announcements.allMarkedAsRead'))
  } catch (err: any) {
    appStore.showError(err?.message || t('common.unknownError'))
  }
}

onMounted(() => {
  window.addEventListener('focus', refreshLottery)
  document.addEventListener('visibilitychange', refreshLottery)
  lotteryTimer = setInterval(refreshLottery, 60_000)
})

onBeforeUnmount(() => {
  window.removeEventListener('focus', refreshLottery)
  document.removeEventListener('visibilitychange', refreshLottery)
  clearInterval(lotteryTimer)
  lotteryTimer = undefined
})

</script>

<style scoped>
.bell { position: relative; display: grid; width: 48px; height: 48px; place-items: center; border-radius: 24px; background: var(--ritel-surface-3); transition: border-radius var(--ritel-move-fast), background-color var(--ritel-duration-fx); }
.bell:hover { background: var(--ritel-surface-4); }
.bell:active { border-radius: 12px; }
.bell-dot { position: absolute; top: 10px; right: 10px; width: 12px; height: 12px; background: var(--ritel-dot); clip-path: var(--ritel-shape-clover); }
.bell-count { position: absolute; top: -4px; right: -4px; min-width: 22px; padding: 0 6px; border-radius: 11px; background: var(--ritel-orange-container); color: var(--ritel-on-orange-container); font-size: .8125rem; font-weight: 700; }
</style>
