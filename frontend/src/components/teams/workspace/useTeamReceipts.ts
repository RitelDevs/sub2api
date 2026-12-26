import { computed, onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { teamsAPI } from '@/api/teams'
import type { ApiKeyVerificationPayload } from '@/api/teamKeyVerification'
import type { TeamDetail, TeamAPIKey, TeamDeliveryStatus, TeamInviteType } from '@/types/teams'

export type Receipt =
  | { kind: 'key'; key: TeamAPIKey; action: 'created' | 'rotated' }
  | { kind: 'invite'; token: string; role: 'member' | 'admin'; type: TeamInviteType; delivery: TeamDeliveryStatus }
export type Receive = (receipt: Receipt) => void
export type Delivery = Receipt & { teamId: number; teamName: string; detached: boolean }

function preventUnload(event: BeforeUnloadEvent) {
  event.preventDefault()
  event.returnValue = true
}

export function useTeamReceipts(team: Ref<TeamDetail | null>) {
  const { t } = useI18n()
  const queue = shallowRef<Delivery[]>([])
  const claimPending = ref(false)
  let visit = 0
  let disposed = false
  watch(() => team.value?.id, () => {
    visit++
    queue.value = queue.value.filter(item => item.detached)
  }, { flush: 'sync' })

  // Capture the originating visit before starting the write. The component that
  // started it may already be gone when the one-time response arrives.
  const receive = computed<Receive>(() => {
    const origin = visit
    const detail = team.value
    return receipt => {
      if (!detail || disposed) return
      const delivery = { ...receipt, teamId: detail.id, teamName: detail.name || t('teams.fallbackName', { id: detail.id }), detached: origin !== visit }
      queue.value = [...queue.value, delivery]
    }
  })
  function dismiss() { queue.value = queue.value.slice(1) }
  async function claim(id: number, verification: ApiKeyVerificationPayload) {
    if (claimPending.value) throw new Error(t('teams.access.claimInProgress'))
    if (!team.value || team.value.status !== 'active') throw new Error(t('teams.access.notAvailable'))
    const deliver = receive.value
    claimPending.value = true
    window.addEventListener('beforeunload', preventUnload)
    try {
      const key = await teamsAPI.claimKey(team.value.id, id, verification)
      if (!key.key) throw new Error(t('teams.access.noCredential'))
      deliver({ kind: 'key', key, action: 'created' })
    } finally {
      claimPending.value = false
      window.removeEventListener('beforeunload', preventUnload)
    }
  }
  onScopeDispose(() => {
    disposed = true
    window.removeEventListener('beforeunload', preventUnload)
    queue.value = []
  })
  return { receipt: computed(() => queue.value[0]), receive, dismiss, claim, claimPending }
}
