<template>
  <form
    class="grid min-w-0 grid-cols-1 gap-3" data-testid="ticket-reply"
    @submit.prevent="submit" @dragover.prevent @drop.prevent="picker?.handleDrop($event)"
  >
    <textarea
      v-model="body"
      rows="3"
      class="input resize-y"
      :placeholder="placeholder"
      :disabled="sending"
      :aria-label="placeholder"
      :aria-invalid="tooLong || undefined"
      data-testid="ticket-reply-body"
      @keydown.enter.ctrl.prevent="submit"
      @keydown.enter.meta.prevent="submit"
      @paste="picker?.handlePaste($event)"
    ></textarea>
    <TicketAttachmentPicker
      ref="picker"
      :admin="admin"
      :max-bytes="attachmentMaxBytes"
      :max-per-message="attachmentMaxPerMessage"
      :disabled="sending"
      :binding="submitted && sending"
    />
    <div class="flex flex-wrap items-center justify-end gap-3">
      <span v-if="length > maxChars * .8" class="mr-auto text-sm tabular-nums" :class="tooLong ? 'font-semibold text-[var(--ritel-danger)]' : 'text-ink-muted'" data-testid="ticket-reply-counter">
        {{ t('supportTickets.form.counter', { count: length, max: maxChars }) }}
      </span>
      <slot name="extra" />
      <button type="submit" class="btn btn-primary max-sm:flex-1" :disabled="sending || !canSend" data-testid="ticket-reply-send">
        {{ sending ? t('supportTickets.detail.sending') : t('supportTickets.detail.send') }}
      </button>
    </div>
  </form>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import TicketAttachmentPicker from './TicketAttachmentPicker.vue'
import { useTicketComposer } from './useTicketComposer'

const props = defineProps<{
  placeholder: string
  sending?: boolean
  maxChars?: number
  admin?: boolean
  attachmentMaxBytes?: number
  attachmentMaxPerMessage?: number
}>()
const emit = defineEmits<{ submit: [body: string, attachmentIds: number[]] }>()
const body = defineModel<string>({ required: true })
const { t } = useI18n()
const { picker, maxChars, length, tooLong, canSend, attachmentIds } = useTicketComposer(body, () => props.maxChars)

// The detail view can also be busy closing or moderating the ticket. Only a
// message submission can bind uploads, including a reply that closes the ticket.
const submitted = ref(false)
function submit() {
  if (props.sending || !canSend.value) return
  submitted.value = true
  emit('submit', body.value.trim(), attachmentIds.value)
}

watch(() => props.sending, sending => {
  if (sending || !submitted.value) return
  if (body.value === '') picker.value?.clear()
  submitted.value = false
})
</script>
