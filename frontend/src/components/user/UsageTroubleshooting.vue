<template>
  <section v-if="ownerMatches" class="grid min-w-0 gap-3" data-testid="usage-troubleshooting">
    <div class="guidance card-tone-orange">
      <AppHeading as="h3" variant="subsection">{{ t('usage.troubleshooting.nextSteps') }}</AppHeading>
      <p>{{ t(guidance) }}</p>
    </div>
    <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
      <p class="min-w-0 flex-1 basis-52 text-sm text-ink-muted">{{ t('usage.troubleshooting.errorBilling') }}</p>
      <button v-if="formatTimestamp(detail.created_at)" type="button" data-testid="compare-charges" class="btn btn-sm btn-tonal" @click="emit('compare')">{{ t('usage.personal.dayCharges') }}</button>
    </div>
    <div class="request-reference">
      <span class="text-sm text-ink-muted">{{ t('usage.troubleshooting.gatewayRequestId') }}</span>
      <code class="min-w-0 break-all" data-testid="error-request-id">{{ detail.request_id || t('usage.troubleshooting.noRequestId') }}</code>
      <button v-if="detail.request_id" type="button" class="btn btn-icon btn-sm btn-ghost" data-testid="copy-error-request-id"
        :aria-label="`${t('common.copy')} · ${t('usage.troubleshooting.gatewayRequestId')}`" @click="copyToClipboard(detail.request_id)">
        <Icon name="copy" size="sm" />
      </button>
    </div>
    <div class="flex flex-wrap gap-2">
      <button v-if="supportEnabled" type="button" class="btn btn-primary" :disabled="opening" data-testid="error-create-ticket" @click="openTicket">{{ t('usage.troubleshooting.createTicket') }}</button>
      <button type="button" class="btn btn-secondary" :title="t('usage.troubleshooting.summaryHint')" data-testid="copy-error-summary" @click="copyToClipboard(draft.body)">{{ t('usage.troubleshooting.copySummary') }}</button>
    </div>
    <CreateTicketDialog v-if="supportEnabled" :show="showTicket" :summary="ticketSummary" :initial-draft="draft" @close="showTicket = false" @created="showTicket = false" />
  </section>
</template>

<script setup lang="ts">
import { computed, onActivated, onBeforeUnmount, onDeactivated, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import { formatTimestamp } from '@/utils/consoleDisplay'
import { useAuthStore } from '@/stores/auth'
import { useAppStore } from '@/stores/app'
import { useClipboard } from '@/composables/useClipboard'
import { getMySummary, type SupportTicketUserSummary } from '@/api/supportTickets'
import { supportTicketErrorMessage } from '@/features/support-tickets/supportTickets'
import CreateTicketDialog from '@/features/support-tickets/CreateTicketDialog.vue'
import { usageErrorGuidance, usageSupportSummary } from '@/utils/usageTroubleshooting'
import type { UserErrorRequestDetail } from '@/types'

const props = defineProps<{ detail: UserErrorRequestDetail }>()
const emit = defineEmits<{ compare: [] }>()
const { t, locale } = useI18n()
const guidance = computed(() => {
  const key = usageErrorGuidance(props.detail)
  if (key !== 'usage.troubleshooting.unknown') return key
  const category = props.detail.category
  if (category === 'service_unavailable' || category === 'upstream' || category === 'internal') return 'usage.personal.service'
  if (category === 'session_identity' || category === 'session_blocked') return 'usage.personal.session'
  return key
})
const appStore = useAppStore()
const authStore = useAuthStore()
// A detail belongs to the user who mounted it, even if a KeepAlive view is reused.
const ownerId = authStore.user?.id
const ownerMatches = computed(() => ownerId != null && authStore.user?.id === ownerId)
const active = ref(true)
const { copyToClipboard } = useClipboard()
const supportEnabled = computed(() => appStore.cachedPublicSettings?.support_ticket_enabled === true)
const opening = ref(false)
const showTicket = ref(false)
const ticketSummary = ref<SupportTicketUserSummary | null>(null)
const draft = computed(() => ({ title: t('usage.troubleshooting.ticketTitle'), body: usageSupportSummary(props.detail, locale?.value) }))
let version = 0
function invalidateDraft() {
  version++
  showTicket.value = false
  opening.value = false
  ticketSummary.value = null
}
watch(() => [props.detail.id, supportEnabled.value, authStore.user?.id], invalidateDraft, { flush: 'sync' })
onBeforeUnmount(() => { active.value = false; invalidateDraft() })
onDeactivated(() => { active.value = false; invalidateDraft() })
onActivated(() => { active.value = true })
async function openTicket() {
  if (!supportEnabled.value || !ownerMatches.value || !active.value || opening.value) return
  const current = ++version
  opening.value = true
  try {
    const summary = await getMySummary()
    if (current !== version || !supportEnabled.value || !ownerMatches.value || !active.value) return
    ticketSummary.value = summary
    showTicket.value = true
  } catch (error) {
    if (current === version) appStore.showError(supportTicketErrorMessage(error, t))
  } finally {
    if (current === version) opening.value = false
  }
}
</script>

<style scoped>
.request-reference { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 2px 8px; }
.request-reference button { grid-area: 1 / 2 / span 2; }
.guidance { display: grid; gap: 6px; padding: 16px 20px; border-radius: var(--ritel-radius-tile); }
</style>
