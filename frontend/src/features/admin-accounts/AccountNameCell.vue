<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/stores/auth'
import { useAppStore } from '@/stores/app'
import { markFor } from '@/brand/shapes'
import BrandShape from '@/components/brand/BrandShape.vue'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import UpstreamCostGuardStatus from '@/components/account/UpstreamCostGuardStatus.vue'
import ExcelBPS403Badge from '@/components/account/ExcelBPS403Badge.vue'
import Icon from '@/components/icons/Icon.vue'
import type { Account, AdminGroup } from '@/types'
import { sanitizeUrl } from '@/utils/url'

const props = defineProps<{ row: Account; groups: AdminGroup[]; syncing: boolean }>()
const emit = defineEmits<{ sync: []; gateway: [] }>()
const { t } = useI18n()
const authStore = useAuthStore()
const appStore = useAppStore()
const mark = computed(() => markFor(props.row.name))
const email = computed(() => {
  const { extra, credentials, parent_email } = props.row
  return [extra?.email_address, extra?.email, credentials?.email, parent_email].find((value): value is string => typeof value === 'string' && !!value)
})
const homepage = computed(() => {
  const row = props.row
  if (row.type !== 'apikey' || typeof row.credentials?.base_url !== 'string') return ''
  const url = sanitizeUrl(row.credentials.base_url)
  return url ? new URL(url).origin : ''
})
</script>

<template>
  <div class="flex min-w-0 items-center gap-2 [overflow-wrap:anywhere]">
    <BrandShape :shape="mark.shape" :tone="mark.tone" :size="40"><PlatformIcon :platform="row.platform" size="sm" /></BrandShape>
    <div class="flex min-w-0 flex-1 flex-col items-start gap-0.5">
      <div class="flex max-w-full items-center gap-1">
        <a
          v-if="homepage"
          :href="homepage"
          :title="homepage"
          target="_blank"
          rel="noopener noreferrer"
          class="min-w-0 whitespace-normal font-semibold text-ink hover:underline"
        >{{ row.name }}</a>
        <span v-else class="min-w-0 whitespace-normal font-semibold text-ink">{{ row.name }}</span>
        <button
          v-if="row.type === 'apikey' || (row.platform === 'antigravity' && row.type === 'upstream')"
          type="button"
          class="name-sync"
          :title="t('admin.accounts.upstreamBilling.saveGroup')"
          :aria-label="t('admin.accounts.upstreamBilling.saveGroup')"
          :disabled="syncing"
          @click.stop="emit('sync')"
        >
          <Icon name="refresh" size="xs" :class="{ 'animate-spin': syncing }" />
        </button>
        <button
          v-if="authStore.isAdmin && row.type === 'gateway'"
          type="button"
          class="name-sync"
          data-testid="gateway-sync-saved"
          :title="t(syncing ? 'admin.accounts.syncUpstreamModelsLoading' : 'admin.accounts.syncUpstreamModels')"
          :aria-label="t(syncing ? 'admin.accounts.syncUpstreamModelsLoading' : 'admin.accounts.syncUpstreamModels')"
          :disabled="syncing"
          @click.stop="emit('gateway')"
        >
          <Icon name="refresh" size="xs" :class="{ 'animate-spin': syncing }" />
        </button>
      </div>
      <span
        v-if="email"
        class="max-w-full truncate text-xs text-ink-muted"
        :title="email + (row.parent_chatgpt_account_id ? ' · ' + row.parent_chatgpt_account_id : '')"
      >
        {{ email }}
      </span>
      <RouterLink v-if="row.upstream_channel_binding" to="/admin/upstream-channels" class="max-w-full whitespace-normal text-xs text-ink-muted hover:underline" data-testid="account-current-upstream">{{ row.upstream_channel_binding.channel ? `${row.upstream_channel_binding.channel.name} · ${row.upstream_channel_binding.channel.code}` : t('upstreamEntities.unbound') }}</RouterLink>
      <UpstreamCostGuardStatus :extra="row.extra" :user-id="authStore.user?.id" />
      <ExcelBPS403Badge :account="row" :groups="groups" :global-bps-enabled="appStore.cachedPublicSettings?.excel_bps_enabled !== false" />
    </div>
  </div>
</template>

<style scoped>
.name-sync { @apply grid h-7 w-7 shrink-0 place-items-center rounded-full text-ink-muted; }
.name-sync:hover { background: var(--ritel-surface-4); }
@media (max-width: 767px), (pointer: coarse) {
  .name-sync { width: 44px; height: 44px; }
}
</style>
