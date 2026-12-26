<template>
  <section class="open-section distribution">
    <header>
      <AppHeading as="h3" variant="subsection">{{ title }}</AppHeading>
      <slot name="controls" />
      <SegmentedControl v-if="metricToggle" :model-value="metric" :options="metricOptions" :label="title" @update:model-value="emit('update:metric', $event)" />
    </header>
    <div v-if="loading" class="distribution-state"><LoadingSpinner /></div>
    <p v-else-if="error" class="distribution-state" role="alert">{{ t('admin.dashboard.failedToLoad') }}</p>
    <p v-else-if="!items.length" class="distribution-state">{{ t('admin.dashboard.noDataAvailable') }}</p>
    <template v-else>
      <div class="overflow-x-auto overflow-y-hidden">
        <table>
          <thead>
            <tr>
              <th scope="col">{{ nameLabel }}</th>
              <th scope="col">{{ t('admin.dashboard.requests') }}</th>
              <th scope="col">{{ t('admin.dashboard.tokens') }}</th>
              <th scope="col">{{ t('admin.dashboard.actual') }}</th>
              <th v-if="showAccountCost" scope="col">{{ t('admin.dashboard.accountCost') }}</th>
              <th v-if="showStandardCost" scope="col">{{ t('admin.dashboard.standard') }}</th>
            </tr>
          </thead>
          <DocumentRows as="tbody" :items="visible" :item-key="itemKey" :colspan="columns" :estimate-height="58" :detail-when="item => expandedKey != null && keyOf(item) === expandedKey">
            <template #default="{ item }">
              <td class="distribution-name">
                <component :is="canOpen(item) ? 'button' : 'span'" :type="canOpen(item) ? 'button' : undefined" :title="nameOf(item)"
                  :aria-expanded="canOpen(item) && !selectable ? keyOf(item) === expandedKey : undefined" @click="canOpen(item) && emit('open', item)">
                  <slot name="mark" :item="item" />
                  <span>{{ nameOf(item) }}</span>
                  <Icon v-if="canOpen(item) && !selectable" name="chevronDown" size="xs" :class="{ 'rotate-180': keyOf(item) === expandedKey }" />
                </component>
                <div class="distribution-share"><QuotaBar :value="share(item)" :label="nameOf(item)" /><span>{{ share(item).toFixed(1) }}%</span></div>
              </td>
              <td>{{ finite(item.requests).toLocaleString() }}</td>
              <td>{{ formatTokens(item.total_tokens) }}</td>
              <td class="font-semibold">{{ formatCost(item.actual_cost) }}</td>
              <td v-if="showAccountCost">{{ formatCost(item.account_cost) }}</td>
              <td v-if="showStandardCost" class="distribution-quiet">{{ formatCost(item.cost) }}</td>
            </template>
            <template #detail>
              <td :colspan="columns"><UserBreakdownSubTable :items="breakdownItems" :loading="breakdownLoading" :show-account-cost="showAccountCost" /></td>
            </template>
          </DocumentRows>
        </table>
      </div>
      <button v-if="limit && items.length > limit" type="button" class="btn btn-sm btn-ghost mt-3" :data-testid="toggleTestid" :aria-expanded="all" @click="all = !all">
        {{ t(all ? 'common.collapse' : 'common.expand') }}<template v-if="!all"> +{{ items.length - limit }}</template>
      </button>
    </template>
  </section>
</template>

<script setup lang="ts" generic="T extends DistributionRow">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AppHeading from '@/components/common/AppHeading.vue'
import DocumentRows from '@/components/common/DocumentRows.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import Icon from '@/components/icons/Icon.vue'
import QuotaBar from '@/components/brand/QuotaBar.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import UserBreakdownSubTable from './UserBreakdownSubTable.vue'
import type { UserBreakdownItem } from '@/types'
import { finite, formatCost, formatTokens, metricValue, type DistributionMetric, type DistributionRow } from './distribution'

const props = withDefaults(defineProps<{
  title: string
  nameLabel: string
  /** 全部数据，占比按它算；limit 只管先露出几行。 */
  items: T[]
  itemKey: keyof T
  nameOf: (item: T) => string
  metric?: DistributionMetric
  metricToggle?: boolean
  loading?: boolean
  error?: boolean
  limit?: number
  toggleTestid?: string
  canOpen?: (item: T) => boolean
  /** 点名字是选中跳转，不是展开。 */
  selectable?: boolean
  showAccountCost?: boolean
  showStandardCost?: boolean
  expandedKey?: string | number | null
  breakdownItems?: UserBreakdownItem[]
  breakdownLoading?: boolean
}>(), { metric: 'tokens', showStandardCost: true, canOpen: () => false, breakdownItems: () => [] })
const emit = defineEmits<{ 'update:metric': [metric: DistributionMetric]; open: [item: T] }>()
defineSlots<{ controls?: () => unknown; mark?: (props: { item: T }) => unknown }>()

const { t } = useI18n()
const metricOptions = computed(() => [
  { value: 'tokens' as const, label: t('admin.dashboard.metricTokens') },
  { value: 'actual_cost' as const, label: t('admin.dashboard.metricActualCost') },
])
const all = ref(false)
const visible = computed(() => props.limit && !all.value ? props.items.slice(0, props.limit) : props.items)
const columns = computed(() => 4 + Number(props.showAccountCost) + Number(props.showStandardCost))
const total = computed(() => props.items.reduce((sum, item) => sum + metricValue(item, props.metric), 0))
const share = (item: T) => total.value > 0 ? metricValue(item, props.metric) / total.value * 100 : 0
const keyOf = (item: T) => item[props.itemKey] as string | number
</script>

<style scoped>
.distribution > header { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-bottom: 14px; }
.distribution > header > :first-child { margin-right: auto; }
.distribution-state { display: grid; min-height: 180px; place-items: center; color: var(--ritel-muted); }
.distribution table { width: 100%; font-variant-numeric: tabular-nums; }
.distribution :is(th, td) { padding: 9px 0 9px 18px; text-align: right; white-space: nowrap; }
.distribution :is(th, td):first-child { padding-left: 0; text-align: left; }
.distribution th { color: var(--ritel-muted); font-size: .875rem; font-weight: 500; }
.distribution-name { width: 46%; min-width: 180px; }
.distribution-name > :first-child { display: flex; max-width: 100%; align-items: center; gap: 8px; border-radius: 0; font-weight: 600; text-align: left; }
.distribution-name > :first-child > span:last-of-type { overflow: hidden; text-overflow: ellipsis; }
.distribution-name > button:hover { color: var(--ritel-primary); }
.distribution-name { max-width: 0; }
.distribution-share { display: flex; align-items: center; gap: 10px; margin-top: 5px; color: var(--ritel-muted); font-size: .8125rem; }
.distribution-share > span:last-child { min-width: 44px; text-align: right; }
.distribution-quiet { color: var(--ritel-muted); }
@media (max-width: 767px) { .distribution-name { min-width: 160px; max-width: 200px; } }
</style>
