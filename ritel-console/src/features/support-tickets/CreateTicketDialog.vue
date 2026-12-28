<template>
  <BaseDialog
    :show="show" :title="t('supportTickets.form.title')" width="normal" content-class="sm:!max-w-2xl"
    :close-on-escape="!submitting" :show-close-button="!submitting" @close="cancel"
  >
    <form
      id="support-ticket-create-form" class="grid grid-cols-1 gap-4" data-testid="ticket-create-form"
      @submit.prevent="submit" @dragover.prevent @drop.prevent="picker?.handleDrop($event)"
    >
      <TicketDeliveryReview v-if="uncertain" :key="uncertain" ref="review" :busy="submitting" :bound-ids="boundIds" @reconcile="reconcile"
        :identity="JSON.stringify([title, category, body, attachmentIds, blocked, maxChars, canSubmit])" @discard="emit('close', 'uncertain')" />
      <TicketRestrictionNotice :banned="banned" :until="tempBanUntil">
        <button type="button" class="btn btn-ghost btn-sm" :disabled="checking" data-testid="ticket-restriction-retry" @click="recheck">{{ t('supportTickets.checkAccess') }}</button>
      </TicketRestrictionNotice>
      <p v-if="!blocked && limitReached" role="alert" class="card-tone-orange rounded-[22px] px-5 py-3" data-testid="ticket-open-limit">
        {{ t('supportTickets.form.openLimitReached', { max: summary?.max_open }) }}
      </p>

      <div class="grid grid-cols-1 gap-4" :class="{ 'sm:grid-cols-[minmax(0,1fr)_12rem]': categories.length }">
        <div>
          <div class="mb-2 flex items-baseline justify-between gap-3">
            <label class="input-label mb-0" for="support-ticket-title">{{ t('supportTickets.form.subject') }}</label>
            <TicketLengthCounter v-if="titleMax" id="ticket-title-counter" :count="titleLength" :max="titleMax" />
          </div>
          <input
            id="support-ticket-title" v-model="title" class="input" :disabled="submitting" required
            :autofocus="!title && !blocked && !limitReached" :aria-invalid="titleTooLong || undefined"
            :aria-describedby="titleTooLong ? 'ticket-title-error' : titleMax ? 'ticket-title-counter' : undefined"
            :placeholder="t('supportTickets.form.subjectPlaceholder')" data-testid="ticket-title"
          />
          <p v-if="titleTooLong" id="ticket-title-error" class="input-error-text" role="alert">
            {{ t('supportTickets.errors.SUPPORT_TICKET_TITLE_TOO_LONG', { max: titleMax }) }}
          </p>
        </div>
        <div v-if="categories.length" class="min-w-0">
          <label class="input-label" for="support-ticket-category">{{ t('supportTickets.form.category') }}</label>
          <select id="support-ticket-category" v-model="category" class="input" :disabled="submitting" required data-testid="ticket-category">
            <option disabled value="">{{ t('supportTickets.form.categoryPlaceholder') }}</option>
            <option v-for="name in categories" :key="name" :value="name">{{ name }}</option>
          </select>
        </div>
      </div>
      <div>
        <div class="mb-2 flex flex-wrap items-baseline justify-between gap-x-3">
          <label class="input-label mb-0" for="support-ticket-body">{{ t('supportTickets.form.body') }}</label>
          <TicketLengthCounter id="ticket-body-counter" data-testid="ticket-body-counter"
            :count="length" :max="maxChars" @retry="recheck" />
        </div>
        <textarea
          id="support-ticket-body" v-model="body" rows="5" class="input block resize-y" :disabled="submitting" required
          :placeholder="t('supportTickets.form.bodyPlaceholder')" :aria-invalid="tooLong || undefined" aria-describedby="ticket-body-counter"
          data-testid="ticket-body" @paste="picker?.handlePaste($event)"
        ></textarea>
      </div>
      <TicketAttachmentPicker
        ref="picker" :max-bytes="summary?.attachment_max_bytes" :max-per-message="summary?.attachment_max_per_message"
        :binding="submitting" :protected-ids="protectedIds" :disabled="!summary || submitting || blocked || limitReached"
      />
      <p v-if="summary?.notice" class="flex items-start gap-2 whitespace-pre-wrap text-sm text-ink-muted [overflow-wrap:anywhere]" data-testid="ticket-notice">
        <Icon name="infoCircle" size="sm" class="mt-0.5 shrink-0" aria-hidden="true" />{{ summary.notice }}
      </p>
    </form>
    <template #footer>
      <button type="button" class="btn btn-secondary" :disabled="submitting" @click="cancel">{{ t('common.cancel') }}</button>
      <button type="submit" form="support-ticket-create-form" class="btn btn-primary" :disabled="!canSubmit" data-testid="ticket-submit">
        {{ submitting ? t('supportTickets.form.submitting') : t('supportTickets.form.submit') }}
      </button>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import { extractApiErrorCode } from '@/utils/apiError'
