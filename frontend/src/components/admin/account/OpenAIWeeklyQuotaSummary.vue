<template>
  <section class="weekly-quota card-tone-blue" :aria-label="t('admin.accounts.weeklyQuota.title')" :aria-busy="loading">
    <div class="weekly-quota-heading">
      <button class="weekly-quota-toggle" :aria-expanded="expanded" @click="expanded = !expanded">
        <Icon :name="expanded ? 'chevronUp' : 'chevronDown'" size="sm" />
        <span>{{ t('admin.accounts.weeklyQuota.title') }}</span>
        <span v-if="data" class="weekly-quota-value">{{ number(data.total_remaining) }}</span>
        <span v-else-if="loading" class="weekly-quota-secondary">{{ t('common.loading') }}</span>
        <span v-else aria-hidden="true">—</span>
      </button>
      <span v-if="data" class="weekly-quota-secondary">{{ t('admin.accounts.weeklyQuota.accounts', { count: data.included_accounts }) }}</span>
      <button class="weekly-quota-refresh" :disabled="loading" :aria-label="t('admin.accounts.weeklyQuota.refresh')" :title="t('admin.accounts.weeklyQuota.refresh')" @click="load">
        <Icon name="refresh" size="sm" :class="{ 'animate-spin': loading }" />
      </button>
    </div>
    <p v-if="error" role="alert" class="weekly-quota-error">
      {{ t('admin.accounts.weeklyQuota.error') }}
      <button class="btn btn-secondary btn-sm" :disabled="loading" @click="load">{{ t('admin.accounts.weeklyQuota.retry') }}</button>
    </p>
    <div v-if="expanded" class="weekly-quota-details">
      <p class="weekly-quota-secondary">{{ t('admin.accounts.weeklyQuota.global') }}</p>
      <p v-if="loading && !data" role="status" class="weekly-quota-secondary">{{ t('admin.accounts.weeklyQuota.loading') }}</p>
      <template v-if="data">
        <div class="overflow-x-auto">
          <table class="weekly-quota-table">
            <caption class="sr-only">{{ t('admin.accounts.weeklyQuota.title') }}</caption>
            <thead><tr>
              <th scope="col">{{ t('admin.accounts.weeklyQuota.tier') }}</th>
              <th scope="col">{{ t('admin.accounts.weeklyQuota.count') }}</th>
              <th scope="col">{{ t('admin.accounts.weeklyQuota.limit') }}</th>
              <th scope="col">{{ t('admin.accounts.weeklyQuota.remaining') }}</th>
            </tr></thead>
            <tbody><tr v-for="tier in data.tiers" :key="tier.plan">
              <th scope="row">{{ tier.label }}</th>
              <td>{{ tier.account_count }}</td>
              <td>{{ number(tier.weekly_limit) }}</td>
              <td>{{ number(tier.remaining) }}</td>
            </tr></tbody>
          </table>
        </div>
        <p v-if="!data.included_accounts" class="weekly-quota-secondary">{{ t('admin.accounts.weeklyQuota.empty') }}</p>
        <p class="weekly-quota-secondary">{{ t('admin.accounts.weeklyQuota.formula') }}</p>
        <p v-if="excludedReasons" class="weekly-quota-secondary">{{ t('admin.accounts.weeklyQuota.excluded', { reasons: excludedReasons }) }}</p>
        <p class="weekly-quota-secondary">
          {{ data.oldest_snapshot_at ? t('admin.accounts.weeklyQuota.snapshots', { time: date(data.oldest_snapshot_at) }) : t('admin.accounts.weeklyQuota.generated', { time: date(data.generated_at) }) }}
        </p>
      </template>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import { getOpenAIWeeklyQuota, type OpenAIWeeklyQuotaSummary } from '@/api/admin/accounts'

const props = defineProps<{ refreshToken?: number; accountStateKey?: string }>()
const { t, locale } = useI18n()
const expanded = ref(false)
const data = ref<OpenAIWeeklyQuotaSummary | null>(null)
const loading = ref(false)
const error = ref(false)
let controller: AbortController | null = null
const excludedKeys = ['inactive', 'degraded', 'unsupported_plan', 'missing_quota', 'non_weekly_window', 'invalid_quota', 'expired_snapshot'] as const
const excludedReasons = computed(() => excludedKeys
  .filter(key => (data.value?.excluded[key] ?? 0) > 0)
  .map(key => t(`admin.accounts.weeklyQuota.${key}`, { count: data.value!.excluded[key] }))
  .join(' · '))
const number = (value: number) => new Intl.NumberFormat(locale.value, { maximumFractionDigits: 2 }).format(value)
const date = (value: string) => new Intl.DateTimeFormat(locale.value, { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value))
async function load() {
  controller?.abort()
  const request = new AbortController()
  controller = request
  loading.value = true
  error.value = false
  data.value = null
  try {
    const result = await getOpenAIWeeklyQuota({ signal: request.signal })
    if (!request.signal.aborted) data.value = result
  } catch {
    if (!request.signal.aborted) error.value = true
  } finally {
    if (controller === request) {
      loading.value = false
      controller = null
    }
  }
}
watch([() => props.refreshToken, () => props.accountStateKey], () => { void load() })
onMounted(() => { void load() })
onUnmounted(() => { controller?.abort() })
</script>

<style scoped>
.weekly-quota { @apply rounded-[22px] pl-3 pr-1 text-sm; }
.weekly-quota-heading { @apply flex flex-wrap items-center gap-x-3; }
.weekly-quota-toggle { @apply inline-flex min-h-11 items-center gap-2 rounded-full px-2 text-left font-medium; }
.weekly-quota-value { @apply ml-1 text-xl font-bold tabular-nums; }
.weekly-quota-secondary { @apply text-sm leading-relaxed opacity-80; }
.weekly-quota-refresh { @apply ml-auto inline-flex h-11 w-11 items-center justify-center rounded-full disabled:opacity-50; }
.weekly-quota-refresh:hover { background: color-mix(in srgb, currentColor 10%, transparent); }
.weekly-quota-error { @apply flex items-center gap-2 px-2 pb-2; }
.weekly-quota-details { @apply flex max-w-3xl flex-col gap-1 px-2 pb-3; }
.weekly-quota-table { @apply w-full text-sm tabular-nums; }
.weekly-quota-table :is(th, td) { @apply py-1.5 pl-3 text-right; }
.weekly-quota-table th:first-child { @apply pl-0 text-left; }
.weekly-quota-table thead th { @apply font-normal opacity-80; }
.weekly-quota-table tbody th { @apply font-medium; }
</style>
