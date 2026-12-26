import { computed, ref, watch, type Ref } from 'vue'
import {
  clearUserTempBan, getUserTicketBan, setUserTicketBan,
  type SupportTicketUser, type SupportTicketUserBanState,
} from '@/api/supportTickets'
import { useConfirmedAction } from '@/composables/useConfirmation'
import type { useTicketDetail } from './useTicketDetail'
import { useTicketRestriction } from './useTicketRestriction'

export function useTicketModeration(user: Ref<SupportTicketUser | undefined>, run: ReturnType<typeof useTicketDetail>['run']) {
  const banState = ref<SupportTicketUserBanState>()
  const historyFailed = ref(false)
  const confirmBan = ref(false)
  const access = computed(() => banState.value ?? user.value)
  const banned = computed(() => !!access.value?.support_ticket_banned)
  const stage = computed(() => access.value?.penalty_stage ?? 0)
  const { tempBanUntil } = useTicketRestriction(() => banned.value, () => access.value?.temp_banned_until)
  const banAction = useConfirmedAction(() => ({ active: confirmBan.value, identity: user.value?.id }))
  let revision = 0

  async function loadHistory() {
    const id = user.value?.id
    if (!id) return
    const current = ++revision
    historyFailed.value = false
    try {
      const state = await getUserTicketBan(id)
      if (current === revision && state.user_id === id) banState.value = state
    } catch {
      if (current === revision) {
        banState.value = undefined
        historyFailed.value = true
      }
    }
  }

  watch(user, (author, previous, onCleanup) => {
    if (author?.id !== previous?.id || author?.deleted) {
      confirmBan.value = false
      banState.value = undefined
      historyFailed.value = false
    }
    void loadHistory()
    onCleanup(() => { revision++ })
  }, { immediate: true, flush: 'sync' })
  // A poll or another admin can change the intended direction while confirming.
  watch(banned, () => { confirmBan.value = false }, { flush: 'sync' })

  function applyState(state: SupportTicketUserBanState) {
    revision++
    banState.value = state
    historyFailed.value = false
    confirmBan.value = false
  }

  function toggleBan() {
    const target = user.value
    if (!target || target.deleted) return
    const next = !banned.value
    return banAction.run(isCurrent => {
      // Retire a history read that might otherwise reverse this confirmation mid-write.
      revision++
      return run(() => setUserTicketBan(target.id, next), 'supportTickets.admin.banUpdated', applyState, isCurrent)
    })
  }

  function clearTempBan() {
    const target = user.value
    if (!target || target.deleted || !tempBanUntil.value) return
    return run(() => clearUserTempBan(target.id), 'supportTickets.admin.tempBanCleared', applyState)
  }

  return {
    banned, stage, tempBanUntil, events: computed(() => banState.value?.events), historyFailed, loadHistory,
    confirmBan, banBusy: banAction.busy, toggleBan, clearTempBan,
  }
}
