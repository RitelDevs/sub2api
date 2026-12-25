<template>
  <BaseDialog
    :show="show" :title="t('supportTickets.form.title')" width="normal"
    :close-on-escape="!submitting" :show-close-button="!submitting" @close="emit('close')"
  >
    <form
      id="support-ticket-create-form" class="space-y-5" data-testid="ticket-create-form"
      @submit.prevent="submit" @dragover.prevent @drop.prevent="picker?.handleDrop($event)"
    >
      <p
        v-if="summary?.notice"
        class="card-tone-blue whitespace-pre-wrap break-words rounded-[22px] px-5 py-3.5"
        data-testid="ticket-notice"
      >{{ summary.notice }}</p>
      <p v-if="blocked" role="alert" class="card-tone-orange rounded-[22px] px-5 py-3.5">
        {{ summary?.banned ? t('supportTickets.errors.SUPPORT_TICKET_BANNED') : t('supportTickets.errors.SUPPORT_TICKET_TEMP_BANNED', { temp_banned_until: formatTimestamp(tempBanUntil) }) }}
      </p>
      <p
        v-else-if="limitReached"
        role="alert" class="card-tone-orange rounded-[22px] px-5 py-3.5"
        data-testid="ticket-open-limit"
      >{{ t('supportTickets.form.openLimitReached', { max: summary?.max_open }) }}</p>

      <div v-if="categories.length">
        <label class="input-label" for="support-ticket-category">{{ t('supportTickets.form.category') }}</label>
        <select id="support-ticket-category" v-model="category" class="input" :disabled="submitting" data-testid="ticket-category">
          <option disabled value="">{{ t('supportTickets.form.categoryPlaceholder') }}</option>
          <option v-for="name in categories" :key="name" :value="name">{{ name }}</option>
        </select>
      </div>
      <div>
        <label class="input-label" for="support-ticket-title">{{ t('supportTickets.form.subject') }}</label>
        <input
          id="support-ticket-title" v-model="title" class="input" :disabled="submitting"
          :aria-invalid="titleTooLong || undefined"
          :placeholder="t('supportTickets.form.subjectPlaceholder')" data-testid="ticket-title"
        />
        <p v-if="titleTooLong" class="mt-2 text-sm text-[var(--ritel-danger)]" role="alert">
          {{ t('supportTickets.errors.SUPPORT_TICKET_TITLE_TOO_LONG', { max: maxChars }) }}
        </p>
      </div>
      <div>
        <label class="input-label" for="support-ticket-body">{{ t('supportTickets.form.body') }}</label>
        <textarea
          id="support-ticket-body" v-model="body" rows="7" class="input resize-y" :disabled="submitting"
          :placeholder="t('supportTickets.form.bodyPlaceholder')" :aria-invalid="tooLong || undefined"
          data-testid="ticket-body" @paste="picker?.handlePaste($event)"
        ></textarea>
        <p class="mt-2 text-right text-sm tabular-nums" :class="tooLong ? 'font-semibold text-[var(--ritel-danger)]' : 'text-ink-muted'" data-testid="ticket-body-counter">
          {{ t('supportTickets.form.counter', { count: length, max: maxChars }) }}
        </p>
      </div>
      <TicketAttachmentPicker
        ref="picker"
        :max-bytes="summary?.attachment_max_bytes"
        :max-per-message="summary?.attachment_max_per_message"
        :binding="submitting"
        :disabled="!summary || submitting || blocked || limitReached"
      />
    </form>
    <template #footer>
      <button type="button" class="btn btn-secondary" :disabled="submitting" @click="emit('close')">{{ t('common.cancel') }}</button>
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
import {
  createTicket,
  supportTicketLength,
  type SupportTicketDetail,
  type CreateSupportTicketRequest,
  type SupportTicketUserSummary,
} from '@/api/supportTickets'
import { useAppStore } from '@/stores/app'
import { formatTimestamp } from '@/utils/consoleDisplay'
import { supportTicketErrorMessage } from './supportTickets'
import TicketAttachmentPicker from './TicketAttachmentPicker.vue'
import { useTicketComposer } from './useTicketComposer'
import { useTicketRestriction } from './useTicketRestriction'

const props = defineProps<{ show: boolean; summary: SupportTicketUserSummary | null; initialDraft?: Partial<CreateSupportTicketRequest> | null }>()
const emit = defineEmits<{ close: []; created: [detail: SupportTicketDetail] }>()
const { t } = useI18n()
const appStore = useAppStore()
const category = ref('')
const title = ref('')
const body = ref('')
const submitting = ref(false)
let session = 0

const { blocked, tempBanUntil } = useTicketRestriction(() => props.summary?.banned, () => props.summary?.temp_banned_until)
const { picker, maxChars, length, tooLong, canSend, attachmentIds } = useTicketComposer(body, () => props.summary?.max_message_chars)
const categories = computed(() => props.summary?.categories ?? [])
const limitReached = computed(() => !!props.summary && props.summary.open_count >= props.summary.max_open)
// HTML maxlength counts UTF-16 units. The API counts Unicode code points, including in prefilled titles.
const titleTooLong = computed(() => supportTicketLength(title.value) > maxChars.value)
const canSubmit = computed(() =>
  props.show && !submitting.value && !!props.summary && !blocked.value && !limitReached.value &&
  (!categories.value.length || categories.value.includes(category.value)) &&
  !!title.value.trim() && !titleTooLong.value && canSend.value
)

watch(() => props.show, open => {
  session++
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

async function submit() {
  if (!canSubmit.value) return
  const current = session
  submitting.value = true
  try {
    const detail = await createTicket({
      category: categories.value.length ? category.value : '',
      title: title.value.trim(),
      body: body.value.trim(),
      attachment_ids: attachmentIds.value,
    })
    if (current !== session) return
    picker.value?.clear()
    appStore.showSuccess(t('supportTickets.form.created'))
    emit('created', detail)
  } catch (err) {
    if (current === session) appStore.showError(supportTicketErrorMessage(err, t))
  } finally {
    if (current === session) submitting.value = false
  }
}
</script>
