<template>
  <BaseDialog
    :show="show"
    :title="t('admin.proxies.qualityReportTitle')"
    width="normal"
    @close="emit('close')"
  >
    <div v-if="report" class="space-y-4">
      <div class="card-tone-blue rounded-[26px] p-4 [overflow-wrap:anywhere]">
        <div class="flex items-center justify-between gap-4">
          <div>
            <div class="text-sm text-ink-muted">
              {{ name || '-' }}
            </div>
            <div class="mt-1 text-sm text-ink">
              {{ report.summary }}
            </div>
          </div>
          <div class="text-right">
            <div class="ritel-number-display text-2xl font-semibold text-ink">
              {{ report.score }}
            </div>
            <div class="text-xs text-ink-muted">
              {{ t('admin.proxies.qualityGrade', { grade: report.grade }) }}
            </div>
          </div>
        </div>
        <div class="mt-3 grid gap-2 sm:grid-cols-2 text-xs text-ink-muted">
          <div>{{ t('admin.proxies.qualityExitIP') }}: {{ report.exit_ip || '-' }}</div>
          <div>{{ t('admin.proxies.qualityCountry') }}: {{ report.country || '-' }}</div>
          <div>
            {{ t('admin.proxies.qualityBaseLatency') }}:
            {{ typeof report.base_latency_ms === 'number' ? `${report.base_latency_ms}ms` : '-' }}
          </div>
          <div>{{ t('admin.proxies.qualityCheckedAt') }}: {{ formatDisplayTimestamp(report.checked_at * 1000) }}</div>
        </div>
      </div>

      <div class="quality-results">
        <table class="w-full text-sm">
          <thead class="bg-surface-2 text-xs text-ink-muted">
            <tr>
              <th class="whitespace-nowrap px-3 py-2 text-left">{{ t('admin.proxies.qualityTableTarget') }}</th>
              <th class="whitespace-nowrap px-3 py-2 text-left">{{ t('admin.proxies.qualityTableStatus') }}</th>
              <th class="whitespace-nowrap px-3 py-2 text-left">HTTP</th>
              <th class="whitespace-nowrap px-3 py-2 text-left">{{ t('admin.proxies.qualityTableLatency') }}</th>
              <th class="px-3 py-2 text-left">{{ t('admin.proxies.qualityTableMessage') }}</th>
            </tr>
          </thead>
          <tbody class="bg-surface-2">
            <tr v-for="item in report.items" :key="item.target">
              <td class="whitespace-nowrap px-3 py-2 text-ink">{{ qualityTargetLabel(item.target) }}</td>
              <td class="whitespace-nowrap px-3 py-2">
                <span class="badge whitespace-nowrap" :class="qualityStatusClass(item.status)">{{ qualityStatusLabel(item.status) }}</span>
              </td>
              <td class="whitespace-nowrap px-3 py-2 text-ink-muted"><span class="sm:hidden">HTTP </span>{{ item.http_status ?? '-' }}</td>
              <td class="whitespace-nowrap px-3 py-2 text-ink-muted">
                {{ typeof item.latency_ms === 'number' ? `${item.latency_ms}ms` : '-' }}
              </td>
              <td class="px-3 py-2 text-ink-muted" :class="{ 'max-sm:hidden': !item.message && !item.cf_ray }">
                <span>{{ item.message || '-' }}</span>
                <span v-if="item.cf_ray" class="ml-1 text-xs text-ink-muted">(cf-ray: {{ item.cf_ray }})</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
    <template #footer>
      <div class="flex justify-end">
        <button @click="emit('close')" class="btn btn-secondary">
          {{ t('common.close') }}
        </button>
      </div>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { formatTimestamp as formatDisplayTimestamp } from "@/utils/consoleDisplay"

import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import type { ProxyQualityCheckResult } from '@/types'

defineProps<{
  show: boolean
  name?: string
  report: ProxyQualityCheckResult | null
}>()

const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()

const qualityStatusClass = (status: string) => {
  if (status === 'pass') return 'badge-success'
  if (status === 'warn') return 'badge-warning'
  if (status === 'challenge') return 'badge-danger'
  return 'badge-danger'
}

const qualityStatusLabel = (status: string) => {
  if (status === 'pass') return t('admin.proxies.qualityStatusPass')
  if (status === 'warn') return t('admin.proxies.qualityStatusWarn')
  if (status === 'challenge') return t('admin.proxies.qualityStatusChallenge')
  return t('admin.proxies.qualityStatusFail')
}

const qualityTargetLabel = (target: string) => {
  switch (target) {
    case 'base_connectivity':
      return t('admin.proxies.qualityTargetBase')
    case 'openai':
      return 'OpenAI'
    case 'anthropic':
      return 'Anthropic'
    case 'gemini':
      return 'Gemini'
    case 'grok':
      return 'Grok'
    case 'kimi':
      return 'Kimi'
    case 'zhipu':
      return 'Zhipu GLM'
    case 'deepseek':
      return 'DeepSeek'
    case 'minimax':
      return 'MiniMax'
    default:
      return target
  }
}
</script>

<style scoped>
.quality-results { overflow-wrap: anywhere; }
@media (max-width: 639px) {
  .quality-results thead { @apply sr-only; }
  .quality-results table, .quality-results tbody { display: block; background: transparent; }
  .quality-results tr { display: grid; grid-template-columns: 1fr auto; background: var(--ritel-surface-2); border-radius: 18px; margin-top: 4px; padding: 8px; }
  .quality-results td { white-space: normal; padding: 6px; }
  .quality-results td:nth-child(even) { text-align: right; }
  .quality-results td:last-child { grid-column: 1 / -1; }
}
</style>
