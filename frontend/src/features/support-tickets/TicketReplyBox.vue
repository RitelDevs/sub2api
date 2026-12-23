<template>
  <form class="grid min-w-0 grid-cols-1 gap-3" data-testid="ticket-reply" @submit.prevent="submit">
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
    ></textarea>
    <div class="flex flex-wrap items-center justify-end gap-3">
      <span v-if="length > SUPPORT_TICKET_BODY_MAX * .8" class="mr-auto text-sm tabular-nums" :class="tooLong ? 'font-semibold text-[var(--ritel-danger)]' : 'text-ink-muted'" data-testid="ticket-reply-counter">
        {{ t('supportTickets.form.counter', { count: length, max: SUPPORT_TICKET_BODY_MAX }) }}
      </span>
      <slot name="extra" />
      <button type="submit" class="btn btn-primary max-sm:flex-1" :disabled="!canSend" data-testid="ticket-reply-send">
        {{ sending ? t('supportTickets.detail.sending') : t('supportTickets.detail.send') }}
      </button>
    </div>
  </form>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { SUPPORT_TICKET_BODY_MAX, supportTicketLength } from '@/api/supportTickets'

const props = defineProps<{ placeholder: string; sending?: boolean }>()
const emit = defineEmits<{ (e: 'submit', body: string): void }>()
// The parent owns the draft so it can clear it after a successful send.
const body = defineModel<string>({ required: true })
const { t } = useI18n()

const length = computed(() => supportTicketLength(body.value))
const tooLong = computed(() => length.value > SUPPORT_TICKET_BODY_MAX)
const canSend = computed(() => !props.sending && body.value.trim() !== '' && !tooLong.value)

function submit() {
  if (canSend.value) emit('submit', body.value.trim())
}
</script>
