<template>
  <section v-if="ownerMatches" data-testid="usage-troubleshooting" :aria-label="t('usage.troubleshooting.nextSteps')">
    <ol class="next-steps">
      <li>
        <span class="step-icon"><Icon name="lightbulb" aria-hidden="true" /></span>
        <p class="self-center font-medium">{{ t(guidance) }}</p>
      </li>
      <li>
        <span class="step-icon"><Icon name="creditCard" aria-hidden="true" /></span>
        <div>
          <div class="billing">
            <strong>{{ t('usage.personal.possibleCharge') }}</strong>
            <button v-if="formatTimestamp(detail.created_at)" type="button" data-testid="compare-charges" class="btn btn-sm btn-tonal" @click="emit('compare')">
              {{ t('usage.personal.dayCharges') }}<Icon name="arrowRight" size="sm" aria-hidden="true" />
            </button>
          </div>
          <p class="mt-1 text-sm text-ink-muted">{{ t('usage.troubleshooting.errorBilling') }}</p>
        </div>
      </li>
      <li>
        <span class="step-icon"><Icon name="chatBubble" aria-hidden="true" /></span>
        <div>
          <UsageRequestId gateway :request-id="detail.request_id" :record-id="detail.id" />
          <p class="mt-2 text-sm text-ink-muted">{{ t('usage.troubleshooting.summaryHint') }}</p>
          <div class="support-actions">
            <button v-if="supportEnabled" type="button" class="btn btn-primary" :disabled="opening" data-testid="error-create-ticket" @click="openTicket">{{ t('usage.troubleshooting.createTicket') }}</button>
            <button type="button" class="btn btn-secondary" data-testid="copy-error-summary" @click="copyToClipboard(draft.body)">{{ t('usage.troubleshooting.copySummary') }}</button>
          </div>
        </div>
      </li>
    </ol>
    <CreateTicketDialog v-if="supportEnabled" :show="showTicket" :summary="ticketSummary" :initial-draft="draft" @close="showTicket = false" @created="showTicket = false" />
  </section>
</template>

<script setup lang="ts">
import { computed, onActivated, onBeforeUnmount, onDeactivated, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import UsageRequestId from '@/features/user-usage/UsageRequestId.vue'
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
watch(() => [props.detail.id, supportEnabled.value, authStore.user?.id, authStore.sessionIdentity], invalidateDraft, { flush: 'sync' })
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
.next-steps li { position: relative; display: grid; grid-template-columns: 36px minmax(0, 1fr); gap: 12px; }
.next-steps li:not(:last-child) { padding-bottom: 16px; }
.next-steps li:not(:last-child)::after { content: ''; position: absolute; top: 40px; bottom: 4px; left: 17px; width: 2px; background: var(--ritel-line); }
.step-icon { display: grid; place-items: center; width: 36px; height: 36px; border-radius: 50%; background: var(--ritel-surface-3); color: var(--ritel-primary); }
.billing, .support-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
.billing { justify-content: space-between; min-height: 36px; }
.support-actions { margin-top: 10px; }
.next-steps .btn { min-height: 44px; padding-inline: 14px; font-size: .9375rem; }
@media (max-width: 360px) {
  .next-steps li { column-gap: 8px; }
  .support-actions .btn { flex: 1 1 0; min-width: 0; padding-inline: 6px; font-size: .875rem; }
}
</style>
