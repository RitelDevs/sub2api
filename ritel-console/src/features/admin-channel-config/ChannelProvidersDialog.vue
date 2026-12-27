<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ProfitProvider } from '@/api/admin/profitOperations'
import type { UpstreamChannel } from '@/api/admin/upstreamChannels'
import ProfitChannelLink from '@/components/admin/operations/ProfitChannelLink.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'

const props = defineProps<{
  channel: UpstreamChannel
  providers?: ProfitProvider[]
  refresh: () => Promise<ProfitProvider[] | undefined>
}>()
const emit = defineEmits<{ close: []; connections: [] }>()
const { t } = useI18n()
const links = computed(() => props.providers?.filter(p => p.channel_id === props.channel.id))
const selection = ref<number | null>(null)
const candidate = computed(() => props.providers?.find(p => p.provider_id === selection.value && p.channel_id !== props.channel.id))
const busy = ref(false), error = ref(''), saved = ref(false)
function current(provider: ProfitProvider) {
  return provider.channel_id ? `${provider.channel_name || t('profitOps.unknown')} #${provider.channel_id}` : t('channelConfig.unlinked')
}
async function reread(providerId: number, channelId: number, result: 'written' | 'failed' | 'conflict') {
  selection.value = null
  busy.value = true
  const latest = await props.refresh()
  busy.value = false
  saved.value = result === 'written' && !!latest?.some(p => p.provider_id === providerId && p.channel_id === channelId)
  if (!saved.value) error.value = result === 'conflict' ? 'profitOps.linkConflict' : 'profitOps.linkUnconfirmed'
}
</script>

<template>
  <BaseDialog show :title="`${channel.name} · ${t('channelConfig.providers')}`" @close="!busy && emit('close')">
    <div class="space-y-4">
      <div v-if="links?.length" class="segmented">
        <div v-for="p in links" :key="p.provider_id" class="segmented-row flex flex-wrap items-center justify-between gap-2">
          <span class="[overflow-wrap:anywhere]">{{ p.provider_name }} #{{ p.provider_id }}</span>
          <StatusBadge status="connected" tone="success" :label="t('channelConfig.connected')" />
        </div>
      </div>
      <p v-if="!providers" role="alert">{{ t('profitOps.providerLoadFailed') }} <button class="btn btn-secondary" :disabled="busy" @click="refresh()">{{ t('common.retry') }}</button></p>
      <p v-else-if="!providers.length">{{ t('profitOps.providersEmpty') }}</p>
      <template v-else>
        <label class="block">{{ t('channelConfig.assign') }}
          <select v-model="selection" class="input mt-1 w-full" :disabled="busy" data-testid="channel-provider" @change="error = ''; saved = false">
            <option :value="null">—</option>
            <option v-for="p in providers" :key="p.provider_id" :value="p.provider_id" :disabled="p.channel_id === channel.id">
              {{ p.provider_name }} · {{ current(p) }}
            </option>
          </select>
        </label>
        <ProfitChannelLink v-if="candidate" :key="`${candidate.provider_id}:${candidate.revision}`" :fixed-target="channel"
          :provider="candidate" :current-channel="current(candidate)" @busy="busy = $event" @cancel="selection = null" @reread="reread" />
      </template>
      <p v-if="error" role="alert" class="text-[var(--ritel-danger)]">{{ t(error) }}</p>
      <p v-if="saved" role="status">{{ t('upstreamEntities.saved') }}</p>
      <button class="btn btn-secondary" :disabled="busy" @click="emit('connections')">{{ t('channelConfig.connections') }}</button>
    </div>
  </BaseDialog>
</template>
