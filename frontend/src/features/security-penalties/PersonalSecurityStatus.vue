<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import BrandShape from '@/components/brand/BrandShape.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import StatusBadge, { type BadgeTone } from '@/components/common/StatusBadge.vue'
import Icon from '@/components/icons/Icon.vue'
import { formatTimestamp } from '@/utils/consoleDisplay'
import type { PenaltySummary } from './api'

defineProps<{ summary: PenaltySummary }>()
const { t } = useI18n()
const actionTone: Record<string, BadgeTone> = { block: 'danger', route: 'warning', observe: 'info' }
</script>

<template>
  <section class="card card-body status" :class="{ 'card-tone-orange': summary.restricted }">
    <div class="flex items-center gap-4" role="status">
      <BrandShape :shape="summary.restricted ? 'burst' : 'clover'" :tone="summary.restricted ? 'orange' : 'leaf'" :size="56">
        <Icon :name="summary.restricted ? 'lock' : 'shield'" size="lg" aria-hidden="true" />
      </BrandShape>
      <div class="min-w-0">
        <AppHeading data-testid="restriction-status">{{ t(summary.restricted ? 'securityRecords.restricted' : 'securityRecords.unrestricted') }}</AppHeading>
        <p v-if="summary.restricted">{{ t('securityRecords.loginUnaffected') }}</p>
        <p v-if="summary.observe_only && summary.enabled">{{ t('securityRecords.observation') }}</p>
      </div>
    </div>
    <ul v-if="summary.states.length" class="segmented">
      <li v-for="state in summary.states" :key="state.scope + state.subject_key" class="state">
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-2">
            <strong v-if="state.reason">{{ state.reason }}</strong>
            <StatusBadge :status="state.action" :tone="actionTone[state.action] ?? 'neutral'" :label="t(`securityRecords.actions.${state.action}`)" />
          </div>
          <p class="mt-1 flex flex-wrap gap-x-3 text-sm text-ink-muted">
            <span v-if="state.scope === 'session'">{{ t('securityRecords.session') }} <code>{{ state.subject_key.slice(0, 12) }}</code></span>
            <span v-else>{{ t(`securityRecords.scopes.${state.scope}`) }}</span>
            <span class="tabular-nums">{{ t('securityRecords.count') }} {{ state.count }} / {{ summary.threshold }}</span>
          </p>
        </div>
        <div v-if="state.blocked_until || state.route_until" class="until">
          <span class="flex items-center gap-1.5 text-sm text-ink-muted"><Icon name="clock" size="sm" aria-hidden="true" />{{ t('securityRecords.until') }}</span>
          <time class="font-bold tabular-nums" :datetime="state.blocked_until || state.route_until || undefined">{{ formatTimestamp(state.blocked_until || state.route_until) || '—' }}</time>
        </div>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.status { display: grid; grid-template-columns: minmax(0, 1fr); gap: 18px; overflow-wrap: anywhere; }
.state { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 24px; padding: 16px 20px; color: var(--ritel-fg); }
.card-tone-orange .state { background: var(--ritel-surface-1); }
.until { display: grid; gap: 2px; justify-items: end; }
@media (max-width: 640px) {
  .status { padding: 18px 14px 14px; gap: 14px; }
  .state { padding: 14px 16px; }
  .until { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; }
}
</style>
