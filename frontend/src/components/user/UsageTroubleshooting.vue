<template>
  <section v-if="ownerMatches" class="card card-tone-orange grid gap-4 p-6" data-testid="usage-troubleshooting">
    <h3 class="text-xl">{{ t('usage.troubleshooting.nextSteps') }}</h3>
    <p>{{ t(usageErrorGuidance(detail)) }}</p>
    <p>{{ t('usage.troubleshooting.errorBilling') }}</p>
    <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span class="font-semibold">{{ t('usage.troubleshooting.gatewayRequestId') }}</span>
      <code class="min-w-0 break-all" data-testid="error-request-id">{{ detail.request_id || t('usage.troubleshooting.noRequestId') }}</code>
      <button v-if="detail.request_id" type="button" class="btn btn-sm btn-ghost" data-testid="copy-error-request-id" @click="copyToClipboard(detail.request_id)">{{ t('keys.copyToClipboard') }}</button>
    </div>
    <div class="flex flex-wrap gap-2">
      <button v-if="supportEnabled" type="button" class="btn btn-primary" :disabled="opening" data-testid="error-create-ticket" @click="openTicket">{{ t('usage.troubleshooting.createTicket') }}</button>
      <button type="button" class="btn btn-secondary" :title="t('usage.troubleshooting.summaryHint')" data-testid="copy-error-summary" @click="copyToClipboard(usageSupportSummary(detail))">{{ t('usage.troubleshooting.copySummary') }}</button>
    </div>
    <CreateTicketDialog v-if="supportEnabled" :show="showTicket" :summary="ticketSummary" :initial-draft="draft" @close="showTicket = false" @created="showTicket = false" />
  </section>
</template>

<script setup lang="ts">
import { computed, onActivated, onBeforeUnmount, onDeactivated, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/stores/auth'
import { useAppStore } from '@/stores/app'
import { useClipboard } from '@/composables/useClipboard'
import { getMySummary, type SupportTicketUserSummary } from '@/api/supportTickets'
import { supportTicketErrorMessage } from '@/features/support-tickets/supportTickets'
import CreateTicketDialog from '@/features/support-tickets/CreateTicketDialog.vue'
import { usageErrorGuidance, usageSupportSummary } from '@/utils/usageTroubleshooting'
import type { UserErrorRequestDetail } from '@/types'

const props = defineProps<{ detail: UserErrorRequestDetail }>()
const { t } = useI18n()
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
const draft = computed(() => ({ title: t('usage.troubleshooting.ticketTitle'), body: usageSupportSummary(props.detail) }))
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
