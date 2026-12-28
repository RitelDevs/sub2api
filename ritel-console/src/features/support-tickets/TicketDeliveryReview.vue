<template>
  <section class="card-tone-orange grid min-w-0 gap-3 rounded-[22px] px-4 py-3" data-testid="ticket-delivery"
    @keydown.enter.ctrl.prevent @keydown.enter.meta.prevent>
    <p role="status">{{ t(`supportTickets.delivery.${ready ? 'checked' : create ? 'unknownCreate' : 'unknownReply'}`) }}</p>
    <div class="flex flex-wrap items-center gap-2">
      <button type="button" ref="checkButton" class="btn btn-secondary btn-md" data-testid="ticket-delivery-check" :disabled="checking || busy" @click="check()">
        {{ t(checking ? 'common.loading' : create ? 'supportTickets.delivery.checkList' : 'supportTickets.delivery.checkThread') }}
      </button>
      <button v-if="ready" type="button" class="btn btn-ghost btn-md" data-testid="ticket-delivery-discard" :disabled="busy" @click="discard">
        {{ t('supportTickets.delivery.discard') }}
      </button>
    </div>
    <p v-if="failed" role="alert">{{ t('supportTickets.delivery.failed') }}</p>
    <template v-if="create && rows">
      <p v-if="!rows.length">{{ t('supportTickets.delivery.empty') }}</p>
      <ul v-else class="segmented max-h-48 overflow-y-auto">
        <li v-for="row in rows" :key="row.id">
          <button type="button" class="grid w-full min-w-0 gap-1 bg-surface px-4 py-2 text-left" :disabled="checking || busy"
            data-testid="ticket-delivery-open" @click="check(row.id)">
            <span class="truncate font-semibold">#{{ row.id }} · {{ row.title }}</span>
            <span class="text-sm text-ink-muted">{{ formatTimestamp(row.created_at) }} · {{ t(`supportTickets.status.${row.status}`) }}</span>
          </button>
        </li>
      </ul>
      <div v-if="preview" class="grid max-h-56 gap-2 overflow-y-auto" data-testid="ticket-delivery-preview">
        <strong>#{{ preview.ticket.id }}</strong>
        <TicketConversation viewer="user" :messages="preview.messages.slice(0, 1)" />
      </div>
    </template>
    <ConfirmDialog :show="confirmation.show.value" :title="confirmation.title.value || ''" :message="confirmation.message.value"
      :confirm-text="confirmation.confirmText.value" :danger="confirmation.danger.value" @confirm="confirmation.settle(true)" @cancel="confirmation.settle(false)" />
  </section>
</template>

<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { getMyTicket, listMyTickets, type SupportTicket, type SupportTicketDetail } from '@/api/supportTickets'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import { useConfirmation } from '@/composables/useConfirmation'
import { useAuthStore } from '@/stores/auth'
import { formatTimestamp } from '@/utils/consoleDisplay'
import TicketConversation from './TicketConversation.vue'

const props = defineProps<{
  identity: string
  busy: boolean
  boundIds: readonly number[]
  thread?: SupportTicketDetail
  reload?: () => Promise<SupportTicketDetail | undefined>
}>()
const emit = defineEmits<{ discard: []; reconcile: [ids: number[], complete: boolean] }>()
const { t } = useI18n()
const auth = useAuthStore()
const create = !props.reload
const checkButton = ref<HTMLButtonElement>()
const rows = shallowRef<SupportTicket[]>()
const preview = shallowRef<SupportTicketDetail>()
const checking = ref(false)
const failed = ref(false)
const ready = ref(false)
const opened = new Set<number>()
let fullList = false
const owner = auth.user?.id
const session = auth.sessionIdentity
let active = true
const current = () => active && !!owner && auth.user?.id === owner && auth.sessionIdentity === session
const confirmation = useConfirmation(() => ({ active: !props.busy && current(), identity: [props.identity, props.boundIds, checking.value, ready.value] }))
onBeforeUnmount(() => { active = false })
onMounted(() => {
  checkButton.value?.focus({ preventScroll: true })
  checkButton.value?.scrollIntoView?.({ block: 'center' })
})

async function check(id?: number) {
  if (checking.value || props.busy || !current()) return
  checking.value = true
  ready.value = failed.value = false
  preview.value = undefined
  try {
    if (!props.reload && id == null) {
      rows.value = undefined
      const page = await listMyTickets({ status: '', page: 1, page_size: 10 })
      if (!current() || !Array.isArray(page?.items) || page.items.some(ticket => ticket.user_id !== owner)) throw new Error()
      rows.value = page.items
      opened.clear()
      fullList = page.total === page.items.length
      if (fullList && !page.items.length) emit('reconcile', [], true)
    } else {
      const detail = await (id != null ? getMyTicket(id) : props.reload?.())
      if (!current() || !detail || detail.ticket.user_id !== owner || detail.ticket.id !== (id ?? props.thread?.ticket.id) || !detail.messages?.length) throw new Error()
      if (create) {
        preview.value = detail
        opened.add(detail.ticket.id)
        // Lists omit attachment IDs. Only opened tickets can prove a binding.
        const ids = detail.messages.flatMap(message => message.attachments?.map(file => file.id) ?? [])
        emit('reconcile', ids, fullList && opened.size === rows.value?.length)
      }
    }
    ready.value = true
  } catch {
    rows.value = undefined
    failed.value = true
  } finally {
    checking.value = false
    await nextTick()
    if (current()) checkButton.value?.focus({ preventScroll: true })
  }
}

async function confirmRetry(ids: number[]) {
  if (!ready.value || checking.value || !current()) return
  const uploads = ids.filter(id => !props.boundIds.includes(id))
  const label = t(create ? 'supportTickets.delivery.resendCreate' : 'supportTickets.delivery.resendReply')
  const skipped = ids.length - uploads.length
  const message = t(create ? 'supportTickets.delivery.duplicateCreate' : 'supportTickets.delivery.duplicateReply') +
    (skipped ? ' ' + t('supportTickets.delivery.skipImages', { count: skipped }) : '')
  if (await confirmation.request({ title: label, confirmText: label, message }) && current()) return uploads
}
function discard() {
  const label = t('supportTickets.delivery.discard')
  void confirmation.run({ title: label, confirmText: label, danger: true, message: t('supportTickets.delivery.confirmDiscard') }, () => emit('discard'))
}
defineExpose({ ready, confirmRetry, discard })
</script>
