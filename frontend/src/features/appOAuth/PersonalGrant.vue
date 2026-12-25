<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import StatusBadge from '@/components/common/StatusBadge.vue'
import Icon from '@/components/icons/Icon.vue'
import { profileCopy } from '@/i18n/profileTasks'
import { formatTimestamp } from '@/utils/consoleDisplay'
import AppIcon from './AppIcon.vue'
import { appAccess } from './appForm'

const props = defineProps<{
  grant: {
    icon?: string; name: string; client_id: string; scope: string
    key_name: string | null; key_last4: string | null; last_used_at: string | null
  }
  cost: string
  busy: boolean
}>()
defineEmits<{ revoke: [] }>()
const { t, locale } = useI18n()
const copy = computed(() => profileCopy(locale?.value))
const scopes = computed(() => [...new Set(props.grant.scope.trim().split(/\s+/).filter(Boolean))])
const access = computed(() => appAccess(scopes.value))
const lastUsed = computed(() => formatTimestamp(props.grant.last_used_at))
</script>

<template>
  <article class="grant">
    <div class="identity">
      <AppIcon :value="grant.icon" />
      <div class="min-w-0">
        <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
          <strong class="text-lg">{{ grant.name }}</strong>
          <StatusBadge v-if="access.invoke" status="warning" :label="copy.billable" />
          <StatusBadge v-if="scopes.includes('offline_access')" status="offline" tone="info" :label="t('apps.scopes.offline_access')" />
        </div>
        <code class="text-sm text-ink-muted">{{ grant.client_id }}</code>
      </div>
    </div>
    <dl class="activity">
      <div class="self-center">
        <dt :class="{ 'sr-only': !lastUsed }">{{ t('apps.last') }}</dt>
        <dd v-if="lastUsed">{{ lastUsed }}</dd>
        <dd v-else><StatusBadge status="unused" :label="t('mcp.neverUsed')" /></dd>
      </div>
      <div><dt>{{ copy.spend }}</dt><dd>{{ cost }}</dd></div>
    </dl>
    <div class="permissions">
      <details>
        <summary class="gap-2 font-semibold" :aria-label="`${grant.name} · ${copy.permissions(scopes.length)}`">
          <Icon name="shieldKey" size="md" aria-hidden="true" />{{ copy.permissions(scopes.length) }}
        </summary>
        <ul class="grid gap-2 pb-3 pt-1">
          <li v-for="scope in scopes" :key="scope" class="flex items-baseline gap-2">
            <Icon name="check" size="sm" class="shrink-0" aria-hidden="true" />
            <span>{{ scope === 'channel:read' ? copy.channel : t(`apps.scopes.${scope}`) }}</span>
          </li>
        </ul>
        <p v-if="grant.key_name || grant.key_last4" class="flex items-center gap-2 pb-2 text-sm text-ink-muted" :title="copy.key">
          <Icon name="key" size="sm" class="shrink-0" role="img" :aria-label="copy.key" />
          <code>{{ grant.key_name }}<template v-if="grant.key_last4">{{ grant.key_name ? ' · ' : '' }}****{{ grant.key_last4 }}</template></code>
        </p>
      </details>
    </div>
    <p v-if="access.channel" class="channel-warning flex items-start gap-2">
      <Icon name="exclamationTriangle" size="md" class="mt-0.5 shrink-0" aria-hidden="true" />
      {{ t('apps.scopes.channel:read') }}
    </p>
    <button type="button" class="btn btn-danger btn-sm revoke" :disabled="busy" :aria-label="`${t('apps.revoke')} ${grant.name}`" @click="$emit('revoke')">
      {{ t('apps.revoke') }}
    </button>
  </article>
</template>

<style scoped>
.grant { display: grid; align-items: center; grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr) minmax(0, .8fr) auto; gap: 12px 24px; padding: 20px 24px; }
.identity { display: flex; align-items: center; gap: 14px; }
.activity { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); gap: 12px; }
dt { color: var(--ritel-muted); font-size: .875rem; }
dd { font-weight: 600; font-variant-numeric: tabular-nums; }
.permissions summary { color: var(--ritel-primary); width: fit-content; }
.identity :deep(.badge) { max-width: 100%; white-space: normal; }
.channel-warning { grid-column: 1 / -1; font-weight: 600; color: var(--ritel-orange-deep); }
.grant:has(details[open]) { align-items: start; }
.revoke { grid-area: 1 / 4; justify-self: end; white-space: normal; }
@media (max-width: 1180px) {
  .grant { grid-template-columns: minmax(0, 1fr) auto; gap: 14px; padding: 18px 20px 12px; }
  .activity, .permissions { grid-column: 1 / -1; }
  .activity > :last-child { text-align: end; }
  .revoke { grid-row: 1; grid-column: 2; max-width: 10rem; }
  .permissions summary { width: 100%; }
}
@media (max-width: 520px) {
  .grant { gap: 10px 4px; padding-inline: 16px; }
  .identity { gap: 10px; }
  .revoke { max-width: 8rem; padding-inline: 8px; }
  .grant:has(details[open]) { align-items: center; }
}
@media (max-width: 360px) {
  .revoke { grid-area: auto; grid-column: 1 / -1; max-width: 100%; }
  .identity { grid-column: 1 / -1; }
}
</style>
