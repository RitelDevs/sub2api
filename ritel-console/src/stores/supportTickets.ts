/**
 * Sidebar badge counts for support tickets: tickets with unread admin replies
 * (users) and tickets waiting for an admin (admins). Refreshed on login, on
 * navigation at most once a minute, and right after ticket actions — no timer.
 */
import { defineStore } from 'pinia'
import { ref } from 'vue'
import {
  SUPPORT_TICKET_ATTACHMENT_DEFAULT_MAX_BYTES,
  SUPPORT_TICKET_ATTACHMENT_DEFAULT_MAX_PER_MESSAGE,
  getAdminSummary,
  getMySummary,
} from '@/api/supportTickets'
import { FeatureFlags, resolveFeatureFlag } from '@/utils/featureFlags'
import { useAppStore } from './app'
import { useAuthStore } from './auth'

const THROTTLE_MS = 60_000

export const useSupportTicketStore = defineStore('supportTickets', () => {
  const userUnread = ref(0)
  const adminPending = ref(0)
  const banned = ref(false)
  const tempBannedUntil = ref<string>()
  // Keep a confirmed limit stable during a refresh so an unchanged summary
  // doesn't invalidate an open confirmation. Editors wait for the result.
  const maxMessageChars = ref<number>()
  const limitStatus = ref<'checking' | 'ready' | 'unavailable'>('checking')
  const attachmentMaxBytes = ref(SUPPORT_TICKET_ATTACHMENT_DEFAULT_MAX_BYTES)
  const attachmentMaxPerMessage = ref(SUPPORT_TICKET_ATTACHMENT_DEFAULT_MAX_PER_MESSAGE)
  let lastFetch = 0
  let generation = 0

  async function refresh(force = false) {
    const authStore = useAuthStore()
    const appStore = useAppStore()
    // Observers only manage accounts and have no ticket menu.
    if (!authStore.isAuthenticated || authStore.isObserver || !resolveFeatureFlag(appStore.cachedPublicSettings, FeatureFlags.supportTickets)) {
      reset()
      return
    }
    const now = Date.now()
    if (!force && lastFetch > 0 && now - lastFetch < THROTTLE_MS) return
    lastFetch = now
    const current = ++generation
    limitStatus.value = 'checking'
    try {
      const summary = await (authStore.isAdmin ? getAdminSummary() : getMySummary())
      if (current !== generation) return
      maxMessageChars.value = summary.max_message_chars
      limitStatus.value = maxMessageChars.value ? 'ready' : 'unavailable'
      attachmentMaxBytes.value = summary.attachment_max_bytes || SUPPORT_TICKET_ATTACHMENT_DEFAULT_MAX_BYTES
      attachmentMaxPerMessage.value = summary.attachment_max_per_message || SUPPORT_TICKET_ATTACHMENT_DEFAULT_MAX_PER_MESSAGE
      if ('pending_count' in summary) {
        setAdminPending(summary.pending_count)
      } else {
        setUserUnread(summary.unread_count)
        banned.value = summary.banned
        tempBannedUntil.value = summary.temp_banned_until
      }
    } catch {
      // Let the next navigation retry.
      if (current === generation) {
        maxMessageChars.value = undefined
        limitStatus.value = 'unavailable'
        lastFetch = 0
      }
    }
  }

  function setUserUnread(count: number) {
    userUnread.value = Math.max(0, count)
  }

  function setAdminPending(count: number) {
    adminPending.value = Math.max(0, count)
  }

  function reset() {
    generation++
    lastFetch = 0
    userUnread.value = 0
    adminPending.value = 0
    banned.value = false
    tempBannedUntil.value = undefined
    maxMessageChars.value = undefined
    limitStatus.value = 'checking'
    attachmentMaxBytes.value = SUPPORT_TICKET_ATTACHMENT_DEFAULT_MAX_BYTES
    attachmentMaxPerMessage.value = SUPPORT_TICKET_ATTACHMENT_DEFAULT_MAX_PER_MESSAGE
  }

  return {
    userUnread, adminPending, banned, tempBannedUntil, maxMessageChars, limitStatus,
    attachmentMaxBytes, attachmentMaxPerMessage, refresh, setUserUnread, setAdminPending, reset,
  }
})