import {
  createTicket,
  type SupportTicketDetail,
  type CreateSupportTicketRequest,
  type SupportTicketUserSummary,
} from '@/api/supportTickets'
import { useAuthStore } from '@/stores/auth'
import TicketDeliveryReview from './TicketDeliveryReview.vue'
import { ticketDelivery, UnknownTicketDelivery, useTicketDelivery } from './ticketDelivery'
import { useAppStore } from '@/stores/app'
import Icon from '@/components/icons/Icon.vue'
import TicketRestrictionNotice from './TicketRestrictionNotice.vue'
import { ticketLimitReached } from './ticketDraft'
import { supportTicketErrorMessage } from './supportTickets'
import TicketAttachmentPicker from './TicketAttachmentPicker.vue'
import TicketLengthCounter from './TicketLengthCounter.vue'
import { ticketDraftLength, useTicketComposer } from './useTicketComposer'
import { useTicketPosting } from './useTicketPosting'

const props = defineProps<{ show: boolean; summary: SupportTicketUserSummary | null; initialDraft?: Partial<CreateSupportTicketRequest> | null }>()
const emit = defineEmits<{ close: [reason?: 'uncertain']; created: [detail: SupportTicketDetail] }>()
const { t } = useI18n()
const appStore = useAppStore()
const auth = useAuthStore()
const { uncertain, protectedIds, boundIds, protect, reconcile, resetDelivery } = useTicketDelivery()
const review = ref<InstanceType<typeof TicketDeliveryReview>>()
const category = ref('')
const title = ref('')
const body = ref('')
const submitting = ref(false)
let session = 0

// A retry belongs to this draft only. A newer parent summary takes precedence.
const { banned, tempBanUntil, blocked, refreshed, checking, failed, reject, recheck, clear } = useTicketPosting(() => props.summary)
watch(() => props.show, clear, { flush: 'sync' })
watch(() => props.summary, () => { if (!blocked.value) clear() }, { flush: 'sync' })
const summary = computed(() => refreshed.value ?? props.summary)
const { picker, titleMax, maxChars, length, tooLong, canSend, attachmentIds } = useTicketComposer(body, () => {
  if (!summary.value || (checking.value && !blocked.value)) return undefined
  return failed.value && !blocked.value ? null : summary.value.max_message_chars ?? null
})
const categories = computed(() => summary.value?.categories ?? [])
const limitReached = computed(() => ticketLimitReached(summary.value))
const titleLength = computed(() => ticketDraftLength(title.value, 'title'))
const titleTooLong = computed(() => titleMax.value != null && titleLength.value > titleMax.value)
const canSubmit = computed(() =>
  props.show && !submitting.value && (!uncertain.value || review.value?.ready) && !!summary.value && !blocked.value && !limitReached.value &&
  (!categories.value.length || categories.value.includes(category.value)) &&
  titleLength.value > 0 && !titleTooLong.value && canSend.value
)

watch(() => props.show, open => {
  session++
  resetDelivery()
  if (open) {
    const draft = props.initialDraft
    category.value = draft?.category && categories.value.includes(draft.category) ? draft.category : ''
    title.value = draft?.title || ''
    body.value = draft?.body || ''
  } else if (!submitting.value) {
    void picker.value?.discard()
  }
  submitting.value = false
}, { immediate: true })
onBeforeUnmount(() => { session++ })

function cancel() {
  if (submitting.value) return
  if (uncertain.value) review.value?.discard()
  else emit('close')
}

async function submit() {
  if (!canSubmit.value) return
  const current = session
  const uploads = uncertain.value ? await review.value?.confirmRetry(attachmentIds.value) : attachmentIds.value
  if (!uploads || current !== session || !canSubmit.value) return
  submitting.value = true
  try {
    const detail = await ticketDelivery(createTicket({
      category: categories.value.length ? category.value : '',
      title: title.value.trim(),
      body: body.value.trim(),
      attachment_ids: uploads,
    }), auth.user?.id)
    if (current !== session) return
    resetDelivery()
    picker.value?.clear()
    appStore.showSuccess(t('supportTickets.form.created'))
    emit('created', detail)
  } catch (err) {
    if (current !== session) return
    if (err instanceof UnknownTicketDelivery) {
      protect(uploads)
      return
    }
    if (reject(err)) return
    if (uncertain.value && extractApiErrorCode(err) === 'SUPPORT_TICKET_ATTACHMENT_INVALID') {
      protect(uploads)
      appStore.showError(t('supportTickets.delivery.checkImages'))
      return
    }
    appStore.showError(supportTicketErrorMessage(err, t))
    const reason = extractApiErrorCode(err)
    if (reason === 'SUPPORT_TICKET_TITLE_TOO_LONG' || reason === 'SUPPORT_TICKET_BODY_TOO_LONG') recheck()
  } finally {
    if (current === session) submitting.value = false
  }
}
</script>
