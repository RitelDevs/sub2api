<template>
  <form
    class="grid min-w-0 gap-3" :class="admin ? 'grid-cols-1' : 'user-reply'" data-testid="ticket-reply"
    @submit.prevent="submit" @dragover.prevent @drop.prevent="picker?.handleDrop($event)"
  >
    <textarea
      ref="input" v-model="body"
      :rows="admin ? 3 : 2"
      class="input resize-y"
      :placeholder="placeholder"
      :disabled="sending"
      :aria-label="placeholder"
      :aria-invalid="tooLong || undefined"
      :aria-describedby="showCounter ? 'ticket-reply-counter' : undefined"
      data-testid="ticket-reply-body"
      @keydown.enter="onEnter"
      @paste="picker?.handlePaste($event)"
    ></textarea>
    <TicketAttachmentPicker
      ref="picker"
      :admin="admin" :compact="!admin"
      :max-bytes="attachmentMaxBytes"
      :max-per-message="attachmentMaxPerMessage"
      :disabled="sending"
      :binding="submitted && sending"
      :protected-ids="protectedIds"
    />
    <div class="flex flex-wrap items-center justify-end gap-3" :class="{ 'col-span-full': !admin && showCounter }">
      <TicketLengthCounter v-if="showCounter" id="ticket-reply-counter" class="mr-auto" data-testid="ticket-reply-counter"
        :count="length" :max="maxChars" @retry="ticketStore.refresh(true)" />
      <slot name="extra" />
      <button type="submit" class="btn btn-primary" :class="{ 'max-sm:flex-1': admin }" :disabled="sending || paused || !canSend" data-testid="ticket-reply-send">
        {{ sending ? t('supportTickets.detail.sending') : t('supportTickets.detail.send') }}
      </button>
    </div>
  </form>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSupportTicketStore } from '@/stores/supportTickets'
import TicketAttachmentPicker from './TicketAttachmentPicker.vue'
import TicketLengthCounter from './TicketLengthCounter.vue'
import { useTicketComposer } from './useTicketComposer'

const props = defineProps<{
  placeholder: string
  sending?: boolean
  paused?: boolean
  protectedIds?: readonly number[]
  maxChars?: number
  admin?: boolean
  attachmentMaxBytes?: number
  attachmentMaxPerMessage?: number
}>()
const emit = defineEmits<{ submit: [body: string, attachmentIds: number[]] }>()
const body = defineModel<string>({ required: true })
const { t } = useI18n()
const input = ref<HTMLTextAreaElement>()
const ticketStore = useSupportTicketStore()
const { picker, maxChars, length, tooLong, canSend, attachmentIds } = useTicketComposer(body, () =>
  ticketStore.limitStatus === 'checking' ? undefined : props.maxChars ?? null
)

defineExpose({ focus: () => input.value?.focus(), attachmentIds, canSend })
const showCounter = computed(() => maxChars.value == null || length.value > maxChars.value * .8)

function onEnter(event: KeyboardEvent) {
  if (event.isComposing || !(event.ctrlKey || event.metaKey)) return
  event.preventDefault()
  submit()
}

// The detail view can also be busy closing or moderating the ticket. Only a
// message submission can bind uploads, including a reply that closes the ticket.
const submitted = ref(false)
function submit() {
  if (props.sending || props.paused || !canSend.value) return
  submitted.value = true
  emit('submit', body.value.trim(), attachmentIds.value)
}

watch(() => props.sending, sending => {
  if (sending || !submitted.value) return
  if (body.value === '') picker.value?.clear()
  submitted.value = false
})
</script>

<style scoped>
.user-reply { grid-template-columns: minmax(0, 1fr) auto; align-items: start; }
.user-reply textarea { grid-column: 1 / -1; min-height: 76px; }
.user-reply > :has(ul, [role='alert']) { grid-column: 1 / -1; }
.user-reply > :last-child { grid-column-end: -1; }
</style>
