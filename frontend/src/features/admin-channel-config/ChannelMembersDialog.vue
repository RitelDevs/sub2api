<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { getChannelMembers, type ChannelBinding, type UpstreamChannel } from '@/api/admin/upstreamChannels'
import AccountUpstreamChannelBinding from '@/components/account/AccountUpstreamChannelBinding.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Pagination from '@/components/common/Pagination.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'

const props = defineProps<{ channel: UpstreamChannel }>()
const emit = defineEmits<{ close: []; saved: [] }>()
const { t } = useI18n()
const members = ref<ChannelBinding[]>([]), checked = ref<number[]>([]), extraIds = ref('')
const total = ref(0), page = ref(1), loading = ref(false), failed = ref(false)
const ids = computed(() => {
  const parts = extraIds.value.trim() ? extraIds.value.trim().split(/[,，\s]+/) : []
  if (parts.some(id => !/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id)))) return []
  return [...new Set([...checked.value, ...parts.map(Number)])]
})
let sequence = 0
async function load(next: number): Promise<void> {
  const request = ++sequence
  loading.value = true
  failed.value = false
  checked.value = []
  extraIds.value = ''
  page.value = next
  try {
    const result = await getChannelMembers(props.channel.id, next)
    if (request !== sequence) return
    if (next > 1 && !result.items.length) return load(1)
    members.value = result.items
    total.value = result.total
  } catch {
    if (request === sequence) failed.value = true
  } finally {
    if (request === sequence) loading.value = false
  }
}
function saved() {
  emit('saved')
  void load(page.value)
}
onMounted(() => load(1))
onBeforeUnmount(() => { sequence++ })
</script>

<template>
  <BaseDialog show :title="`${channel.name} · ${t('upstreamEntities.members')}`" @close="emit('close')">
    <div class="space-y-4">
      <p class="text-sm text-ink-muted">{{ t('upstreamEntities.history') }}</p>
      <div v-if="loading" class="skeleton h-24" role="status" :aria-label="t('common.loading')" />
      <div v-else-if="failed" role="alert">
        {{ t('upstreamEntities.failed') }} <button class="btn btn-secondary" @click="load(page)">{{ t('common.retry') }}</button>
      </div>
      <template v-else>
        <div v-if="members.length" class="choice-list max-h-64 overflow-auto">
          <label v-for="member in members" :key="member.account_id" class="flex items-center gap-2">
            <input v-model="checked" type="checkbox" :value="member.account_id" />
            <span class="min-w-0 [overflow-wrap:anywhere]">{{ member.account_name }}</span>
            <StatusBadge v-if="member.deleted" status="deleted" :label="t('profitOps.deleted')" />
            <span class="ml-auto text-ink-muted">#{{ member.account_id }}</span>
          </label>
        </div>
        <EmptyState v-else :title="t('channelConfig.noMembers')" />
        <Pagination v-if="total > 20" :page="page" :total="total" :page-size="20" :show-page-size-selector="false" @update:page="load" />
        <label class="block">{{ t('channelConfig.addMembers') }}<input v-model="extraIds" class="input mt-1 w-full" data-testid="channel-extra-ids" placeholder="12, 34" /></label>
        <AccountUpstreamChannelBinding :account-ids="ids" @saved="saved" />
      </template>
    </div>
  </BaseDialog>
</template>
