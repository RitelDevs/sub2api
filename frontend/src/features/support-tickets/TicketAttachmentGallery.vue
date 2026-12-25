<template>
  <div v-if="attachments.length" class="mt-3 flex flex-wrap gap-2" data-testid="ticket-attachment-gallery">
    <button
      v-for="attachment in attachments" :key="attachment.id" type="button"
      class="grid h-20 w-20 place-items-center rounded-[18px] bg-surface-2 text-sm text-ink-muted hover:bg-surface-3"
      :aria-label="failed.has(attachment.id) ? `${t('common.retry')} ${attachment.file_name}` : attachment.file_name"
      :disabled="loading.has(attachment.id)" data-testid="ticket-attachment-thumb"
      @click="open(attachment)"
    >
      <img v-if="urls.has(attachment.id)" :src="urls.get(attachment.id)" :alt="attachment.file_name" class="h-20 w-20 rounded-[18px] object-cover" loading="lazy" />
      <span v-else>{{ failed.has(attachment.id) ? t('common.retry') : t('supportTickets.attachments.loading') }}</span>
    </button>
    <BaseDialog :show="!!selected" :title="selected?.file_name ?? ''" width="wide" @close="selected = null">
      <img
        v-if="selected" :src="urls.get(selected.id)" :alt="selected.file_name"
        class="mx-auto max-h-[70vh] w-auto max-w-full rounded-[18px] object-contain"
        data-testid="ticket-attachment-full"
      />
    </BaseDialog>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import { fetchTicketAttachmentBlob, type SupportTicketAttachment } from '@/api/supportTickets'

const props = defineProps<{ attachments: SupportTicketAttachment[]; admin?: boolean }>()
const { t } = useI18n()
const urls = reactive(new Map<number, string>())
const loading = reactive(new Set<number>())
const failed = reactive(new Set<number>())
const selected = ref<SupportTicketAttachment | null>(null)
let disposed = false

// A poll replaces message objects even when every attachment is unchanged.
async function load(id: number) {
  const admin = props.admin
  if (urls.has(id) || loading.has(id)) return
  loading.add(id)
  failed.delete(id)
  try {
    const blob = await fetchTicketAttachmentBlob(id, admin)
    if (!disposed && props.attachments.some(item => item.id === id)) urls.set(id, URL.createObjectURL(blob))
  } catch {
    failed.add(id)
  } finally {
    loading.delete(id)
  }
}

function open(attachment: SupportTicketAttachment) {
  if (urls.has(attachment.id)) selected.value = attachment
  else void load(attachment.id)
}

watch(() => props.attachments, attachments => {
  const ids = new Set(attachments.map(item => item.id))
  if (selected.value && !ids.has(selected.value.id)) selected.value = null
  for (const [id, url] of urls) {
    if (!ids.has(id)) {
      URL.revokeObjectURL(url)
      urls.delete(id)
    }
  }
  for (const id of ids) void load(id)
}, { immediate: true })

onBeforeUnmount(() => {
  disposed = true
  for (const url of urls.values()) URL.revokeObjectURL(url)
})
</script>
