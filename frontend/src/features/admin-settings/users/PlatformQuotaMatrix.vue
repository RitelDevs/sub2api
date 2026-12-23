<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { DefaultPlatformQuotasMap, QuotaWindowType } from '@/api/admin/settings'
import AppHeading from '@/components/common/AppHeading.vue'
import { listPlatformIds } from '@/constants/platformCatalog'

const props = defineProps<{
  quotas: DefaultPlatformQuotasMap
  fieldLabelScope: string
  sourceIndex?: number
}>()
const { t } = useI18n()
const isGlobal = computed(() => props.sourceIndex === undefined)
const title = computed(() => isGlobal.value
  ? t('admin.settings.defaults.defaultPlatformQuotas')
  : t('admin.settings.authSourceDefaults.platformQuotasOverride'))

const periods = ['daily', 'weekly', 'monthly'] as const satisfies readonly QuotaWindowType[]
const columns = computed(() => periods.map((period, index) => ({
  period,
  label: t(`admin.settings.platformQuota.${period}`),
  id: isGlobal.value
    ? `field-${props.fieldLabelScope}-${83 + index}`
    : `field-${props.fieldLabelScope}-${90 + index}-${props.sourceIndex}`
})))

// 仅展示清单中已归一化的平台。保留草稿里的原对象以及未收录的平台数据。
const rows = computed(() => listPlatformIds().flatMap(platform => {
  const limits = props.quotas?.[platform]
  if (!limits) return []
  const id = isGlobal.value
    ? `quota-${props.fieldLabelScope}-${platform}`
    : `quota-source-${props.fieldLabelScope}-${props.sourceIndex}-${platform}`
  return [{ platform, limits, id }]
}))
</script>

<template>
  <div>
    <div class="mb-3">
      <AppHeading :as="isGlobal ? 'h3' : 'h4'" :variant="isGlobal ? 'subsection' : 'minor'">
        {{ title }}
      </AppHeading>
      <p class="mt-1 text-sm text-ink-muted">
        {{ isGlobal ? t('admin.settings.defaults.defaultPlatformQuotasHint') : t('admin.settings.authSourceDefaults.platformQuotasOverrideHint') }}
      </p>
      <p v-if="isGlobal" class="mt-1 text-sm text-[var(--ritel-orange-deep)]">
        {{ t('admin.settings.defaults.platformQuotaNotice') }}
      </p>
    </div>
    <div class="quota-container overflow-x-auto">
      <table class="platform-quota-table min-w-full text-sm" :aria-label="title">
        <thead>
          <tr class="text-left text-xs text-ink-muted">
            <th scope="col" class="pb-2 pr-4 font-medium">{{ t('admin.settings.platformQuota.platform') }}</th>
            <th v-for="column in columns" :id="column.id" :key="column.period" scope="col" class="pb-2 pr-4 font-medium last:pr-0">
              {{ column.label }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="row.platform" class="align-top">
            <th :id="row.id" scope="row" class="py-1 pr-4 text-left font-mono text-xs font-medium">{{ row.platform }}</th>
            <td v-for="column in columns" :key="column.period" class="py-1 pr-4 last:pr-0">
              <span aria-hidden="true" class="quota-period">{{ column.label }}</span>
              <input
                v-model.number="row.limits[column.period]"
                :aria-labelledby="`${row.id} ${column.id}`"
                type="number"
                step="0.01"
                min="0"
                class="input h-8 w-28 text-sm"
                :placeholder="t('admin.settings.platformQuota.placeholder')"
              />
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<style scoped>
.quota-container { container-type: inline-size; }
.quota-period { display: none; }
.platform-quota-table input { font-variant-numeric: tabular-nums; }
@container (max-width: 539px) {
  .platform-quota-table, .platform-quota-table tbody { display: block; }
  .platform-quota-table thead { @apply sr-only; }
  .platform-quota-table tbody tr {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
    padding: 16px 4px;
    border-bottom: 1px solid var(--ritel-border);
  }
  .platform-quota-table th[scope='row'] { padding: 0 0 4px; overflow-wrap: anywhere; }
  .platform-quota-table td {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(96px, 46%);
    align-items: center;
    gap: 8px;
    padding: 0;
  }
  .quota-period { display: block; color: var(--ritel-muted); overflow-wrap: anywhere; }
  .platform-quota-table input { width: 100%; min-width: 0; font-size: 16px; }
}
</style>
