<template>
  <div
    class="grid min-w-0 grid-cols-1 gap-2 rounded-[22px]"
    :class="{ 'card-tone-blue': dragging && !disabled }"
    data-testid="ticket-attachment-picker"
    @dragover.prevent="dragging = true"
    @dragleave="dragging = false"
    @drop.prevent.stop="handleDrop"
  >
    <div class="flex flex-wrap items-center gap-3">
      <button
        type="button" class="btn btn-secondary btn-md" :class="{ 'btn-icon': compact }"
        :aria-label="compact ? t('supportTickets.attachments.add') : undefined"
        :title="compact ? t('supportTickets.attachments.add') : undefined"
        :disabled="disabled || items.length >= maxPerMessage"
        data-testid="ticket-attachment-add" @click="fileInput?.click()"
      >
        <Icon :name="admin ? 'upload' : 'image'" :size="admin ? 'sm' : 'md'" aria-hidden="true" />
        <template v-if="!compact">{{ t('supportTickets.attachments.add') }}</template>
      </button>
      <span v-if="admin" class="min-w-0 flex-1 basis-48 text-sm text-ink-muted">
        {{ t('supportTickets.attachments.hint', { max: maxPerMessage, size: maxSizeLabel }) }}
      </span>
      <span v-else class="min-w-0 flex-1 text-sm text-ink-muted">
        <span class="max-sm:sr-only">{{ t('supportTickets.attachments.paste') }} · </span>
        {{ t('supportTickets.attachments.limits', { max: maxPerMessage, size: maxSizeLabel }) }}
      </span>
      <input
        ref="fileInput" type="file" class="hidden" :disabled="disabled"
        :accept="SUPPORT_TICKET_ATTACHMENT_ACCEPT" multiple
        data-testid="ticket-attachment-input" @change="onPick"
      />
    </div>
    <ul v-if="items.length" class="grid gap-1" data-testid="ticket-attachment-list">
      <li
        v-for="item in items" :key="item.key"
        class="flex min-w-0 items-center gap-3 rounded-[18px] bg-surface-2 p-2"
        :class="{ 'max-sm:gap-1.5': !admin }"
        data-testid="ticket-attachment-item" :data-status="item.status"
      >
        <img :src="item.previewUrl" alt="" class="h-14 w-14 shrink-0 rounded-[14px] object-cover" :class="{ 'max-sm:h-11 max-sm:w-11': !admin }" />
        <div class="min-w-0 flex-1 text-sm">
          <p class="truncate" :title="item.file.name">{{ item.file.name }}</p>
          <span v-if="item.status === 'uploading'" class="text-ink-muted" role="status">{{ t('supportTickets.attachments.uploading') }}</span>
          <span v-else-if="item.status === 'error'" class="text-[var(--ritel-danger)]">{{ t('supportTickets.attachments.failed') }}</span>
        </div>
        <button v-if="item.status === 'error'" type="button" class="btn btn-ghost btn-md" :class="{ 'max-sm:px-2': !admin }" :disabled="disabled" data-testid="ticket-attachment-retry" @click="upload(item)">
          {{ t('common.retry') }}
        </button>
        <button
          type="button" class="btn btn-ghost btn-icon shrink-0" :disabled="disabled"
          :aria-label="`${t('supportTickets.attachments.remove')} ${item.file.name}`"
          data-testid="ticket-attachment-remove" @click="removeItem(item)"
        >
          <Icon name="x" size="sm" aria-hidden="true" />
        </button>
      </li>
    </ul>
    <p v-if="errorText" class="break-words text-sm text-[var(--ritel-danger)]" role="alert" data-testid="ticket-attachment-error">{{ errorText }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/stores/auth'
import Icon from '@/components/icons/Icon.vue'
import {
  SUPPORT_TICKET_ATTACHMENT_ACCEPT,
  SUPPORT_TICKET_ATTACHMENT_DEFAULT_MAX_BYTES,
  SUPPORT_TICKET_ATTACHMENT_DEFAULT_MAX_PER_MESSAGE,
  deleteTicketAttachment,
  uploadTicketAttachment,
} from '@/api/supportTickets'
import { supportTicketErrorMessage } from './supportTickets'

export interface TicketAttachmentPickerState {
  ids: number[]
  pending: boolean
  failed: boolean
}

interface PickerItem {
  key: number
  file: File
  previewUrl: string
  status: 'uploading' | 'ready' | 'error'
  id?: number
  error?: string
}

const props = withDefaults(defineProps<{
  admin?: boolean
  compact?: boolean
  maxBytes?: number
  maxPerMessage?: number
  disabled?: boolean
  binding?: boolean
  /** Already bound, or potentially bound by a write whose result is unknown. */
  protectedIds?: readonly number[]
}>(), { admin: false, disabled: false })
const emit = defineEmits<{ change: [state: TicketAttachmentPickerState] }>()
const { t } = useI18n()
const auth = useAuthStore()
const owner = auth.user?.id
const session = auth.sessionIdentity
const fileInput = ref<HTMLInputElement | null>(null)
const items = ref<PickerItem[]>([])
const validationError = ref('')
const dragging = ref(false)
let nextKey = 1

const maxBytes = computed(() => props.maxBytes ?? SUPPORT_TICKET_ATTACHMENT_DEFAULT_MAX_BYTES)
const maxPerMessage = computed(() => props.maxPerMessage ?? SUPPORT_TICKET_ATTACHMENT_DEFAULT_MAX_PER_MESSAGE)
const maxSizeLabel = computed(() => {
  const mb = maxBytes.value / (1024 * 1024)
  return `${Number.isInteger(mb) ? mb : mb.toFixed(1)}MB`
})
const limitError = computed(() => {
  if (items.value.length > maxPerMessage.value) return t('supportTickets.attachments.tooMany', { max: maxPerMessage.value })
  if (items.value.some(item => item.file.size > maxBytes.value)) return t('supportTickets.attachments.tooLarge', { size: maxSizeLabel.value })
  return ''
})
const errorText = computed(() => limitError.value || validationError.value || items.value.find(item => item.error)?.error)
const state = computed<TicketAttachmentPickerState>(() => ({
  ids: items.value.flatMap(item => item.id == null ? [] : [item.id]),
  pending: items.value.some(item => item.status === 'uploading'),
  failed: !!limitError.value || items.value.some(item => item.status === 'error'),
}))
watch(state, value => emit('change', value))

const acceptedTypes = SUPPORT_TICKET_ATTACHMENT_ACCEPT.split(',')
function addFiles(files: Iterable<File>) {
  if (props.disabled) return
  validationError.value = ''
  for (const file of files) {
    if (!acceptedTypes.includes(file.type)) {
      validationError.value = t('supportTickets.attachments.typeOnly')
      continue
    }
    if (file.size > maxBytes.value) {
      validationError.value = t('supportTickets.attachments.tooLarge', { size: maxSizeLabel.value })
      continue
    }
    if (items.value.length >= maxPerMessage.value) {
      validationError.value = t('supportTickets.attachments.tooMany', { max: maxPerMessage.value })
      break
    }
    items.value.push({ key: nextKey++, file, previewUrl: URL.createObjectURL(file), status: 'uploading' })
    void upload(items.value[items.value.length - 1])
  }
}

// Unbound uploads may already be gone. Never let cleanup block the next draft.
function release(id: number, admin: boolean) {
  if (props.protectedIds?.includes(id)) return
  // A late upload or teardown must not delete through a different account.
  if (owner !== auth.user?.id || session !== auth.sessionIdentity) return
  return deleteTicketAttachment(id, admin).catch(() => {})
}

async function upload(item: PickerItem) {
  const admin = props.admin
  item.status = 'uploading'
  item.error = undefined
  try {
    const { id } = await uploadTicketAttachment(item.file, admin)
    if (!items.value.includes(item)) return release(id, admin)
    item.id = id
    item.status = 'ready'
  } catch (err) {
    item.status = 'error'
    item.error = supportTicketErrorMessage(err, t)
  }
}

function removeItem(item: PickerItem) {
  items.value = items.value.filter(candidate => candidate.key !== item.key)
  URL.revokeObjectURL(item.previewUrl)
  validationError.value = ''
  if (item.id != null) void release(item.id, props.admin)
}

function onPick(event: Event) {
  const input = event.target as HTMLInputElement
  if (input.files) addFiles(input.files)
  input.value = ''
}

function handlePaste(event: ClipboardEvent) {
  if (!event.clipboardData?.files?.length) return
  event.preventDefault()
  addFiles(event.clipboardData.files)
}

function handleDrop(event: DragEvent) {
  dragging.value = false
  if (event.dataTransfer?.files?.length) addFiles(event.dataTransfer.files)
}

function clear() {
  for (const item of items.value) URL.revokeObjectURL(item.previewUrl)
  items.value = []
  validationError.value = ''
}

async function discard() {
  const ids = state.value.ids
  clear()
  await Promise.all(ids.map(id => release(id, props.admin)))
}

onBeforeUnmount(() => {
  // A send may still be binding these IDs if the user leaves mid-request.
  if (props.binding) clear()
  else void discard()
})

defineExpose({ state, addFiles, handlePaste, handleDrop, clear, discard })
</script>
